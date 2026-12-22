package dev.johnlaff.neko.ui

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.Mia2Ask
import dev.johnlaff.neko.data.Mia2ConversaAberta
import dev.johnlaff.neko.data.Mia2Conversas
import dev.johnlaff.neko.data.Mia2Fonte
import dev.johnlaff.neko.data.Mia2Foto
import dev.johnlaff.neko.data.Mia2Grafico
import dev.johnlaff.neko.data.Mia2Lembrancas
import dev.johnlaff.neko.data.Mia2Line
import dev.johnlaff.neko.data.Mia2Nota
import dev.johnlaff.neko.data.Mia2Numero
import dev.johnlaff.neko.data.Mia2Prefs
import dev.johnlaff.neko.data.Mia2Rotina
import dev.johnlaff.neko.data.Mia2Valor
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch

/** A piece of her answer: text (values checked once it is whole), a chart, a board, a card. */
sealed interface Mia2Part {
    val id: String
}

/** Her text; `valores` is null while it is still coming, its values not checked yet. */
data class Mia2Texto(override val id: String, val texto: String, val valores: Map<String, Mia2Valor>?) : Mia2Part

data class Mia2Desenho(override val id: String, val grafico: Mia2Grafico) : Mia2Part

/** Her board: two to four numbers side by side, every one checked by the Worker. */
data class Mia2Numeros(override val id: String, val numeros: List<Mia2Numero>) : Mia2Part

/** "Posso comprar?": the Neko's verdict ("cabe", "aperta", "nao_cabe") on the purchase it checked, in reais. */
data class Mia2Veredicto(
    override val id: String,
    val veredito: String,
    val valor: Double,
    val parcelas: Int,
    val meio: String,
    val cartao: String? = null,
    /** Split, the months it lasts, as said or as she guessed: it can turn Cabe into Aperta. */
    val dura: Int? = null,
) : Mia2Part

/** "Como você vai pagar?", with the main card when there is one. */
data class Mia2Escolha(override val id: String, val cartao: String?) : Mia2Part

/** An item she left in Para lançar, shown with its own card. */
data class Mia2Lancamento(override val id: String, val chave: String) : Mia2Part

/** What she noted of what the owner told her, and where it is kept, for Desfazer. */
data class Mia2Anotei(override val id: String, val texto: String, val caminho: String) : Mia2Part

/** One line of an answer as the piece it brings; null for a line that brings none. */
private fun partOf(l: Mia2Line): Mia2Part? {
    val id = l.id.orEmpty()
    return when (l.t) {
        "mensagem" -> Mia2Texto(id, l.texto.orEmpty(), l.valores.orEmpty())
        "grafico" -> l.grafico?.let { Mia2Desenho(id, it) }
        "numeros" -> l.numeros?.let { Mia2Numeros(id, it) }
        "veredito" -> if (l.veredito == null || l.valor == null) null
        else Mia2Veredicto(id, l.veredito, l.valor, l.parcelas ?: 1, l.meio ?: "cartao", l.cartao, l.dura)
        "escolha" -> Mia2Escolha(id, l.cartao)
        "lancamento" -> l.chave?.let { Mia2Lancamento(id, it) }
        "anotei" -> if (l.texto == null || l.caminho == null) null else Mia2Anotei(id, l.texto, l.caminho)
        else -> null
    }
}

/** The picture sent with a question; `dados` (base64) is null when only the fact that there was one is left. */
data class SentPhoto(val dados: String?)

/**
 * One question and her answer; `end` says how it ended when it did not simply end: stopped
 * ("parou"), conversation too long ("cheia"), she could not finish ("falhou"), the connection
 * dropped ("rede"), the month's cap ("descansa"), or the conversation holds a memory the owner
 * turned off or deleted ("lembrancas"). A routine of hers has its name for a question and its kind
 * in `rotina`.
 */
data class Mia2Turno(
    val n: Int,
    val pergunta: String,
    val parts: List<Mia2Part> = emptyList(),
    val end: String? = null,
    val rotina: String? = null,
    /** "neg" when her routine brings bad news. */
    val tom: String? = null,
    val foto: SentPhoto? = null,
    /** Its place in the conversation the Worker keeps, to rate it and to hear it. */
    val turno: Int? = null,
    val fontes: List<Mia2Fonte> = emptyList(),
    val nota: Mia2Nota? = null,
    /** How long her voice takes on it. */
    val segundos: Double? = null,
) {
    /** Whether it can be asked again in its place: its picture, if any, must still be here. */
    val canRetry get() = end in RETRY && (foto == null || foto.dados != null)
}

private val RETRY = setOf("falhou", "rede", "parou")

/** Something she is reading to answer. */
data class Mia2Step(val nome: String, val done: Boolean)

/** What she read before is done; a status with a step of its own is the one going on. */
fun stepsAfter(steps: List<Mia2Step>, passo: String?): List<Mia2Step> {
    val done = steps.map { if (it.nome == passo) it else it.copy(done = true) }
    return when {
        passo == null -> done
        done.any { it.nome == passo } -> done.map { if (it.nome == passo) it.copy(done = false) else it }
        else -> done + Mia2Step(passo, false)
    }
}

/** The Worker's calls for her: the answer as it streams, what she keeps and what the owner thinks of it. */
interface Mia2Talk {
    fun ask(ask: Mia2Ask): Flow<Mia2Line>
    suspend fun stop(sessao: String)

    /** Her latest routine not shown yet, or null. */
    suspend fun routine(): Mia2Rotina?

    /** It was shown: it never takes the screen again. */
    fun routineShown(id: String)

    /** An answer ended: what it changed elsewhere is read again (Para lançar, the month's cap). */
    fun ended(proposed: Boolean, rests: Boolean)

    suspend fun talks(): Mia2Conversas
    suspend fun talk(id: String): Mia2ConversaAberta
    suspend fun deleteTalk(id: String)
    suspend fun deleteTalks()
    suspend fun rate(sessao: String, n: Int, boa: Boolean?, motivo: String?)
    suspend fun hear(sessao: String, n: Int): ByteArray
    suspend fun memories(): Mia2Lembrancas
    suspend fun deleteMemory(id: String)
    suspend fun deleteMemories()
    suspend fun undoMemory(texto: String, caminho: String)

    /** `sobre`: the owner read what she uses; `memoria`: whether she keeps notes. */
    suspend fun savePrefs(sobre: Boolean = false, memoria: Boolean? = null): Mia2Prefs
}

/** Which routine of hers took her screen last, so each does it once. */
interface RoutineSeen {
    var last: String?

    class InMemory : RoutineSeen {
        override var last: String? = null
    }

    /** In the app's preferences: one shown stays shown after the app is closed. */
    class Stored(context: Context) : RoutineSeen {
        private val prefs = context.getSharedPreferences("mia2", Context.MODE_PRIVATE)
        override var last: String?
            get() = prefs.getString("rotina", null)
            set(value) = prefs.edit { putString("rotina", value) }
    }
}

/** An item launched from the conversation: its entry, for Desfazer, and the line it wrote. */
data class LaunchedHere(val entryId: String, val line: String?)

/**
 * The conversation with her agent, kept by the app (web/mia/store.ts): leaving to check a month and
 * coming back finds it as it was, an answer still coming included. The Worker keeps it too, so an
 * older one opens here again (Conversas).
 */
class Mia2Chat {
    var sessao by mutableStateOf<String?>(null)
    var turns by mutableStateOf(emptyList<Mia2Turno>())

    /** The question being answered. */
    var pending by mutableStateOf<Int?>(null)
    var sentAt by mutableStateOf(0L)

    /** What she is doing, while she is not writing, and what she already read. */
    var status by mutableStateOf<String?>(null)
    var steps by mutableStateOf(emptyList<Mia2Step>())
    var limited by mutableStateOf(false)
    var typed by mutableStateOf("")
    var typing by mutableStateOf(false)

    /** The picture to send with the next question, already small (base64). */
    var photo by mutableStateOf<String?>(null)

    /** A question sent while she answers: it goes when she is done. */
    var held by mutableStateOf(false)

    /** The answers whose charts show their table. */
    var tables by mutableStateOf(emptySet<Int>())

    /** Where the conversation was being read, to come back to from Faturas or Conversas: a turn, and how far into it. */
    var at = 0 to 0

    /** A bill's PDF was picked here: how its reading goes shows in the conversation. */
    var bill by mutableStateOf(false)

    /** What was launched from the conversation, by item, so its line stays with its Desfazer. */
    val launched = mutableStateMapOf<String, LaunchedHere>()

    /** Her voice on the answers already heard, by conversation and turn: a second tap asks for nothing. */
    val voices = LinkedHashMap<String, ByteArray>()

    /** Conversas and O que a Mia lembra as last read, so each opens with them while it reads again. */
    var talks by mutableStateOf<Mia2Conversas?>(null)
    var memories by mutableStateOf<Mia2Lembrancas?>(null)

    /**
     * Her texts and boards already shown in full, by turn and piece: they never come word by word
     * again, not scrolled back to. A new conversation, or a question asked again in its place, starts
     * them over.
     */
    val seen = HashSet<String>()
    private var job: Job? = null

    private fun patch(n: Int, fn: (Mia2Turno) -> Mia2Turno) {
        turns = turns.map { if (it.n == n) fn(it) else it }
    }

    /** A piece in its place: a text comes again and again, longer each time, under the same id. */
    private fun put(n: Int, part: Mia2Part) = patch(n) { t ->
        val at = t.parts.indexOfFirst { it::class == part::class && it.id == part.id }
        t.copy(parts = if (at < 0) t.parts + part else t.parts.mapIndexed { i, p -> if (i == at) part else p })
    }

    private fun idle() {
        pending = null
        status = null
        steps = emptyList()
    }

    /** One line of the answer to question [n]; true when it ends the answer, thrown when it failed. */
    fun take(n: Int, l: Mia2Line): Boolean {
        when (l.t) {
            "sessao" -> sessao = l.id
            "status" -> {
                status = l.texto
                steps = stepsAfter(steps, l.passo)
            }
            "parcial" -> {
                status = null
                put(n, Mia2Texto(l.id.orEmpty(), l.texto.orEmpty(), null))
            }
            "refazendo" -> patch(n) { it.copy(parts = emptyList()) }
            "leu" -> patch(n) { it.copy(fontes = l.fontes.orEmpty()) }
            "fim" -> {
                patch(n) { it.copy(turno = l.turno, segundos = l.segundos) }
                return true
            }
            "erro" -> throw Mia2Failed(
                when (l.motivo) {
                    // The month's cap: she rests until next month.
                    "limite_mes" -> "descansa"
                    "limite_conversa" -> "cheia"
                    "lembrancas" -> "lembrancas"
                    else -> "falhou"
                },
            )
            else -> partOf(l)?.let {
                status = null
                put(n, it)
            }
        }
        return false
    }

    fun ask(pergunta: String, scope: CoroutineScope, talk: Mia2Talk, foto: String? = null) {
        if (pending != null) return
        val n = (turns.lastOrNull()?.n ?: 0) + 1
        if (turns.isEmpty()) seen.clear() else seen.removeAll { it.startsWith("$n:") }
        turns = turns + Mia2Turno(n, pergunta, foto = foto?.let(::SentPhoto))
        idle()
        pending = n
        sentAt = System.currentTimeMillis()
        typed = ""
        photo = null
        bill = false
        job = scope.launch {
            var end: String? = null
            try {
                var ended = false
                talk.ask(Mia2Ask(pergunta, sessao, foto?.let { Mia2Foto("image/jpeg", it) })).collect { if (take(n, it)) ended = true }
                if (!ended) end = "rede"
            } catch (c: CancellationException) {
                throw c
            } catch (e: Throwable) {
                end = when {
                    e is Mia2Failed -> e.end
                    e is ApiException && e.status == 429 -> "descansa"
                    else -> "rede"
                }
            }
            if (pending != n) return@launch
            talk.ended(turns.find { it.n == n }?.parts.orEmpty().any { it is Mia2Lancamento }, rests = end == "descansa")
            // The question stays where it was asked, with a way on under it; a half answer goes.
            if (end != null) patch(n) { it.copy(end = end, parts = if (end == "cheia") it.parts else emptyList()) }
            if (end == "descansa") limited = true
            idle()
            // The question sent while she answered goes now, after an answer that ended well.
            val next = typed.trim()
            val go = held && end == null && (next.isNotEmpty() || photo != null)
            held = false
            if (go) ask(next, scope, talk, photo)
        }
    }

    /** Stops her answer: what she wrote stays, marked as stopped. */
    fun stop(scope: CoroutineScope, talk: Mia2Talk) {
        val n = pending ?: return
        job?.cancel()
        sessao?.let { s -> scope.launch { runCatching { talk.stop(s) } } }
        patch(n) { it.copy(end = "parou") }
        // What she had already left in Para lançar shows with its card all the same.
        if (turns.find { it.n == n }?.parts.orEmpty().any { it is Mia2Lancamento }) talk.ended(proposed = true, rests = false)
        idle()
        held = false
    }

    /** Asks again, in its place, a question that got no answer or whose answer was stopped. */
    fun retry(scope: CoroutineScope, talk: Mia2Talk) {
        val t = turns.lastOrNull() ?: return
        if (!t.canRetry || pending != null) return
        val (typing, photo) = typed to photo
        turns = turns.dropLast(1)
        ask(t.pergunta, scope, talk, t.foto?.dados)
        // What was being written for next stays in the field.
        typed = typing
        this.photo = photo
    }

    private fun open(sessao: String?, turns: List<Mia2Turno>) {
        seen.clear()
        at = 0 to 0
        tables = emptySet()
        bill = false
        held = false
        idle()
        this.sessao = sessao
        this.turns = turns
    }

    /** A new conversation; the one that was open stays in Conversas. */
    fun restart(scope: CoroutineScope, talk: Mia2Talk) {
        stop(scope, talk)
        open(null, emptyList())
    }

    /** An older conversation, from Conversas, to read and to go on with. */
    fun openTalk(kept: Mia2ConversaAberta, scope: CoroutineScope, talk: Mia2Talk) {
        stop(scope, talk)
        val c = kept.conversa
        open(c.id, kept.turnos.mapIndexed { i, t ->
            Mia2Turno(
                t.n, t.pergunta, t.partes.mapNotNull(::partOf), t.fim,
                // Her routine opens its conversation: its name stands where a question would.
                rotina = c.tipo.takeIf { i == 0 }, tom = c.tom.takeIf { i == 0 },
                foto = if (t.foto) SentPhoto(null) else null,
                turno = t.n, fontes = t.fontes, nota = t.nota, segundos = t.segundos,
            )
        })
    }

    /** One conversation deleted, or every one of them (null): the one on screen goes too. */
    fun forgetTalk(id: String?, scope: CoroutineScope, talk: Mia2Talk) {
        voices.keys.removeAll { id == null || it.startsWith("$id:") }
        talks = talks?.let { d -> if (id == null) Mia2Conversas(emptyList()) else d.copy(conversas = d.conversas.filter { it.id != id }) }
        if (id == null || sessao == id) restart(scope, talk)
    }

    /**
     * Her routine becomes the conversation (one that was open stays in Conversas), and the next
     * question goes on in it. Not while she answers.
     */
    fun takeRoutine(r: Mia2Rotina): Boolean {
        if (pending != null) return false
        open(
            r.sessao,
            listOf(Mia2Turno(1, r.titulo, r.partes.mapNotNull(::partOf), rotina = r.tipo, tom = r.tom, turno = 1, fontes = r.fontes, segundos = r.segundos)),
        )
        return true
    }

    /** Gostei or Não gostei: shown at once, taken back when the Worker did not get it. */
    suspend fun rate(t: Mia2Turno, boa: Boolean?, motivo: String?, talk: Mia2Talk): Boolean {
        val s = sessao ?: return false
        val at = t.turno ?: return false
        patch(t.n) { it.copy(nota = boa?.let { b -> Mia2Nota(b, motivo) }) }
        return try {
            talk.rate(s, at, boa, motivo)
            true
        } catch (c: CancellationException) {
            throw c
        } catch (_: Exception) {
            if (sessao == s) patch(t.n) { it.copy(nota = t.nota) }
            false
        }
    }

    /** Signed out: nothing of hers stays on the phone. */
    fun forget() {
        job?.cancel()
        open(null, emptyList())
        typed = ""
        photo = null
        limited = false
        talks = null
        memories = null
        launched.clear()
        voices.clear()
    }
}

/** How an answer ended before its end, as [Mia2Turno.end] says it: her own word, the connection was fine. */
class Mia2Failed(val end: String) : IOException(end)

/**
 * The purchase to ask next about: the last answer's, or, after a follow-up that failed or was
 * stopped, the one before it, so its ways on are not lost.
 */
fun lastPurchase(turns: List<Mia2Turno>): Mia2Veredicto? {
    for (t in turns.asReversed()) {
        val v = t.parts.lastOrNull { it is Mia2Veredicto } as Mia2Veredicto?
        if (v != null || t.end !in RETRY) return v
    }
    return null
}

/** The screens an answer's checked values came from, two at most, as quiet ways out (web waysOut). */
fun waysOut(t: Mia2Turno): List<MiaSource> =
    t.parts
        .flatMap { p ->
            when (p) {
                is Mia2Texto -> p.valores.orEmpty().values.toList()
                is Mia2Numeros -> p.numeros.map { Mia2Valor(true, it.tela, it.mes) }
                else -> emptyList()
            }
        }
        .filter { it.conferido && (it.tela == "faturas" || it.tela == "mes") }
        .distinctBy { it.tela to it.mes }
        .map { v ->
            val label = when {
                v.tela == "faturas" -> "Ver faturas"
                v.mes != null -> "Ver ${Format.monthName(v.mes.drop(5).take(2).toInt())}"
                else -> "Ver o mês"
            }
            MiaSource(v.tela!!, v.mes, label)
        }
        .take(2)

/** The values of one piece of her text that came from nowhere. */
fun unchecked(p: Mia2Texto): List<String> = p.valores.orEmpty().filterValues { !it.conferido }.keys.toList()

/** Whether a stopped answer has values she never got to check. */
fun stoppedValues(t: Mia2Turno): Boolean =
    t.end == "parou" && t.parts.any { it is Mia2Texto && it.valores == null && LOOSE_MONEY.containsMatchIn(it.texto) }
