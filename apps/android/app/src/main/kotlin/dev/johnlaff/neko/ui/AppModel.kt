package dev.johnlaff.neko.ui

import android.os.SystemClock
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import androidx.lifecycle.viewModelScope
import dev.johnlaff.neko.NekoApp
import dev.johnlaff.neko.data.SentReading
import dev.johnlaff.neko.data.SentVouchers
import dev.johnlaff.neko.data.SubscriptionMark
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.BankCard
import dev.johnlaff.neko.data.BankLink
import dev.johnlaff.neko.data.BanksView
import dev.johnlaff.neko.data.MiaEntry
import dev.johnlaff.neko.data.Device
import dev.johnlaff.neko.data.HistoryView
import dev.johnlaff.neko.data.ScenarioBody
import dev.johnlaff.neko.data.ScenarioChange
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.MiaAsk
import dev.johnlaff.neko.data.MiaReply
import dev.johnlaff.neko.data.MiaStatus
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.Story
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.UsageSummary
import dev.johnlaff.neko.data.UserSettings
import dev.johnlaff.neko.data.Effects
import dev.johnlaff.neko.data.Neko
import dev.johnlaff.neko.data.Person
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.data.Photos
import dev.johnlaff.neko.data.normalizeName
import dev.johnlaff.neko.shortcuts.Shortcuts
import dev.johnlaff.neko.widget.WidgetRefresh
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

sealed interface Session {
    data object Checking : Session
    data object SignedOut : Session
    data object SignedIn : Session
}

/** Why the last read failed, in the terms the screen speaks to. */
enum class ReadError { Offline, SheetStructure, Other }

/** One screen's last read, whether a new one is on the way and why the last one failed. */
data class ScreenState<T>(
    val view: T? = null,
    /** A read the screen shows as such: asked for, or with nothing to show yet. */
    val loading: Boolean = false,
    val error: ReadError? = null,
    /** The sheet's message when its structure changed. */
    val detail: String? = null,
    /** The sheet itself, to put right what [detail] says. */
    val url: String? = null,
    /** The reading this phone kept, on screen until the first read of the visit lands. */
    val kept: Boolean = false,
)

typealias TodayState = ScreenState<TodayView>

/**
 * How long a screen's reading counts as fresh: showing it again within this reads nothing, and
 * after it the read is silent, the reading staying on screen (stale-while-revalidate).
 */
const val FRESH_FOR = 60_000L

/** Moments this phone remembers telling; the Worker keeps the rest. */
private const val TOLD_KEPT = 20

class AppModel(
    private val neko: Neko,
    /** A monotonic clock in ms, for how fresh each reading is; tests drive their own. */
    private val clock: () -> Long = SystemClock::elapsedRealtime,
    /** Which routine of Mia's took her screen last; the app keeps it in its preferences. */
    private val routineSeen: RoutineSeen = RoutineSeen.InMemory(),
    /** The day of the last opening and the moments told; the app keeps them in its preferences. */
    private val moments: MomentMemory = MomentMemory.InMemory(),
    private val effects: Effects,
) : ViewModel() {
    private val _session = MutableStateFlow<Session>(Session.Checking)
    val session: StateFlow<Session> = _session
    private val _today = MutableStateFlow(TodayState())
    val today: StateFlow<TodayState> = _today
    private val _invoices = MutableStateFlow(ScreenState<InvoicesView>())
    val invoices: StateFlow<ScreenState<InvoicesView>> = _invoices
    private val _months = MutableStateFlow(ScreenState<MonthsView>())
    val months: StateFlow<ScreenState<MonthsView>> = _months
    private val _ajustes = MutableStateFlow(ScreenState<AjustesView>())
    val ajustes: StateFlow<ScreenState<AjustesView>> = _ajustes
    /** How this month's end moved since its first reading, under Mês's figure; null until read. */
    private val _history = MutableStateFlow<HistoryView?>(null)
    val history: StateFlow<HistoryView?> = _history
    /** Devices signed in, for Ajustes; null until read. */
    private val _devices = MutableStateFlow<List<Device>?>(null)
    val devices: StateFlow<List<Device>?> = _devices
    private val _banks = MutableStateFlow<BanksView?>(null)
    val banks: StateFlow<BanksView?> = _banks
    private val _mia = MutableStateFlow<MiaStatus?>(null)
    val mia: StateFlow<MiaStatus?> = _mia
    /** Ajustes › Uso do Neko; null until read, or from a Worker that predates it. */
    private val _usage = MutableStateFlow<UsageSummary?>(null)
    val usage: StateFlow<UsageSummary?> = _usage
    /** The owner's photo and the people's, on this phone only. */
    val photos: StateFlow<Map<String, String>> = neko.photos.all

    /** Every read runs under it, so signing out stops the ones on their way. */
    private val reads = SupervisorJob(viewModelScope.coroutineContext.job)

    /** Hoje read now, as asked (the refresh button, a pull, "Tentar de novo"). */
    fun refresh() {
        used("ler")
        readToday(shown = true)
    }

    private fun readToday(shown: Boolean, after: Boolean = false) = load(_today, { heard(neko.today.refresh()) }, shown, after) { v ->
        effects.todayChanged(v)
        if (arrived && onHoje) v.moment?.let(::openStory)
        arrived = false
        prefetch()
        side { _mia.value = neko.api.mia() }
    }

    /** Hoje without a moment this phone already told. */
    private fun untold(v: TodayView) = if (v.moment?.id in moments.told) v.copy(moment = null) else v

    /** The same for a reading: the Worker did not hear of it, so it is said again, or the next one never comes. */
    private fun heard(v: TodayView): TodayView {
        v.moment?.id?.takeIf { it in moments.told }?.let { side { neko.api.seeMoment(it) } }
        return untold(v)
    }

    private var prefetched = false

    /**
     * After the first Hoje of a run, Faturas and Mês are read in the background, so the first tap
     * on them shows today's numbers instead of a skeleton. The Worker caches per sheet version, so
     * this costs no extra Google read when the sheet hasn't changed.
     */
    private fun prefetch() {
        if (prefetched) return
        prefetched = true
        read(Tab.Faturas, shown = false)
        read(Tab.Mes, shown = false)
    }

    /** Reads the screen now, as asked; what was read before stays on screen until the new read lands. */
    fun refresh(tab: Tab) {
        used("ler")
        read(tab, shown = true)
    }

    /**
     * Counts a screen shown or a tap ("hoje", "simular"…) on Neko's server, for Ajustes › Uso do
     * Neko. Only the name goes; a count that fails is just lost.
     */
    fun used(event: String) = side { neko.api.used(event) }

    /**
     * Hoje on screen with Para lançar saying "Dia fechado": the day counts in the streak (the
     * Worker checks the queue again), and Hoje is read again quietly to show it. Never from the
     * widget or a background refresh.
     */
    fun checkDay() = side { if (neko.api.checkHabit()) readToday(shown = false, after = true) }

    /**
     * Mia's line on Hoje tapped or set aside: it goes at once, and the Worker keeps it seen so it
     * leaves the other devices too. One that fails to say so only comes back on the next reading.
     */
    fun seeNote(id: String) {
        val v = _today.value.view
        if (v?.nota?.id == id) _today.value = _today.value.copy(view = v.copy(nota = null))
        side { neko.api.seeNote(id) }
    }

    /** The story on screen, over everything; null most of the time. */
    private val _story = MutableStateFlow<Story?>(null)
    val story: StateFlow<Story?> = _story

    /** Opens a story: the day's from its line on Hoje, a closed month's or a past one from Mês. */
    fun openStory(s: Story) {
        _story.value = s
    }

    fun closeStory() {
        _story.value = null
    }

    /** Hoje is what is on screen, with nothing over it (MainActivity). */
    var onHoje = true

    /** The app left the screen since it was last in front (not a turn of the phone). */
    var away = true

    /** The day's first opening is still untouched: the reading that lands may tell the moment. */
    private var arrived = false

    /**
     * The app came to the front by its own icon, on [day]: on the day's first time, the moment that
     * the next reading of Hoje brings opens by itself. By a notification, a shortcut or the widget's
     * Para lançar it does not: MainActivity does not say it arrived.
     */
    fun arrived(day: String) {
        arrived = moments.last != day
        moments.last = day
    }

    /** A touch or a key: whoever is already using the app is not interrupted. */
    fun touched() {
        arrived = false
    }

    /** Told or set aside: gone from Hoje here for good, and from the other devices once the Worker has it. */
    fun momentSeen(id: String) {
        val v = _today.value.view
        if (v?.moment?.id != id) return
        moments.told = (moments.told + id).takeLast(TOLD_KEPT)
        _today.value = _today.value.copy(view = v.copy(moment = null))
        side {
            neko.api.seeMoment(id)
            // Mês shows it again for a week.
            read(Tab.Mes, shown = false, after = true)
        }
    }

    /** The evening message's hour, for the account (Ajustes › Notificações e atalhos). */
    fun saveEveningHour(hour: Int, after: (Throwable?) -> Unit) = alter(after) { neko.api.saveEveningHour(hour) }

    /**
     * A tab shown or the app back in front: a fresh reading is kept as is, an older one is read
     * again in the background without a spinner, as Gmail does, and lands quietly.
     */
    fun show(tab: Tab) {
        val at = readAt[stateOf(tab)]
        if (at == null || clock() - at >= FRESH_FOR) read(tab, shown = false)
    }

    private fun stateOf(tab: Tab): MutableStateFlow<out ScreenState<*>> = when (tab) {
        Tab.Hoje -> _today
        Tab.Faturas -> _invoices
        Tab.Mes -> _months
        Tab.Ajustes -> _ajustes
    }

    private fun read(tab: Tab, shown: Boolean, after: Boolean = false) = when (tab) {
        Tab.Hoje -> readToday(shown, after)
        Tab.Faturas -> load(_invoices, { neko.caches.invoices.keep { neko.api.invoices() } }, shown, after)
        Tab.Mes -> {
            load(_months, { neko.caches.months.keep { neko.api.months() } }, shown, after)
            side { _history.value = neko.caches.history.keep { neko.api.history() } }
        }
        Tab.Ajustes -> {
            load(_ajustes, { neko.caches.ajustes.keep { neko.api.ajustes() } }, shown, after)
            readDevices()
            readBanks()
            listed("usage") { _usage.value = neko.api.usage() }
        }
    }

    /** A read that only adds to a screen: when it fails, the screen just goes without it. */
    private fun side(read: suspend () -> Unit) {
        viewModelScope.launch(reads) {
            runCatching { read() }.onFailure { e ->
                if (e is ApiException && e.status == 401) signedOut()
            }
        }
    }

    /** Ajustes' own lists that did not open when last read ("devices", "banks", "usage"): each says so on its page. */
    private val _closed = MutableStateFlow(emptySet<String>())
    val closed: StateFlow<Set<String>> = _closed

    private fun listed(name: String, read: suspend () -> Unit) = side {
        val failed = runCatching { read() }.exceptionOrNull()
        _closed.update { if (failed == null) it - name else it + name }
        failed?.let { throw it }
    }

    fun readDevices() = listed("devices") { _devices.value = neko.api.sessions() }

    fun readBanks() = listed("banks") { _banks.value = neko.api.banks() }

    /**
     * A change the owner asked for: unlike a read, its failure is said, by the place that asked.
     * [after] hears why it failed, or null once done (a sheet closes, a choice goes back).
     */
    private fun alter(after: (Throwable?) -> Unit, run: suspend () -> Unit) {
        viewModelScope.launch {
            val failed = runCatching { run() }.exceptionOrNull()
            if (failed is kotlinx.coroutines.CancellationException) throw failed
            if (failed is ApiException && failed.status == 401) signedOut()
            after(failed)
        }
    }

    private fun change(after: (Boolean) -> Unit, run: suspend () -> Unit) = alter({ after(it == null) }, run)

    fun endSession(id: String, after: (Throwable?) -> Unit) = alter(after) {
        neko.api.endSession(id)
        _devices.update { list -> list?.filterNot { it.id == id } }
        readDevices()
    }

    fun endOtherSessions(after: (Throwable?) -> Unit) = alter(after) {
        neko.api.endOtherSessions()
        _devices.update { list -> list?.filter { it.current } }
        readDevices()
    }

    /** The banks after a change that is already saved: a reading that fails leaves them as [now] says. */
    private suspend fun banksAre(now: (BanksView) -> BanksView) {
        _banks.update { it?.let(now) }
        runCatching { neko.api.banks() }.onSuccess { if (_session.value == Session.SignedIn) _banks.value = it }
        // Which bank is read, whose card it is and what is savings all change the day.
        readToday(shown = false, after = true)
        read(Tab.Faturas, shown = false, after = true)
    }

    /** Ajustes › Bancos e contas: the Worker reads a newly linked bank in the background. */
    fun saveBanks(items: List<BankLink>, after: (Throwable?) -> Unit) = alter(after) {
        neko.api.saveBanks(items)
        banksAre { v -> v.copy(items = v.items.filter { i -> items.any { it.itemId == i.itemId } }) }
    }

    fun saveBankCards(cards: List<BankCard>, after: (Throwable?) -> Unit) = alter(after) {
        neko.api.saveBankCards(cards)
        banksAre { it.copy(cards = cards) }
    }

    /** Ajustes › Bancos e contas: whether an account keeps savings; Para lançar changes with it. */
    fun saveAccountUse(account: String, use: String, after: (Throwable?) -> Unit) = alter(after) {
        neko.api.accountUse(account, use)
        banksAre { v -> v.copy(items = v.items.map { i -> i.copy(accounts = i.accounts.map { if (it.id == account) it.copy(use = use) else it }) }) }
    }

    /**
     * Faturas › Assinaturas: a decision or "Não é assinatura", then the screen read again with it.
     * A review saves each one as it goes and reads the screen once at the end (`reread` false).
     */
    fun markSubscription(
        key: String,
        mark: SubscriptionMark? = null,
        hidden: Boolean? = null,
        reread: Boolean = true,
        after: (Boolean) -> Unit = {},
    ) = change(after) {
        neko.api.markSubscription(key, mark, hidden)
        if (reread) read(Tab.Faturas, shown = false, after = true)
    }

    /** The end of "Revisar uma a uma", or leaving it: the screen read again with its decisions. */
    fun reviewed() {
        read(Tab.Faturas, shown = false, after = true)
    }

    /** Faturas › De quem é: a purchase marked as someone else's (or split), then the screen read again. */
    fun markOwner(key: String, person: String?, share: Long? = null, after: (Boolean) -> Unit = {}) = change(after) {
        neko.api.markOwner(key, person, share)
        read(Tab.Faturas, shown = false, after = true)
    }

    /** Pontos Livelo › Ver na Livelo: what was read there, on the page at once, then the screen read again. */
    fun savePoints(sent: SentReading, after: (Boolean) -> Unit) = change(after) {
        val points = neko.api.pointsReading(sent)
        _invoices.update { it.copy(view = it.view?.copy(points = points)) }
        read(Tab.Faturas, shown = false, after = true)
    }

    /** Alelo › Ver na Alelo: what was read there, on the page at once, then the screen read again. */
    fun saveVouchers(sent: SentVouchers, after: (Boolean) -> Unit) = change(after) {
        val vouchers = neko.api.vouchersReading(sent)
        _invoices.update { it.copy(view = it.view?.copy(vouchers = vouchers)) }
        read(Tab.Faturas, shown = false, after = true)
    }

    /** Faturas › a person: when their part goes into the sheet, then the screen read again. */
    fun markPerson(person: String, onArrival: Boolean, after: (Boolean) -> Unit = {}) = change(after) {
        neko.api.markPerson(person, onArrival)
        read(Tab.Faturas, shown = false, after = true)
    }

    /** Ids of writes whose answer never came: tapping again sends the same id, which writes once. */
    private val unanswered = mutableMapOf<String, String>()

    /**
     * A write to the sheet. It runs on the model's scope, so leaving the screen or scrolling the
     * item away does not cancel it halfway; the caller only waits for it. When the connection
     * drops, the id is kept for the same write, and the Worker reports the first one.
     */
    private suspend fun <T> write(what: String, block: suspend (String) -> T): T =
        viewModelScope.async {
            val id = unanswered.getOrPut(what) { java.util.UUID.randomUUID().toString() }
            try {
                block(id).also { unanswered.remove(what) }
            } catch (e: ApiException) {
                // A refusal is final; after a 5xx the write may have landed, so the retry keeps the id.
                if (e.status < 500) unanswered.remove(what)
                throw e
            }
        }.await()

    /** Para lançar and Lançar à mão; each answer reads Hoje again, which drops what was done. */
    val launcher = object : Launcher {
        override val fill: (suspend (String, List<String>) -> MiaEntry?)?
            get() = _mia.value?.takeIf { it.ligada && it.pausadaAte == null }?.let { { f, c -> neko.api.miaEntry(f, c) } }

        override suspend fun launch(draft: JsonObject, key: String?, adjust: Pair<String, Long>?): String = write("launch:$key|$draft|$adjust") { id ->
            val r = neko.api.launch(id, draft, key, adjust)
            if (r.state != "done") throw ApiException(422, "write", r.error ?: "Não gravou. A planilha ficou como estava.")
            readToday(shown = false, after = true)
            r.entryId
        }

        override suspend fun lines(draft: JsonObject, key: String?, adjust: Pair<String, Long>?) = neko.api.lines(draft, key, adjust)

        /** Half a minute, and the owner may go to Mês meanwhile: it goes on, and says how it went on the way back. */
        override val banks = RefreshBanks(viewModelScope, this)

        override suspend fun refreshBanks(): Banks =
            neko.api.refreshBanks().also { readToday(shown = false, after = true) }.let {
                when {
                    it.signIn -> Banks.SignIn
                    it.ok -> Banks.Done
                    else -> Banks.Failed
                }
            }

        override suspend fun meuPluggySignIn(): String = neko.api.meuPluggySignIn()

        override suspend fun meuPluggySession(cookie: String): Boolean = neko.api.meuPluggySession(cookie)

        override suspend fun undo(id: String): Boolean =
            if (id.startsWith(IGNORED)) {
                neko.api.unignore(id.removePrefix(IGNORED))
                readToday(shown = false, after = true)
                true
            } else write("undo:$id") { _ ->
                (neko.api.undo(id).state == "undone").also {
                    readToday(shown = false, after = true)
                    // Desfazer after the Diário previsto also puts its setting back.
                    read(Tab.Ajustes, shown = false, after = true)
                }
            }

        override suspend fun ignore(key: String) {
            neko.api.ignore(key)
            readToday(shown = false, after = true)
        }

        override suspend fun account(account: String, use: String) {
            neko.api.accountUse(account, use)
            readToday(shown = false, after = true)
        }

        override suspend fun previsto(value: Long): String = write("previsto:$value") { id ->
            val r = neko.api.previsto(id, value)
            if (r.state != "done") throw ApiException(422, "write", r.error ?: "Não gravou. A planilha ficou como estava.")
            readToday(shown = false, after = true)
            read(Tab.Ajustes, shown = false, after = true)
            r.entryId
        }

        override suspend fun keepPrevisto() {
            neko.api.keepPrevisto()
            readToday(shown = false, after = true)
        }
    }

    /** Faturas › "Ler a fatura do banco", kept here: leaving the screen during the read loses nothing. */
    val statement = StatementRead()

    /** Reads the bank's bill PDF (base64); a kept read shows on the bills at once. */
    fun readStatement(pdf: String) {
        if (statement.reading) return
        statement.reading = true
        statement.answer = null
        statement.failed = null
        viewModelScope.launch {
            try {
                val answer = neko.api.readStatement(pdf)
                statement.answer = answer
                if (answer.read) read(Tab.Faturas, shown = false, after = true)
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                statement.failed = reasonOf(e)
            } finally {
                statement.reading = false
            }
        }
    }

    /** Hoje's "Perguntar à Mia"; the Worker runs the tools and checks the answer. */
    suspend fun askMia(ask: MiaAsk): MiaReply = neko.api.askMia(ask)

    /** Mia's conversation, kept while the app lives, so leaving her screen and coming back finds it. */
    val miaChat = MiaChat()

    /** Mia 2: her answer as it streams, and Stop; the Worker runs her agent and checks every R$. */
    val mia2Talk = object : Mia2Talk {
        override fun ask(ask: dev.johnlaff.neko.data.Mia2Ask) = neko.api.askMia2(ask)
        override suspend fun stop(sessao: String) = neko.api.stopMia2(sessao)
        override suspend fun routine() = neko.api.mia2Rotina()?.also { r ->
            // Read on her screen, her routine leaves the line on Hoje too, here and elsewhere.
            if (_today.value.view?.nota?.id == "rotina:${r.id}") seeNote("rotina:${r.id}")
        }?.takeIf { it.id != routineSeen.last }
        override fun routineShown(id: String) {
            routineSeen.last = id
            seeNote("rotina:$id")
        }

        override fun ended(proposed: Boolean, rests: Boolean) {
            if (proposed) readToday(shown = false, after = true)
            if (rests) side { _mia.value = neko.api.mia() }
        }

        override suspend fun talks() = neko.api.miaTalks()
        override suspend fun talk(id: String) = neko.api.miaTalk(id)
        override suspend fun deleteTalk(id: String) = neko.api.deleteMiaTalk(id)
        override suspend fun deleteTalks() = neko.api.deleteMiaTalks()
        override suspend fun rate(sessao: String, n: Int, boa: Boolean?, motivo: String?) = neko.api.rateMia(sessao, n, boa, motivo)
        override suspend fun hear(sessao: String, n: Int) = neko.api.hearMia(sessao, n)
        override suspend fun memories() = neko.api.miaMemories()
        override suspend fun deleteMemory(id: String) = neko.api.deleteMiaMemory(id)
        override suspend fun deleteMemories() = neko.api.deleteMiaMemories()
        override suspend fun undoMemory(texto: String, caminho: String) = neko.api.undoMiaMemory(texto, caminho)
        override suspend fun savePrefs(sobre: Boolean, memoria: Boolean?) = neko.api.saveMiaPrefs(sobre, memoria).also { p ->
            _mia.update { it?.copy(sobre = p.sobre, memoria = p.memoria) }
        }
    }

    /** Mia 2's conversation, kept like the first one's. */
    val mia2Chat = Mia2Chat()

    /** Simular; the Worker does the math, as for every other figure, and saves nothing. */
    suspend fun scenarios(changes: List<ScenarioChange>): List<ScenarioView> = neko.api.scenarios(ScenarioBody(changes = changes))

    /** When each screen was last read well, on [clock]; a screen not read this run is missing. */
    private val readAt = mutableMapOf<MutableStateFlow<out ScreenState<*>>, Long>()

    /** Screens with a read on its way, shown or silent: a second one is never started. */
    private val reading = mutableSetOf<MutableStateFlow<out ScreenState<*>>>()

    /** Hoje is being read, silently or not: what Mia just left in Para lançar is on its way. */
    private val _todayReading = MutableStateFlow(false)
    val todayReading: StateFlow<Boolean> = _todayReading

    /**
     * Screens asked to read again while a read was on its way. That read may have left before a
     * write (Lançar, Desfazer), so one more follows it: the screen never settles on the old sheet.
     */
    private val again = mutableSetOf<MutableStateFlow<out ScreenState<*>>>()

    /**
     * Reads one screen. A [shown] read (asked for) spins the head; a silent one does only when
     * there is nothing to show yet, and when it fails the last reading stays, marked offline.
     */
    private fun <T> load(
        state: MutableStateFlow<ScreenState<T>>,
        read: suspend () -> T,
        shown: Boolean,
        /** The sheet just changed (a write): a read already on its way may predate it. */
        after: Boolean = false,
        done: (T) -> Unit = {},
    ) {
        val spin = shown || state.value.view == null
        // Already reading: a refresh asked meanwhile spins until that read lands.
        if (!reading.add(state)) {
            if (spin) state.update { it.copy(loading = true) }
            if (after) again.add(state)
            return
        }
        if (spin) state.update { it.copy(loading = true) }
        if (state === _today) _todayReading.value = true
        viewModelScope.launch(reads) {
            val result = runCatching { read() }
            // Signed out while it was read: nothing of it goes on screen.
            ensureActive()
            reading.remove(state)
            // The sheet changed while it was read: those figures may predate the write, and the read
            // that comes next brings the ones after it.
            val late = again.remove(state)
            if (late && result.isSuccess) {
                load(state, read, shown = false, done = done)
                return@launch
            }
            result.onSuccess { v ->
                readAt[state] = clock()
                state.value = ScreenState(view = v)
                done(v)
            }
            result.onFailure { e ->
                if (e is ApiException && e.status == 401) {
                    signedOut()
                    return@launch
                }
                val error = readError(e)
                state.update {
                    // Out of its format until a reading lands: a later failure (the connection, Google)
                    // says nothing of the format, and taken alone it would bring the old figures back.
                    if (it.error == ReadError.SheetStructure && error != ReadError.SheetStructure) it.copy(loading = false)
                    else it.copy(loading = false, error = error, detail = (e as? ApiException)?.message, url = (e as? ApiException)?.url)
                }
            }
            if (late) load(state, read, shown = false, done = done)
            else if (state === _today) _todayReading.value = false
        }
    }

    /** One change of the settings at a time, in the order asked: an answer never lands over a later one. */
    private val settling = Mutex()

    /**
     * A change made in Ajustes: it goes on when its page is left. [after] hears why it failed, or
     * null once Ajustes has it.
     */
    private fun settle(after: (Throwable?) -> Unit, save: suspend () -> UserSettings) {
        viewModelScope.launch {
            val failed = runCatching { settling.withLock { settled(save()) } }.exceptionOrNull()
            if (failed is kotlinx.coroutines.CancellationException) throw failed
            if (failed is ApiException && failed.status == 401) signedOut()
            // Another device renamed or removed them: the list catches up.
            if (failed is ApiException && failed.code == "person-gone") read(Tab.Ajustes, shown = false, after = true)
            after(failed)
        }
    }

    /** Ajustes with what was just saved, then the screens whose figures follow it (and the widget). */
    private suspend fun settled(s: UserSettings) {
        // A read already on its way may have left before the change.
        if (_ajustes in reading) again.add(_ajustes)
        val view = runCatching { neko.caches.ajustes.keep { neko.api.ajustes() } }.getOrNull()
        if (_session.value != Session.SignedIn) return
        _ajustes.update { st -> if (view != null) ScreenState(view = view) else st.copy(view = st.view?.copy(settings = s)) }
        if (view != null) readAt[_ajustes] = clock() else readAt.remove(_ajustes)
        readToday(shown = false, after = true)
        read(Tab.Faturas, shown = false, after = true)
    }

    /** One change of Ajustes, only with the fields it sends. */
    fun patchSettings(change: JsonObject, after: (Throwable?) -> Unit) = settle(after) { neko.api.patchSettings(change) }

    /**
     * Ajustes › Pessoas: [was] is who the page opened with, null when new. The photo stays on
     * this phone, and goes with the person when the name changes.
     */
    fun savePerson(was: PersonSetting?, person: Person, photo: String?, after: (Throwable?) -> Unit) {
        val keep = photoKeeper()
        settle(after) {
            neko.api.savePerson(was, person).also { keep(normalizeName(person.name), photo, was?.let { normalizeName(it.name) }) }
        }
    }

    fun removePerson(name: String, after: (Throwable?) -> Unit) {
        val keep = photoKeeper()
        settle(after) { neko.api.removePerson(name).also { keep(normalizeName(name), null, null) } }
    }

    /** Ajustes › Você: what Neko calls the owner, and their photo. */
    fun saveOwner(name: String, photo: String?, after: (Throwable?) -> Unit) {
        val keep = photoKeeper()
        settle(after) { neko.api.patchSettings(buildJsonObject { put("ownName", name) }).also { keep(Photos.OWN, photo, null) } }
    }

    /** How many sessions ended on this phone while the app was open. */
    private var ended = 0

    /** Keeps the photo of a save that is on its way, unless the session that sent it ended meanwhile. */
    private fun photoKeeper(): suspend (String, String?, String?) -> Unit {
        val at = ended
        return { key, photo, was -> if (at == ended) neko.photos.set(key, photo, was) }
    }

    /**
     * Hoje › Conferência: sets points aside (hide) or brings them back, on the settings as the
     * Worker has them now, since the site may have checked others. True once saved; Hoje is then
     * read again, as the Worker filters the points it sends.
     */
    suspend fun review(keys: List<String>, hide: Boolean): Boolean {
        val done = CompletableDeferred<Boolean>()
        settle({ done.complete(it == null) }) {
            val now = neko.api.settings().reviewed
            val next = if (hide) (now + keys).takeLast(300) else now - keys.toSet()
            neko.api.patchSettings(buildJsonObject { put("reviewed", JsonArray(next.map(::JsonPrimitive))) })
        }
        return done.await()
    }

    fun signedIn() {
        _session.value = Session.SignedIn
        readToday(shown = false)
    }

    fun logout() {
        viewModelScope.launch {
            neko.api.logout()
            signedOut()
        }
    }

    private fun signedOut() {
        ended++
        reads.cancelChildren()
        reading.clear()
        _todayReading.value = false
        again.clear()
        neko.today.clear()
        neko.caches.clear()
        neko.cookies.clear()
        neko.photos.clear()
        prefetched = false
        readAt.clear()
        _today.value = TodayState()
        _invoices.value = ScreenState()
        _months.value = ScreenState()
        _ajustes.value = ScreenState()
        _history.value = null
        _devices.value = null
        _banks.value = null
        _story.value = null
        _mia.value = null
        _usage.value = null
        _closed.value = emptySet()
        miaChat.clear()
        miaChat.limited = false
        mia2Chat.forget()
        _session.value = Session.SignedOut
        effects.todayChanged(null)
    }

    // Last in the class: it starts reading at once, and a read uses the properties above. Off the main
    // thread (the tests), it could get there before they were set, and Hoje was never read.
    init {
        viewModelScope.launch {
            // Every screen opens with its last reading, read off the main thread while the splash shows.
            _today.value = TodayState(view = neko.today.cached()?.let(::untold), kept = true)
            _invoices.value = ScreenState(view = neko.caches.invoices.read())
            _months.value = ScreenState(view = neko.caches.months.read())
            _ajustes.value = ScreenState(view = neko.caches.ajustes.read())
            _history.value = neko.caches.history.read()
            neko.photos.read()
            // A cached Hoje means this phone signed in before: show it while the session is checked.
            if (_today.value.view != null) _session.value = Session.SignedIn
            val signedIn = runCatching { neko.api.me().email != null }
            _session.value = when {
                signedIn.getOrNull() == true -> Session.SignedIn
                // Offline: keep what was shown; the next refresh will tell.
                signedIn.isFailure && _today.value.view != null -> Session.SignedIn
                else -> Session.SignedOut
            }
            if (_session.value == Session.SignedIn) readToday(shown = false)
            // Signed out from another device while the app was closed.
            else if (_today.value.view != null) effects.todayChanged(null)
        }
    }
}

/** How the activity gets its AppModel: the app's one Neko, and the widget and shortcut effects. */
val AppModelFactory = viewModelFactory {
    initializer {
        val app = this[APPLICATION_KEY] as NekoApp
        AppModel(
            app.neko,
            effects = { view ->
                WidgetRefresh.redraw(app)
                Shortcuts.lancar(app, view?.todayUrl)
                dev.johnlaff.neko.tile.LancarTile.refresh(app)
                if (view == null) forgetSites()
            },
            routineSeen = RoutineSeen.Stored(app),
            moments = MomentMemory.Stored(app),
        )
    }
}

private fun readError(e: Throwable) = when {
    e is ApiException && e.code == "sheet-structure" -> ReadError.SheetStructure
    e is ApiException -> ReadError.Other
    else -> ReadError.Offline
}

/** The app's four places, in dock order. */
enum class Tab(val label: String) { Hoje("Hoje"), Faturas("Faturas"), Mes("Mês"), Ajustes("Ajustes") }
