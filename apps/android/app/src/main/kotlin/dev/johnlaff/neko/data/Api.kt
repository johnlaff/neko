package dev.johnlaff.neko.data

import java.io.IOException
import java.time.Duration
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody

/** A failed answer from the Worker: `code` is its `error` field ("unauthorized", "sheet-structure"…). */
class ApiException(
    val status: Int,
    val code: String,
    message: String,
    /** Where to see what is wrong: the sheet, when it is out of its format. */
    val url: String? = null,
) : IOException(message) {
    /**
     * The Worker failed on its side or asked to wait (5xx, 408, 429), not a refusal: the same call
     * may pass in a while (NEKO-8: D1 failed for a moment while checking the sign-in).
     */
    val passing: Boolean get() = status >= 500 || status == 408 || status == 429
}

val json = Json { ignoreUnknownKeys = true }

/** The Worker's API, the same one the site uses. Every call runs off the main thread. */
class Api(
    private val baseUrl: String,
    private val client: OkHttpClient,
    private val cookies: CookieStore,
) {
    private val jsonType = "application/json".toMediaType()

    /**
     * Mia's answer takes a few model calls, well past OkHttp's 10 s read timeout; a write to the
     * sheet may wait on Google's minute quota. Both get the longer wait.
     */
    private val patient = client.newBuilder().readTimeout(MIA_WAIT).callTimeout(MIA_WAIT).build()

    /** Mia 2's turn may run for minutes (tools, code, a chart), her answer streaming all along. */
    private val streaming = client.newBuilder().readTimeout(MIA2_WAIT).callTimeout(MIA2_WAIT).build()

    /** Reading a bill PDF: two careful reads at most. */
    private val slow = client.newBuilder().readTimeout(PDF_WAIT).callTimeout(PDF_WAIT).build()

    private suspend fun call(
        path: String,
        body: RequestBody? = null,
        method: String? = null,
        via: OkHttpClient = client,
    ): String =
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url("$baseUrl/api$path")
                .method(method ?: if (body != null) "POST" else "GET", body)
                .build()
            via.newCall(request).execute().use { res ->
                val text = res.body.string()
                if (!res.isSuccessful) {
                    val err = runCatching { json.parseToJsonElement(text).jsonObject }.getOrNull()
                    throw ApiException(
                        res.code,
                        err?.get("error")?.jsonPrimitive?.content ?: "unknown",
                        err?.get("message")?.jsonPrimitive?.content ?: res.message,
                        (err?.get("url") as? JsonPrimitive)?.content,
                    )
                }
                text
            }
        }

    private fun JsonElement.asBody() = toString().toRequestBody(jsonType)

    suspend fun me(): Me = json.decodeFromString(call("/me"))

    suspend fun today(): TodayView = json.decodeFromString(call("/today"))

    suspend fun invoices(): InvoicesView = json.decodeFromString(call("/invoices"))

    suspend fun months(): MonthsView = json.decodeFromString(call("/months"))

    suspend fun ajustes(): AjustesView = json.decodeFromString(call("/ajustes"))

    /** Today's two messages, the evening hour and the server's messages still standing. */
    suspend fun reminders(): RemindersView = json.decodeFromString(call("/reminders"))

    suspend fun notices(): NoticesView = json.decodeFromString(call("/notices"))

    /** A purchase the phone read; the answer is the messages, the ceiling's among them. */
    suspend fun purchase(p: PhonePurchase): NoticesView =
        json.decodeFromString(call("/purchases", json.encodeToString(PhonePurchase.serializer(), p).toRequestBody(jsonType)))

    /** A bank notice's words, kept 15 days so the reading can be checked against them. */
    suspend fun notice(n: BankNotice) {
        call("/purchases/notice", json.encodeToString(BankNotice.serializer(), n).toRequestBody(jsonType))
    }

    /** The evening message's hour, for the account: the site's push follows it too. */
    suspend fun saveEveningHour(hour: Int): EveningHourView =
        json.decodeFromString(call("/reminders/hour", buildJsonObject { put("hour", hour) }.asBody(), "PUT"))

    suspend fun history(): HistoryView = json.decodeFromString(call("/history"))

    suspend fun sessions(): List<Device> = json.decodeFromString(call("/sessions"))

    /** Counts a screen shown or a tap ("hoje", "simular"…), as the site does; nothing else is sent. */
    suspend fun used(event: String) {
        call("/usage", buildJsonObject {
            put("event", event)
            put("app", "android")
        }.asBody())
    }

    suspend fun usage(): UsageSummary = json.decodeFromString(call("/usage"))

    suspend fun endSession(id: String) {
        call("/sessions/${java.net.URLEncoder.encode(id, "UTF-8")}", method = "DELETE")
    }

    suspend fun endOtherSessions() {
        call("/sessions/others", method = "DELETE")
    }

    /** Null when the sheet has no usual card to put the purchase on. */
    suspend fun simulate(amount: Long, count: Int): InstallmentSimulation? =
        json.decodeFromString(call("/simulate?amount=$amount&count=$count"))

    /** Simular: every pace's answer for the same what-ifs, the one to open on first. Read only. */
    suspend fun scenarios(ask: ScenarioBody): List<ScenarioView> {
        val body = json.encodeToString(ScenarioBody.serializer(), ask).toRequestBody(jsonType)
        return json.decodeFromString(call("/scenarios", body))
    }

    suspend fun settings(): UserSettings = json.decodeFromString(call("/settings"))

    /** One change made in Ajustes: only the fields it sends, over the settings as they are now. */
    suspend fun patchSettings(change: JsonObject): UserSettings =
        json.decodeFromString(call("/settings", change.asBody(), "PATCH"))

    /** Ajustes › Pessoas: a person saved; [was] is who their page opened with, null when new. */
    suspend fun savePerson(was: PersonSetting?, person: Person): UserSettings =
        json.decodeFromString(
            call(
                "/settings/person",
                buildJsonObject {
                    // Its cards too: only the ones switched on the page change hands.
                    put("was", if (was == null) JsonNull else buildJsonObject {
                        put("name", was.name)
                        put("cards", JsonArray(was.cards.map(::JsonPrimitive)))
                    })
                    // Written whole: a field left at its default would keep nothing on the Worker's side.
                    put("person", buildJsonObject {
                        put("name", person.name)
                        put("color", person.color)
                        put("phone", person.phone)
                        put("cards", JsonArray(person.cards.map(::JsonPrimitive)))
                    })
                }.asBody(),
                "PUT",
            ),
        )

    suspend fun removePerson(name: String): UserSettings =
        json.decodeFromString(call("/settings/person?name=${part(name)}", method = "DELETE"))

    suspend fun banks(): BanksView = json.decodeFromString(call("/banks"))

    /** Replaces the linked banks; the Worker reads the new ones in the background. */
    suspend fun saveBanks(items: List<BankLink>) {
        val body = json.encodeToString(BanksBody.serializer(), BanksBody(items)).toRequestBody(jsonType)
        call("/banks", body, "PUT")
    }

    suspend fun saveBankCards(cards: List<BankCard>) {
        val body = json.encodeToString(BankCardsBody.serializer(), BankCardsBody(cards)).toRequestBody(jsonType)
        call("/banks/cards", body, "PUT")
    }

    /** One request: the Worker writes only if each changed line still holds what Neko showed. */
    suspend fun launch(id: String, draft: JsonObject, key: String?, adjust: Pair<String, Long>? = null): LaunchResult {
        val body = buildJsonObject {
            put("id", id)
            put("draft", draft)
            if (key != null) put("key", key)
            if (adjust != null) put("adjust", adjusted(adjust))
        }
        return json.decodeFromString(call("/entries", body.asBody(), via = patient))
    }

    /** What a draft still being typed changes in the sheet, line by line; nothing is written. */
    suspend fun lines(draft: JsonObject, key: String?, adjust: Pair<String, Long>? = null): List<QueueLine> {
        val body = buildJsonObject {
            put("draft", draft)
            if (key != null) put("key", key)
            if (adjust != null) put("adjust", adjusted(adjust))
        }
        return json.decodeFromString<TypedLines>(call("/entries/lines", body.asBody())).lines
    }

    /** Outro valor: the bill due `first` takes `second`; the Worker builds the rest. */
    private fun adjusted(adjust: Pair<String, Long>) = buildJsonObject {
        put("due", adjust.first)
        put("amount", adjust.second)
    }

    /**
     * Atualizar: Meu Pluggy reads every bank now and Neko reads them after (up to about a minute).
     * signIn when Neko has no Meu Pluggy session to ask with.
     */
    suspend fun refreshBanks(): BanksAnswer {
        val answer = json.parseToJsonElement(call("/banks/refresh", JsonObject(emptyMap()).asBody(), via = patient)).jsonObject
        return BanksAnswer(
            ok = answer["ok"]?.jsonPrimitive?.booleanOrNull ?: false,
            signIn = answer["signIn"]?.jsonPrimitive?.booleanOrNull ?: false,
        )
    }

    /** Meu Pluggy's login page (Pluggy Passport), opened in the app's WebView. */
    suspend fun meuPluggySignIn(): String =
        json.parseToJsonElement(call("/banks/meu-pluggy", JsonObject(emptyMap()).asBody())).jsonObject.getValue("url").jsonPrimitive.content

    /** The cookies the WebView's sign-in ended with; true once Neko keeps them. */
    suspend fun meuPluggySession(cookie: String): Boolean =
        json.parseToJsonElement(call("/banks/meu-pluggy/session", buildJsonObject { put("cookie", cookie) }.asBody()))
            .jsonObject["ok"]?.jsonPrimitive?.booleanOrNull ?: false

    suspend fun undo(id: String): LaunchResult =
        json.decodeFromString(call("/entries/$id/undo", JsonObject(emptyMap()).asBody(), via = patient))

    suspend fun ignore(key: String) {
        call("/queue/ignore", buildJsonObject { put("key", key) }.asBody())
    }

    suspend fun unignore(key: String) {
        call("/queue/unignore", buildJsonObject { put("key", key) }.asBody())
    }

    /**
     * Faturas › Assinaturas: "Vou cancelar", "Manter" or no decision (mark null), and "Não é
     * assinatura" (hidden). Only what is given changes.
     */
    suspend fun markSubscription(key: String, mark: SubscriptionMark? = null, hidden: Boolean? = null) {
        call("/banks/subscription", buildJsonObject {
            put("key", key)
            mark?.let { put("mark", it.wire) }
            hidden?.let { put("hidden", it) }
        }.asBody(), "PUT")
    }

    /**
     * Marks a purchase on your card as someone else's, or as yours again (person null); `share` is
     * their part of each charge when it is split, null for all of it.
     */
    suspend fun markOwner(key: String, person: String?, share: Long? = null) {
        call("/banks/owner", buildJsonObject {
            put("key", key)
            put("person", person)
            put("share", share)
        }.asBody(), "PUT")
    }

    /** Pontos Livelo › Ver na Livelo: what the phone read there; the answer is the page with it. */
    suspend fun pointsReading(sent: SentReading): PointsView {
        val body = buildJsonObject {
            put("id", sent.id)
            put("ago", sent.ago)
            put("balance", sent.read.balance)
            put("expiring", sent.read.expiring?.let { e ->
                buildJsonObject {
                    put("points", e.points)
                    put("date", e.date)
                    e.dates?.let { dates ->
                        putJsonArray("dates") {
                            dates.forEach { d ->
                                addJsonObject {
                                    put("date", d.date)
                                    put("points", d.points)
                                }
                            }
                        }
                    }
                }
            } ?: JsonNull)
        }
        return json.decodeFromString(call("/points/reading", body.asBody()))
    }

    /** Alelo › Ver na Alelo: each card as the phone read it there; the answer is the page with them. */
    suspend fun vouchersReading(sent: SentVouchers): VouchersView {
        val body = buildJsonObject {
            put("ago", sent.ago)
            put("cards", json.encodeToJsonElement(sent.cards))
        }
        return json.decodeFromString(call("/vouchers/reading", body.asBody()))
    }

    /** Faturas › a person: their part goes into the sheet on the due day, or when their Pix lands. */
    suspend fun markPerson(person: String, onArrival: Boolean) {
        call("/banks/person", buildJsonObject {
            put("person", person)
            put("onArrival", onArrival)
        }.asBody(), "PUT")
    }

    suspend fun accountUse(account: String, use: String) {
        call("/queue/account", buildJsonObject {
            put("account", account)
            put("use", use)
        }.asBody())
    }

    /** The Diário previsto on the days ahead at `value` per day; 0 takes it away. */
    suspend fun previsto(id: String, value: Long): LaunchResult =
        json.decodeFromString(
            call(
                "/entries/previsto",
                buildJsonObject {
                    put("id", id)
                    put("value", value)
                }.asBody(),
                via = patient,
            ),
        )

    /** Hoje shows Para lançar with "Dia fechado": the day counts in the streak if the Worker agrees. */
    suspend fun checkHabit(): Boolean =
        json.decodeFromString<HabitCheck>(call("/habit/check", JsonObject(emptyMap()).asBody())).counted

    /** Keeps the Diário previsto's value: the review comes back in 3 months. */
    suspend fun keepPrevisto() {
        call("/queue/previsto/manter", JsonObject(emptyMap()).asBody())
    }

    suspend fun mia(): MiaStatus = json.decodeFromString(call("/mia"))

    /** Mia's line on Hoje tapped or set aside: it does not come back, on any device. */
    suspend fun seeNote(id: String) {
        call("/mia/nota", buildJsonObject { put("id", id) }.asBody())
    }

    /** A moment told or set aside: it does not come back to Hoje, on any device. */
    suspend fun seeMoment(id: String) {
        call("/moments/seen", buildJsonObject { put("id", id) }.asBody())
    }

    /** Lançar com a Mia: a sentence becomes the fields of Lançar; nothing is written. */
    suspend fun miaEntry(frase: String, cards: List<String>): MiaEntry? {
        val body = buildJsonObject {
            put("frase", frase)
            put("cartoes", JsonArray(cards.map(::JsonPrimitive)))
        }.asBody()
        val reply: MiaEntryReply = json.decodeFromString(call("/mia/lancamento", body, via = patient))
        return reply.lancamento
    }

    /** The bank's bill PDF, base64: kept only when its sums close. */
    suspend fun readStatement(pdf: String): StatementAnswer {
        val body = buildJsonObject { put("pdf", pdf) }.asBody()
        return json.decodeFromString(call("/statement", body, via = slow))
    }

    suspend fun askMia(ask: MiaAsk): MiaReply {
        val body = json.encodeToString(MiaAsk.serializer(), ask).toRequestBody(jsonType)
        return json.decodeFromString(call("/mia", body, via = patient))
    }

    /** Mia 2: her answer line by line as she works; stopping the collection hangs up. */
    fun askMia2(ask: Mia2Ask): Flow<Mia2Line> = callbackFlow {
        val body = json.encodeToString(Mia2Ask.serializer(), ask).toRequestBody(jsonType)
        val call = streaming.newCall(Request.Builder().url("$baseUrl/api/mia2").post(body).build())
        launch(Dispatchers.IO) {
            try {
                call.execute().use { res ->
                    if (!res.isSuccessful) throw ApiException(res.code, "unknown", res.message)
                    val source = res.body.source()
                    while (true) {
                        val line = source.readUtf8Line() ?: break
                        if (line.isNotBlank()) send(json.decodeFromString(Mia2Line.serializer(), line))
                    }
                }
                channel.close()
            } catch (e: Throwable) {
                channel.close(e)
            }
        }
        awaitClose { call.cancel() }
    }

    /** Her latest routine (Sunday's week, the month closed), while it is news. */
    suspend fun mia2Rotina(): Mia2Rotina? = json.decodeFromString<Mia2RotinaView>(call("/mia2/rotina")).rotina

    /** Stop: her turn is interrupted where it is; what she wrote stays. */
    suspend fun stopMia2(sessao: String) {
        call("/mia2/parar", buildJsonObject { put("sessao", sessao) }.asBody())
    }

    /** Conversas: what the Neko keeps of each conversation with her. */
    suspend fun miaTalks(): Mia2Conversas = json.decodeFromString(call("/mia2/conversas"))

    suspend fun miaTalk(id: String): Mia2ConversaAberta = json.decodeFromString(call("/mia2/conversas/${part(id)}"))

    suspend fun deleteMiaTalk(id: String) {
        call("/mia2/conversas/${part(id)}", method = "DELETE", via = patient)
    }

    /** Every conversation, a step at a time: again while what is left goes down. */
    suspend fun deleteMiaTalks() {
        var left = Int.MAX_VALUE
        while (true) {
            val still = json.decodeFromString<Mia2Restam>(call("/mia2/conversas", method = "DELETE", via = patient)).restam
            if (still == 0) return
            if (still >= left) throw ApiException(502, "unknown", "")
            left = still
        }
    }

    /** What the owner thought of an answer; null takes it back. */
    suspend fun rateMia(sessao: String, n: Int, boa: Boolean?, motivo: String?) {
        call("/mia2/avaliar", buildJsonObject {
            put("sessao", sessao)
            put("n", n)
            put("boa", boa)
            if (motivo != null) put("motivo", motivo)
        }.asBody())
    }

    /** Her voice saying an answer, as an MP3. */
    suspend fun hearMia(sessao: String, n: Int): ByteArray {
        val body = buildJsonObject {
            put("sessao", sessao)
            put("n", n)
        }.asBody()
        return withContext(Dispatchers.IO) {
            patient.newCall(Request.Builder().url("$baseUrl/api/mia2/ouvir").post(body).build()).execute().use { res ->
                if (!res.isSuccessful) throw ApiException(res.code, "unknown", res.message)
                res.body.bytes()
            }
        }
    }

    suspend fun miaMemories(): Mia2Lembrancas = json.decodeFromString(call("/mia2/lembrancas"))

    suspend fun deleteMiaMemory(id: String) {
        call("/mia2/lembrancas/${part(id)}", method = "DELETE")
    }

    suspend fun deleteMiaMemories() {
        call("/mia2/lembrancas", method = "DELETE", via = patient)
    }

    /** Desfazer on "Anotei": refused (409) once the note changed. */
    suspend fun undoMiaMemory(texto: String, caminho: String) {
        call("/mia2/lembrancas/desfazer", buildJsonObject {
            put("texto", texto)
            put("caminho", caminho)
        }.asBody())
    }

    /** `sobre`: the owner read what she uses; `memoria`: whether she keeps notes. */
    suspend fun saveMiaPrefs(sobre: Boolean = false, memoria: Boolean? = null): Mia2Prefs {
        val body = buildJsonObject {
            if (sobre) put("sobre", true)
            if (memoria != null) put("memoria", memoria)
        }.asBody()
        return json.decodeFromString(call("/mia2/preferencias", body, "PUT"))
    }

    /** A name or id as one part of a path: a space is %20 there, not the form's "+". */
    private fun part(id: String) = java.net.URLEncoder.encode(id, "UTF-8").replace("+", "%20")

    /** WebAuthn request options, as JSON for Credential Manager. */
    suspend fun passkeyLoginOptions(): String = call("/passkey/login/options", JsonObject(emptyMap()).asBody())

    /** Sends the signed assertion; on success the Worker sets the session cookie. */
    suspend fun passkeyLogin(responseJson: String): Me {
        val body = JsonObject(mapOf("response" to json.parseToJsonElement(responseJson)))
        return json.decodeFromString(call("/passkey/login/verify", body.asBody()))
    }

    suspend fun logout() {
        runCatching { call("/auth/logout", JsonObject(emptyMap()).asBody()) }
        cookies.clear()
    }
}

/** How long a question to Mia may take before the app gives up. */
/** What Atualizar brought back. */
data class BanksAnswer(val ok: Boolean, val signIn: Boolean)

val MIA_WAIT: Duration = Duration.ofSeconds(90)

/** Mia 2's whole turn, as the site waits for it (MIA2_WAIT): the Worker stops her at four minutes. */
val MIA2_WAIT: Duration = Duration.ofSeconds(300)
val PDF_WAIT: Duration = Duration.ofSeconds(300)

@Serializable
private data class BanksBody(val items: List<BankLink>)

@Serializable
private data class BankCardsBody(val cards: List<BankCard>)
