package dev.johnlaff.neko

import androidx.lifecycle.viewModelScope
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.Neko
import dev.johnlaff.neko.data.SentReading
import dev.johnlaff.neko.data.SentVouchers
import dev.johnlaff.neko.data.VoucherCard
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.ui.AppModel
import dev.johnlaff.neko.ui.FRESH_FOR
import dev.johnlaff.neko.ui.ReadError
import dev.johnlaff.neko.ui.Session
import dev.johnlaff.neko.ui.Tab
import java.io.File
import java.nio.file.Files
import java.util.Collections
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import dev.johnlaff.neko.data.PointsReading
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * The app's state against a local Worker: what each screen shows when a read works, fails offline,
 * hits a changed sheet or a lost session. The answers are the contract fixtures.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class AppModelTest {
    private val server = MockWebServer()
    private val dir: File = Files.createTempDirectory("neko").toFile()
    private val asked: MutableList<String> = Collections.synchronizedList(mutableListOf())
    private val todayChanges: MutableList<TodayView?> = Collections.synchronizedList(mutableListOf())
    /** What each usage count sent. */
    private val counted: MutableList<String> = Collections.synchronizedList(mutableListOf())

    /** What each launch sent. */
    private val launched: MutableList<String> = Collections.synchronizedList(mutableListOf())

    /** What each change of Ajustes sent, with its method. */
    private val changed: MutableList<String> = Collections.synchronizedList(mutableListOf())

    /** What each reading of Livelo's and of Alelo's page sent. */
    private val read: MutableList<String> = Collections.synchronizedList(mutableListOf())

    /** Path → answer; anything missing is a 404. */
    private val answers = mutableMapOf<String, MockResponse>()

    /** Path → a gate its answer waits behind, to look at the screen while a read is on its way. */
    private val gates = ConcurrentHashMap<String, CountDownLatch>()

    /** Every model a test made, stopped before Main is reset (stop). */
    private val models: MutableList<AppModel> = Collections.synchronizedList(mutableListOf())

    /** The model's clock, in ms; moved by hand. */
    @Volatile private var now = 0L

    private fun hold(path: String) = CountDownLatch(1).also { gates[path] = it }

    private fun ok(fixture: String) = MockResponse(code = 200, body = File("src/test/resources/$fixture").readText())

    private fun json(code: Int, body: String) = MockResponse(code = code, body = body)

    @Before fun start() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.url.encodedPath.removePrefix("/api")
                asked += path
                if (path == "/usage" && request.method == "POST") counted += request.body?.utf8() ?: ""
                if (path.endsWith("/reading")) read += request.body?.utf8() ?: ""
                if (path == "/entries") launched += request.body?.utf8() ?: ""
                if (path.startsWith("/settings") && request.method != "GET") changed += "${request.method} ${request.body?.utf8() ?: ""}"
                gates[path]?.await(5, TimeUnit.SECONDS)
                return answers[path] ?: MockResponse(code = 404, body = """{"error":"not-found"}""")
            }
        }
        server.start()
        answers["/me"] = json(200, """{"email":"dono@example.com"}""")
        answers["/today"] = ok("today.json")
        answers["/invoices"] = ok("invoices.json")
        answers["/months"] = ok("months.json")
        answers["/history"] = json(200, """{"points":[],"delta":0}""")
    }

    @After fun stop() {
        gates.values.forEach { it.countDown() }
        // A read still running after the test would come back to Main while it is being reset,
        // which coroutines-test refuses ("used concurrently with setting it"): stop them first.
        runBlocking { withTimeout(20_000) { models.toList().forEach { it.viewModelScope.coroutineContext.job.cancelAndJoin() } } }
        server.close()
        Dispatchers.resetMain()
        dir.deleteRecursively()
    }

    private fun neko() = Neko.create(dir, server.url("/").toString().trimEnd('/'), "test", lazyOf(null))

    private fun model(neko: Neko = neko()) = AppModel(neko, clock = { now }) { todayChanges += it }.also { models += it }

    /**
     * Waits for [check]. Long, because the first test of a run pays the JVM's cold start while CI also
     * runs lint and R8; a passing test never waits this long.
     */
    private fun until(what: String, check: () -> Boolean) = runBlocking {
        runCatching { withTimeout(60_000) { while (!check()) delay(10) } }
            .onFailure { throw AssertionError("never happened: $what (asked: $asked)") }
    }

    /** Time for a read that should not happen to show up. */
    private fun settle() = runBlocking { delay(300) }

    private fun reads(path: String) = asked.count { it == path }

    @Test fun signedInReadsHojeThenFaturasAndMesInTheBackground() {
        val m = model()
        until("Hoje read") { m.today.value.view != null }
        until("Faturas and Mês prefetched") { m.invoices.value.view != null && m.months.value.view != null }
        assertEquals(Session.SignedIn, m.session.value)
        assertEquals(1, asked.count { it == "/invoices" })
        assertFalse(m.today.value.kept)
        // The widget and the shortcut follow the new Hoje.
        assertNotNull(todayChanges.single())
    }

    @Test fun theNextStartOpensWithTheLastReadingsEvenOffline() {
        val first = model()
        until("prefetched") { first.invoices.value.view != null && first.months.value.view != null }
        server.close()

        val again = model(neko())
        until("cached Hoje") { again.today.value.view != null }
        assertTrue(again.today.value.kept)
        until("offline noticed") { again.today.value.error == ReadError.Offline }
        assertEquals(Session.SignedIn, again.session.value)
        assertNotNull(again.invoices.value.view)
        assertNotNull(again.months.value.view)
    }

    @Test fun aChangedSheetSaysSoAndKeepsNothingMadeUp() {
        answers["/today"] = json(422, """{"error":"sheet-structure","message":"A coluna Saldo sumiu."}""")
        val m = model()
        until("error") { m.today.value.error != null }
        assertEquals(ReadError.SheetStructure, m.today.value.error)
        assertEquals("A coluna Saldo sumiu.", m.today.value.detail)
        assertNull(m.today.value.view)
    }

    @Test fun aSheetOutOfItsFormatStaysSoUntilItIsRead() {
        val m = model()
        until("Hoje read") { m.today.value.view != null }
        answers["/today"] = json(422, """{"error":"sheet-structure","message":"A coluna Saldo sumiu."}""")
        m.refresh(Tab.Hoje)
        until("out of format") { m.today.value.error == ReadError.SheetStructure }
        // Google down on the next try: the old figures are not back as if only the read had failed.
        answers["/today"] = json(503, "{}")
        m.refresh(Tab.Hoje)
        until("tried again") { !m.today.value.loading }
        assertEquals(ReadError.SheetStructure, m.today.value.error)
        assertEquals("A coluna Saldo sumiu.", m.today.value.detail)
        answers["/today"] = ok("today.json")
        m.refresh(Tab.Hoje)
        until("read at last") { m.today.value.error == null && !m.today.value.loading }
        assertNotNull(m.today.value.view)
    }

    @Test fun aLostSessionSignsOutAndForgetsEveryReading() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null }
        answers["/invoices"] = json(401, """{"error":"unauthorized"}""")
        m.refresh(dev.johnlaff.neko.ui.Tab.Faturas)
        until("signed out") { m.session.value == Session.SignedOut }
        assertNull(m.today.value.view)
        assertNull(m.invoices.value.view)
        assertNull(todayChanges.last())
        // Nothing of the old account opens on the next start.
        val again = model(neko())
        until("checked") { again.session.value != Session.Checking }
        assertNull(again.today.value.view)
        assertFalse(File(dir, "today.json").exists())
    }

    @Test fun aReadThatLandsAfterSigningOutLeavesNothingBehind() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null && m.months.value.view != null }
        val gates = listOf(hold("/today"), hold("/invoices"))
        m.refresh(Tab.Hoje)
        m.refresh(Tab.Faturas)
        until("both on their way") { reads("/today") == 2 && reads("/invoices") == 2 }
        m.logout()
        until("signed out") { m.session.value == Session.SignedOut }
        gates.forEach { it.countDown() }
        settle()
        assertNull(m.today.value.view)
        assertNull(m.invoices.value.view)
        // The widget goes blank and stays so.
        assertNull(todayChanges.last())
        assertFalse(File(dir, "today.json").exists())
        assertFalse(File(dir, "invoices.json").exists())
        // Signing in again reads again: nothing waits for the reads that were dropped.
        m.signedIn()
        until("read again") { m.today.value.view != null && m.invoices.value.view != null }
        assertTrue(File(dir, "today.json").exists())
    }

    /** The widget's worker reads outside the model, and hangs the sheet's shortcut on the answer. */
    @Test fun theWidgetsReadIsRefusedWhenItLandsAfterSigningOut() {
        val neko = neko()
        val m = model(neko)
        until("prefetched") { m.months.value.view != null }
        val gate = hold("/today")
        val read = CompletableFuture.supplyAsync { runBlocking { runCatching { neko.today.refresh() } } }
        until("read on its way") { reads("/today") == 2 }
        m.logout()
        until("signed out") { m.session.value == Session.SignedOut }
        gate.countDown()
        assertEquals(401, (read.get(5, TimeUnit.SECONDS).exceptionOrNull() as? ApiException)?.status)
    }

    @Test fun aScreenOrATapCountsWithOnlyItsNameAndAFailedCountChangesNothing() {
        val m = model()
        until("Hoje read") { m.today.value.view != null }
        m.used("simular")
        // Asked reads count as "Ler a planilha de novo".
        m.refresh(Tab.Faturas)
        until("counted") { counted.size == 2 }
        assertEquals(
            setOf("""{"event":"simular","app":"android"}""", """{"event":"ler","app":"android"}"""),
            counted.toSet(),
        )
        // The test server has no /usage: the count is lost and the session stays.
        assertEquals(Session.SignedIn, m.session.value)
    }

    @Test fun miasLineSetAsideGoesAtOnceAndTheWorkerKeepsItSeen() {
        answers["/mia/nota"] = MockResponse(code = 204)
        val m = model()
        until("Hoje read") { m.today.value.view != null }
        val id = m.today.value.view?.nota?.id
        assertNotNull(id)
        m.seeNote(id!!)
        // Gone from Hoje before the Worker answers, and the Worker told which one.
        assertNull(m.today.value.view?.nota)
        until("seen sent") { reads("/mia/nota") == 1 }
        // Another id (an older line) leaves today's as it is.
        m.seeNote("vigia:outra")
        until("second sent") { reads("/mia/nota") == 2 }
    }

    @Test fun noAccountMeansTheLoginScreen() {
        answers["/me"] = json(200, "{}")
        val m = model()
        until("checked") { m.session.value != Session.Checking }
        assertEquals(Session.SignedOut, m.session.value)
        assertTrue(asked.none { it == "/today" })
        assertTrue(todayChanges.isEmpty())
    }

    /** What signing out leaves behind outside the screens goes too: the widget and Alelo's sign-in. */
    @Test fun aPhoneSignedOutFromAnotherOneSaysSoWhenItOpens() {
        val first = model()
        until("kept") { first.today.value.view != null && File(dir, "today.json").exists() }
        todayChanges.clear()
        answers["/me"] = json(200, "{}")
        val m = model()
        until("signed out") { m.session.value == Session.SignedOut && todayChanges.isNotEmpty() }
        assertNull(todayChanges.single())
    }

    @Test fun aTabShownWithinAMinuteIsNotReadAgain() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null && m.months.value.view != null }
        now = FRESH_FOR - 1
        m.show(Tab.Faturas)
        m.show(Tab.Mes)
        m.show(Tab.Hoje)
        settle()
        assertEquals(1, reads("/invoices"))
        assertEquals(1, reads("/months"))
        assertEquals(1, reads("/today"))
        assertFalse(m.invoices.value.loading)
    }

    @Test fun anOlderReadingIsReadAgainSilentlyAndStaysOnScreen() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null }
        val before = m.invoices.value.view
        now = FRESH_FOR
        val gate = hold("/invoices")
        m.show(Tab.Faturas)
        until("read again") { reads("/invoices") == 2 }
        // No spinner, no "Lendo a planilha…": the last reading stays as it was.
        assertFalse(m.invoices.value.loading)
        assertEquals(before, m.invoices.value.view)
        gate.countDown()
        settle()
        assertFalse(m.invoices.value.loading)
        assertNull(m.invoices.value.error)
        // Read just now: showing it again within the minute reads nothing.
        now += FRESH_FOR - 1
        m.show(Tab.Faturas)
        settle()
        assertEquals(2, reads("/invoices"))
    }

    @Test fun aSilentReadThatFailsKeepsTheReadingMarkedOffline() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null }
        server.close()
        now = FRESH_FOR
        m.show(Tab.Faturas)
        until("offline noticed") { m.invoices.value.error == ReadError.Offline }
        assertFalse(m.invoices.value.loading)
        assertNotNull(m.invoices.value.view)
    }

    @Test fun anAskedRefreshReadsNowAndSaysSo() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null }
        val gate = hold("/invoices")
        m.refresh(Tab.Faturas)
        assertTrue(m.invoices.value.loading)
        gate.countDown()
        until("landed") { !m.invoices.value.loading }
        assertEquals(2, reads("/invoices"))
    }

    @Test fun aRefreshDuringASilentReadWaitsForItWithTheSpinner() {
        val m = model()
        until("prefetched") { m.invoices.value.view != null }
        now = FRESH_FOR
        val gate = hold("/invoices")
        m.show(Tab.Faturas)
        until("read again") { reads("/invoices") == 2 }
        assertFalse(m.invoices.value.loading)
        m.refresh(Tab.Faturas)
        assertTrue(m.invoices.value.loading)
        gate.countDown()
        until("landed") { !m.invoices.value.loading }
        settle()
        // The refresh rode on the read already on its way.
        assertEquals(2, reads("/invoices"))
    }

    /** What the launch before it left in the sheet is not on screen until the read after it lands. */
    @Test fun aReadFromBeforeAWriteIsNotShownOverIt() {
        val m = model()
        until("prefetched") { m.months.value.view != null }
        answers["/queue/ignore"] = json(200, """{"ok":true}""")
        val shown = m.today.value.view
        val gate = hold("/today")
        m.refresh(Tab.Hoje)
        until("read on its way") { reads("/today") == 2 }
        val told = todayChanges.size
        runBlocking { m.launcher.ignore("mov:a") }
        gate.countDown()
        until("read again") { reads("/today") == 3 && !m.today.value.loading }
        settle()
        assertTrue(shown !== m.today.value.view)
        // The widget heard of the reading after the write only.
        assertEquals(told + 1, todayChanges.size)
    }

    @Test fun twoEqualPixAreTwoWritesEvenWhenTheFirstAnswerIsLost() {
        val m = model()
        until("prefetched") { m.months.value.view != null }
        val draft = buildJsonObject { put("type", "new"); put("amount", 1890) }
        answers["/entries"] = json(503, "{}")
        runBlocking {
            runCatching { m.launcher.launch(draft, "mov:a", null) }
            runCatching { m.launcher.launch(draft, "mov:a", null) }
            runCatching { m.launcher.launch(draft, "mov:b", null) }
        }
        val ids = launched.map { Json.parseToJsonElement(it).jsonObject.getValue("id").jsonPrimitive.content }
        // The same item again keeps its id, so it writes once; the other has its own.
        assertEquals(ids[0], ids[1])
        assertNotEquals(ids[0], ids[2])
    }

    @Test fun withNothingToShowTheFirstReadShowsLoading() {
        val gate = hold("/today")
        val m = model()
        until("reading Hoje") { reads("/today") == 1 }
        assertNull(m.today.value.view)
        assertTrue(m.today.value.loading)
        gate.countDown()
        until("Hoje read") { m.today.value.view != null }
        assertFalse(m.today.value.loading)
    }

    /** The fixture's Hoje with September's story waiting, and the model that would tell it. */
    private fun withMoment(day: dev.johnlaff.neko.ui.MomentMemory = dev.johnlaff.neko.ui.MomentMemory.InMemory()): AppModel {
        val stories = File("src/test/resources/stories.json").readText()
        val mes = dev.johnlaff.neko.data.json.parseToJsonElement(stories).let { it as kotlinx.serialization.json.JsonObject }.getValue("mes")
        val today = File("src/test/resources/today.json").readText()
        assertTrue("\"moment\": null" in today)
        answers["/today"] = json(200, today.replace("\"moment\": null", "\"moment\": $mes"))
        answers["/moments/seen"] = json(200, "{}")
        return AppModel(neko(), clock = { now }, moments = day) { todayChanges += it }.also { models += it }
    }

    @Test fun theFirstOpeningOfTheDayTellsTheMomentOnce() {
        val gate = hold("/today")
        val day = dev.johnlaff.neko.ui.MomentMemory.InMemory("2026-10-01")
        val m = withMoment(day)
        m.arrived("2026-10-02")
        gate.countDown()
        until("the story open") { m.story.value?.id == "mes:2026-09" }
        m.momentSeen("mes:2026-09")
        until("told to the Worker") { "/moments/seen" in asked }
        assertNull(m.today.value.view?.moment)
        m.closeStory()
        // The same day again: a new reading brings nothing over the screen.
        m.arrived("2026-10-02")
        now += FRESH_FOR + 1
        m.show(Tab.Hoje)
        until("read again") { reads("/today") == 2 }
        settle()
        assertNull(m.story.value)
    }

    /** A reading asked before the mark, or a mark that did not get there: it does not come back. */
    @Test fun aMomentToldHereDoesNotComeBack() {
        val memory = dev.johnlaff.neko.ui.MomentMemory.InMemory("2026-10-01")
        val m = withMoment(memory)
        until("Hoje read") { m.today.value.view?.moment != null }
        m.momentSeen("mes:2026-09")
        until("told to the Worker") { asked.count { it == "/moments/seen" } == 1 }
        // The Worker still brings it: told again, or the next one would never come.
        m.arrived("2026-10-02")
        m.refresh()
        until("told again") { asked.count { it == "/moments/seen" } == 2 }
        settle()
        assertNull(m.today.value.view?.moment)
        assertNull(m.story.value)
        // The app closed and opened with its kept reading.
        val again = withMoment(memory)
        until("Hoje kept") { again.today.value.view != null }
        assertNull(again.today.value.view?.moment)
    }

    @Test fun aTouchFirstLeavesTheMomentWaitingInHoje() {
        val gate = hold("/today")
        val m = withMoment()
        m.arrived("2026-10-02")
        m.touched()
        gate.countDown()
        until("Hoje read") { m.today.value.view != null }
        settle()
        assertNull(m.story.value)
        assertEquals("mes:2026-09", m.today.value.view?.moment?.id)
    }

    @Test fun aMomentDoesNotOpenOverAnotherScreen() {
        val gate = hold("/today")
        val m = withMoment()
        m.arrived("2026-10-02")
        m.onHoje = false
        gate.countDown()
        until("Hoje read") { m.today.value.view != null }
        settle()
        assertNull(m.story.value)
    }

    @Test fun seeingAPastStoryKeepsTheOneWaiting() {
        val m = withMoment()
        until("Hoje read") { m.today.value.view != null }
        m.momentSeen("mes:2026-08")
        settle()
        assertEquals("mes:2026-09", m.today.value.view?.moment?.id)
        assertFalse("/moments/seen" in asked)
    }

    private fun settings() = File("src/test/resources/ajustes.json").readText().let { kotlinx.serialization.json.Json.parseToJsonElement(it) }
        .let { (it as kotlinx.serialization.json.JsonObject).getValue("settings").toString() }

    /** Ajustes read, with what its changes answer. */
    private fun atAjustes(): AppModel {
        answers["/ajustes"] = ok("ajustes.json")
        answers["/settings"] = json(200, settings())
        answers["/settings/person"] = json(200, settings())
        return model().also { m ->
            m.show(Tab.Ajustes)
            until("Ajustes read") { m.ajustes.value.view != null && !m.todayReading.value }
        }
    }

    @Test fun aChangeOfAjustesSendsOnlyItsFieldAndReadsHojeAgain() {
        val m = atAjustes()
        val before = reads("/today")
        var failed: Result<Throwable?>? = null
        m.patchSettings(dev.johnlaff.neko.ui.patch("moments", false)) { failed = Result.success(it) }
        until("saved") { failed != null }
        assertNull(failed!!.getOrNull())
        assertEquals(listOf("""PATCH {"moments":false}"""), changed.toList())
        until("Hoje read again") { reads("/today") > before }
    }

    @Test fun aChangeThatFailsSaysSoAndKeepsWhatWasThere() {
        val m = atAjustes()
        val view = m.ajustes.value.view
        answers["/settings"] = json(503, "{}")
        var failed: Throwable? = null
        m.patchSettings(dev.johnlaff.neko.ui.patch("writing", false)) { failed = it }
        until("said") { failed != null }
        assertEquals(view, m.ajustes.value.view)
        assertEquals(Session.SignedIn, m.session.value)
    }

    /** The photo is kept on the phone with the person it is of, never sent, and gone on sign-out. */
    @Test fun whatWasReadOnLiveloIsOnThePageAtOnceAndKeptByTheWorker() {
        val m = model()
        until("Faturas read") { m.invoices.value.view != null }
        val before = reads("/invoices")
        var saved: Boolean? = null
        val seen = SentReading(PointsReading(48_260, PointsReading.Expiring(1_200, "2027-01-31")), id = "a", ago = 2)
        m.savePoints(seen) { saved = it }
        until("the refusal said") { saved == false }
        assertEquals(48_250L, m.invoices.value.view?.points?.balance)
        answers["/points/reading"] = json(200, """{"balance":48260,"source":"Conferido na Livelo hoje, 08:20"}""")
        val gate = hold("/invoices")
        m.savePoints(seen) { saved = it }
        until("saved") { saved == true }
        assertEquals(48_260L, m.invoices.value.view?.points?.balance)
        gate.countDown()
        until("Faturas read again") { reads("/invoices") > before }
        assertEquals("""{"id":"a","ago":2,"balance":48260,"expiring":{"points":1200,"date":"2027-01-31"}}""", read.last())
        val days = listOf(PointsReading.Lapse("2027-01-31", 1_150), PointsReading.Lapse("2027-02-02", 50))
        m.savePoints(seen.copy(seen.read.copy(expiring = seen.read.expiring!!.copy(dates = days)))) {}
        until("each day sent") { read.size == 3 }
        assertEquals(
            """{"points":1200,"date":"2027-01-31","dates":[{"date":"2027-01-31","points":1150},{"date":"2027-02-02","points":50}]}}""",
            read.last().substringAfter(""""expiring":"""),
        )
        m.savePoints(seen.copy(seen.read.copy(expiring = null))) {}
        until("nothing to expire sent") { read.size == 4 }
        assertEquals("""{"id":"a","ago":2,"balance":48260,"expiring":null}""", read.last())
    }

    @Test fun whatWasReadOnAleloIsOnThePageAtOnceAndKeptByTheWorker() {
        val m = model()
        until("Faturas read") { m.invoices.value.view != null }
        var saved: Boolean? = null
        val card = VoucherCard("refeicao", "2222", 700_00, null, "2026-09-30", null, listOf(VoucherCard.Move("2026-10-05", "PADARIA", -18_50)))
        m.saveVouchers(SentVouchers(listOf(card), ago = 2)) { saved = it }
        until("the refusal said") { saved == false }
        assertEquals(802_00L, m.invoices.value.view?.vouchers?.cards?.first()?.balance)
        answers["/vouchers/reading"] = json(200, """{"source":"Lido na Alelo hoje, 08:20","cards":[{"kind":"refeicao","name":"Refeição","short":"VR","balance":70000}]}""")
        val gate = hold("/invoices")
        m.saveVouchers(SentVouchers(listOf(card), ago = 2)) { saved = it }
        until("saved") { saved == true }
        assertEquals(700_00L, m.invoices.value.view?.vouchers?.cards?.single()?.balance)
        gate.countDown()
        assertEquals(
            """{"ago":2,"cards":[{"kind":"refeicao","last4":"2222","balance":70000,"daily":null,"latest":"2026-09-30","next":null,"moves":[{"date":"2026-10-05","who":"PADARIA","amount":-1850}]}]}""",
            read.last(),
        )
    }

    @Test fun aPersonsPhotoStaysOnThePhoneUntilSigningOut() {
        val m = atAjustes()
        var done = false
        m.savePerson(dev.johnlaff.neko.data.PersonSetting("Bia", cards = listOf("Cartão Verde")), dev.johnlaff.neko.data.Person("Bianca", "rose"), "Zm90bw==") { done = it == null }
        until("saved") { done }
        assertEquals(mapOf("bianca" to "Zm90bw=="), m.photos.value)
        assertFalse(changed.single(), "Zm90bw" in changed.single())
        assertTrue(changed.single(), changed.single().startsWith("""PUT {"was":{"name":"Bia","cards":["Cartão Verde"]}"""))
        answers["/logout"] = json(200, "{}")
        m.logout()
        until("signed out") { m.session.value == Session.SignedOut }
        assertEquals(emptyMap<String, String>(), m.photos.value)
        // Nothing of it for the next one to open the app either.
        until("cleared") { runBlocking { neko().photos.run { read(); all.value.isEmpty() } } }
    }

    /** A save that was on its way when the phone signed out brings no photo back, even signed in again. */
    @Test fun aPhotoSavedAfterSigningOutIsNotKept() {
        val m = atAjustes()
        val gate = CountDownLatch(1)
        gates["/settings/person"] = gate
        var done = false
        m.savePerson(null, dev.johnlaff.neko.data.Person("Bianca", "rose"), "Zm90bw==") { done = true }
        until("sent") { changed.isNotEmpty() }
        answers["/logout"] = json(200, "{}")
        m.logout()
        until("signed out") { m.session.value == Session.SignedOut }
        m.signedIn()
        gate.countDown()
        until("answered") { done }
        assertEquals(emptyMap<String, String>(), m.photos.value)
    }

    @Test fun aListOfAjustesThatDoesNotOpenSaysSoUntilItDoes() {
        val m = atAjustes()
        until("said") { "devices" in m.closed.value }
        answers["/sessions"] = json(200, "[]")
        m.readDevices()
        until("read") { m.devices.value != null }
        until("no longer closed") { "devices" !in m.closed.value }
    }
}
