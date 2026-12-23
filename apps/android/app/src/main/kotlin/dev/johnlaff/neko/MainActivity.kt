package dev.johnlaff.neko

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.runtime.CompositionLocalProvider
import dev.johnlaff.neko.ui.LocalRail
import dev.johnlaff.neko.ui.LocalMia
import dev.johnlaff.neko.ui.MiaEntry
import dev.johnlaff.neko.ui.RAIL_FROM
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.animation.AnimatedContent
import dev.johnlaff.neko.ui.tabChange
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.johnlaff.neko.ui.AjustesScreen
import dev.johnlaff.neko.reminders.Reminders
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import dev.johnlaff.neko.security.AppLock
import dev.johnlaff.neko.shortcuts.Launch
import dev.johnlaff.neko.shortcuts.launchFor
import dev.johnlaff.neko.ui.AppModel
import dev.johnlaff.neko.ui.AppModelFactory
import dev.johnlaff.neko.ui.Dock
import dev.johnlaff.neko.ui.FaturasActions
import dev.johnlaff.neko.ui.FaturasScreen
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.MonthAsk
import dev.johnlaff.neko.ui.LocalLedger
import dev.johnlaff.neko.ui.LockScreen
import dev.johnlaff.neko.ui.LockSwitch
import dev.johnlaff.neko.ui.LoginScreen
import dev.johnlaff.neko.ui.MesScreen
import dev.johnlaff.neko.ui.MiaScreen
import dev.johnlaff.neko.ui.Mia2Screen
import dev.johnlaff.neko.ui.MiaAbout
import dev.johnlaff.neko.ui.MiaBill
import dev.johnlaff.neko.ui.MiaMemories
import dev.johnlaff.neko.ui.MiaPlace
import dev.johnlaff.neko.ui.MiaQueue
import dev.johnlaff.neko.ui.MiaTalks
import dev.johnlaff.neko.ui.rememberLaunches
import androidx.lifecycle.viewModelScope
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.BanksList
import dev.johnlaff.neko.ui.rememberPhotos
import dev.johnlaff.neko.ui.rememberAjustesPlaces
import dev.johnlaff.neko.ui.People
import dev.johnlaff.neko.ui.LocalPeople
import dev.johnlaff.neko.ui.UsageList
import dev.johnlaff.neko.ui.AjustesActions
import dev.johnlaff.neko.ui.DevicesList
import dev.johnlaff.neko.ui.RemindersSwitch
import dev.johnlaff.neko.ui.PurchasesSwitch
import dev.johnlaff.neko.purchases.Purchases
import dev.johnlaff.neko.ui.Session
import dev.johnlaff.neko.ui.SimularScreen
import dev.johnlaff.neko.ui.StoryDialog
import dev.johnlaff.neko.ui.Tab
import java.time.LocalDate
import java.time.ZoneId

class MainActivity : ComponentActivity() {
    private val model: AppModel by viewModels { AppModelFactory }
    private val clock get() = (application as NekoApp).lock
    /** The app lock is waiting: nothing but the lock screen is drawn. */
    private var locked by mutableStateOf(false)
    private var lockOn by mutableStateOf(false)
    /** A shortcut asked for this place; taken once. */
    private var request by mutableStateOf<Launch?>(null)
    /** The widget's "N para lançar" was tapped and Hoje has not shown Para lançar yet. */
    private var queuePending by mutableStateOf(false)
    /** This opening came from a notification, a shortcut or the widget: it already has where to go. */
    private var asked = false
    /** A month a warning on Hoje asked Mês to open; taken once. */
    private var monthAsk by mutableStateOf<MonthAsk?>(null)
    /** The month of a bill read in Mia's conversation, for Faturas to open; taken once. */
    private var billAsk by mutableStateOf<MonthAsk?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        // The system splash stays until the session is known, instead of a blank page.
        installSplashScreen().setKeepOnScreenCondition { model.session.value == Session.Checking }
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) handle(intent)
        // A rotation while Hoje is still loading keeps the widget's tap.
        else queuePending = savedInstanceState.getBoolean(QUEUE_PENDING)
        lockOn = AppLock.enabled(this)
        AppLock.guardWindow(this, lockOn)
        dev.johnlaff.neko.security.Privacy.load(this)
        setContent {
            NekoTheme {
                val session by model.session.collectAsStateWithLifecycle()
                var tab by rememberSaveable { mutableStateOf(Tab.Hoje) }
                // Mia's own screen, over the tabs and without the dock, as the site's /mia.
                var miaOpen by rememberSaveable { mutableStateOf(false) }
                // One of her pages (Conversas, O que a Mia lembra, Antes de conversar), over her or over Ajustes.
                var miaPlace by rememberSaveable { mutableStateOf<MiaPlace?>(null) }
                // Simular's own screen, the same way (the site's /simular); closing it forgets it all.
                var simOpen by rememberSaveable { mutableStateOf(false) }
                // Faturas is on a review, whose answers take the tabs' place.
                var reviewing by remember { mutableStateOf(false) }
                // A tab reached from one of Mia's answers: back returns to her, as the site's history does.
                var fromMia by rememberSaveable { mutableStateOf(false) }
                // Para lançar reached from a bill the bank disagrees with: back returns to that bill.
                var fromFaturas by rememberSaveable { mutableStateOf(false) }
                // Goes up at each tap on Faturas' tab while it is the open one: back to its start.
                var faturasHome by rememberSaveable { mutableIntStateOf(0) }
                // Where Ajustes was opened from (a tab, or "simular"): its Voltar and back return
                // there, as the site's history does (Corrigir em Ajustes from Faturas lands on Faturas).
                var ajustesFrom by rememberSaveable { mutableStateOf("hoje") }
                // The tab under it, Simular's included (Hoje from the launcher's shortcut, Mês from Mês).
                var ajustesTab by rememberSaveable { mutableStateOf(Tab.Hoje) }
                // The tab Mia was opened from, so her first questions are about it.
                var miaTopic by rememberSaveable { mutableStateOf("hoje") }
                // The tab under her, where closing her lands.
                var miaTab by rememberSaveable { mutableStateOf(Tab.Hoje) }
                // Which way in was used (now only "head"), so closing her hands it the focus back.
                var miaBy by rememberSaveable { mutableStateOf("head") }
                val miaEntry = remember {
                    MiaEntry(
                        onOpen = { topic, by ->
                            miaTopic = topic
                            miaBy = by
                            miaTab = tab
                            fromMia = false
                            miaOpen = true
                        },
                        talking = { model.miaChat.talk.isNotEmpty() || model.mia2Chat.turns.isNotEmpty() },
                    )
                }
                val closeMia = {
                    miaOpen = false
                    miaEntry.returning = miaBy
                }
                // Switching shows the last reading at once; only one older than a minute is read
                // again, silently (refresh, a pull or "Tentar de novo" read now and say so).
                val go = { t: Tab ->
                    tab = t
                    if (t == Tab.Faturas) fromFaturas = false
                    model.show(t)
                }
                val ajustesPlaces = rememberAjustesPlaces()
                val openAjustes = { from: String, page: String ->
                    fromMia = false
                    ajustesFrom = from
                    ajustesPlaces.start(page)
                    ajustesTab = if (tab == Tab.Ajustes) Tab.Hoje else tab
                    go(Tab.Ajustes)
                }
                val leaveAjustes = {
                    go(ajustesTab)
                    if (ajustesFrom == "simular") simOpen = true
                }
                LaunchedEffect(request, session) {
                    val r = request ?: return@LaunchedEffect
                    if (session != Session.SignedIn) return@LaunchedEffect
                    fromMia = false
                    fromFaturas = false
                    go(r.tab)
                    // Mia's routine opens her screen over Hoje, where closing her lands.
                    if (r.mia) {
                        miaTopic = "hoje"
                        miaTab = r.tab
                    }
                    miaPlace = null
                    miaOpen = r.mia
                    simOpen = r.simulate
                    if (r.simulate) model.used("simular")
                    if (r.queue) queuePending = true
                    request = null
                }
                // Signing out from Ajustes and back in lands on Hoje, which is read on sign-in.
                LaunchedEffect(session) {
                    if (session == Session.SignedOut) {
                        tab = Tab.Hoje
                        miaOpen = false
                        miaPlace = null
                        simOpen = false
                        fromFaturas = false
                    }
                }
                // Coming back to the app after a while reads the sheet again, silently, like the site does.
                LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
                    if (session == Session.SignedIn) model.show(tab)
                }
                // A moment opens by itself only over Hoje.
                LaunchedEffect(tab, miaOpen, miaPlace, simOpen) { model.onHoje = tab == Tab.Hoje && !miaOpen && miaPlace == null && !simOpen }
                // Each screen shown counts once, and again when the app comes back to the front, as
                // on the site: only how often, for Ajustes › Uso do Neko. The tabs' names are the
                // site's ("hoje", "faturas", "mes", "ajustes"); turning the phone counts nothing.
                val screen = if (miaOpen) "mia" else tab.name.lowercase()
                var counted by rememberSaveable { mutableStateOf<String?>(null) }
                LaunchedEffect(screen, session) {
                    if (session == Session.SignedIn && screen != counted) model.used(screen)
                    counted = screen.takeIf { session == Session.SignedIn }
                }
                var away by remember { mutableStateOf(false) }
                LifecycleEventEffect(Lifecycle.Event.ON_STOP) { away = true }
                LifecycleEventEffect(Lifecycle.Event.ON_START) {
                    if (away && session == Session.SignedIn) model.used(screen)
                    away = false
                }
                // Back from another place returns to Hoje before leaving the app.
                BackHandler(enabled = session == Session.SignedIn && (tab != Tab.Hoje || fromMia || fromFaturas)) {
                    if (fromMia) {
                        go(miaTab)
                        miaOpen = true
                        fromMia = false
                    } else if (tab == Tab.Ajustes) {
                        leaveAjustes()
                    } else if (tab == Tab.Hoje) {
                        go(Tab.Faturas)
                    } else {
                        go(Tab.Hoje)
                    }
                }
                // Registered last, so on Mia's or Simular's screen back closes it first.
                BackHandler(enabled = session == Session.SignedIn && miaOpen) { closeMia() }
                BackHandler(enabled = session == Session.SignedIn && simOpen) { simOpen = false }
                // Over both: back returns to her, or to Ajustes when it was opened from there.
                BackHandler(enabled = session == Session.SignedIn && miaPlace != null) { miaPlace = null }
                val photos by model.photos.collectAsStateWithLifecycle()
                val faces = rememberPhotos(photos)
                val profiles = model.invoices.collectAsStateWithLifecycle().value.view?.profiles.orEmpty()
                val people = remember(faces, profiles) { People(profiles, faces) }
                BoxWithConstraints(Modifier.fillMaxSize().background(LocalLedger.current.bg)) {
                    val rail = maxWidth >= RAIL_FROM
                    when (session) {
                        Session.Checking -> Unit
                        Session.SignedOut -> LoginScreen(onSignedIn = model::signedIn)
                        Session.SignedIn if locked -> {
                            // Asks as soon as the lock shows; cancelling leaves the button to try again.
                            LaunchedEffect(Unit) { unlock() }
                            LockScreen(::unlock)
                        }
                        Session.SignedIn -> CompositionLocalProvider(LocalRail provides rail, LocalPeople provides people) {
                            // The screen slides a little toward the tab's side of the dock, as on the
                            // site; the dock stays put.
                            val shift = with(LocalDensity.current) { 24.dp.roundToPx() }
                            // Each tab keeps its scroll, picked month and open panels while away.
                            val saved = androidx.compose.runtime.saveable.rememberSaveableStateHolder()
                            val mia by model.mia.collectAsStateWithLifecycle()
                            // Whether Mia is on, as last known: her button is in the bar from the
                            // first frame instead of pushing the tabs aside when her status lands
                            // (as the site's).
                            val ui = remember { getSharedPreferences("neko.ui", MODE_PRIVATE) }
                            val miaKnown = mia?.ligada
                            LaunchedEffect(miaKnown) { if (miaKnown != null) ui.edit().putBoolean("miaOn", miaKnown).apply() }
                            val miaOn = miaKnown ?: ui.getBoolean("miaOn", true)
                            val toScreen = { tela: String ->
                                go(when (tela) { "faturas" -> Tab.Faturas; "mes" -> Tab.Mes; else -> Tab.Hoje })
                            }
                            val toMonth = { key: String? ->
                                monthAsk = MonthAsk(key)
                                go(Tab.Mes)
                            }
                            // A value's screen opens in place of hers; back from it returns to her.
                            val leaveMia = { open: () -> Unit ->
                                miaOpen = false
                                open()
                                fromMia = true
                            }
                            // Mia's and Simular's screens slide in from past the tabs and back out, as on the site.
                            val over = when {
                                miaPlace != null -> miaPlace!!.name
                                miaOpen -> "mia"
                                simOpen -> "simular"
                                else -> "tabs"
                            }
                            // Her pages come in from past her, too: the tabs, her (or Simular), then a page.
                            val side = { o: String -> when (o) { "tabs" -> Tab.Hoje; "mia", "simular" -> Tab.Faturas; else -> Tab.Ajustes } }
                            // What was launched and can still be undone, on Hoje and in Mia's cards alike.
                            val launches = rememberLaunches()
                            AnimatedContent(
                                over,
                                transitionSpec = { tabChange(side(initialState), side(targetState), shift) },
                                label = "over",
                            ) { place ->
                            if (place == "simular") {
                                SimularScreen(model::scenarios, onBack = { simOpen = false }, onAjustes = { simOpen = false; openAjustes("simular", "hoje") })
                            } else if (place == MiaPlace.Talks.name) {
                                MiaTalks(model.mia2Chat, model.mia2Talk, onBack = { miaPlace = null }, onOpen = { kept ->
                                    if (kept == null) model.mia2Chat.restart(model.viewModelScope, model.mia2Talk)
                                    else model.mia2Chat.openTalk(kept, model.viewModelScope, model.mia2Talk)
                                    // Reached from Ajustes, she opens over it: closing her lands back there.
                                    if (!miaOpen) {
                                        miaTopic = "hoje"
                                        miaTab = tab
                                        fromMia = false
                                    }
                                    miaPlace = null
                                    miaOpen = true
                                })
                            } else if (place == MiaPlace.Memories.name) {
                                MiaMemories(model.mia2Chat, model.mia2Talk, onBack = { miaPlace = null })
                            } else if (place == MiaPlace.About.name) {
                                MiaAbout(onBack = { miaPlace = null })
                            } else if (place == "mia" && mia?.versao == 2) {
                                val today by model.today.collectAsStateWithLifecycle()
                                val todayReading by model.todayReading.collectAsStateWithLifecycle()
                                Mia2Screen(
                                    mia, model.mia2Talk, model.mia2Chat, model.viewModelScope,
                                    onBack = closeMia,
                                    onScreen = { tela -> leaveMia { toScreen(tela) } },
                                    onMonth = { key -> leaveMia { toMonth(key) } },
                                    topic = miaTopic,
                                    queued = miaEntry::takeQueued,
                                    onTalks = { miaPlace = MiaPlace.Talks },
                                    queue = MiaQueue(today, todayReading, model.launcher, launches, onHoje = { leaveMia { toScreen("hoje") } }),
                                    bill = MiaBill(model.statement, model::readStatement, onMonth = { m -> leaveMia { billAsk = MonthAsk(m); toScreen("faturas") } }),
                                )
                            } else if (place == "mia") {
                                MiaScreen(
                                    mia, model::askMia, model.miaChat, model.viewModelScope,
                                    onBack = closeMia,
                                    onScreen = { tela -> leaveMia { toScreen(tela) } },
                                    onMonth = { key -> leaveMia { toMonth(key) } },
                                    topic = miaTopic,
                                )
                            } else CompositionLocalProvider(LocalMia provides miaEntry.takeIf { miaOn }) {
                            Box(Modifier.fillMaxSize()) {
                            AnimatedContent(tab, transitionSpec = { tabChange(initialState, targetState, shift) }, label = "tab") { t ->
                                saved.SaveableStateProvider(t.name) {
                                when (t) {
                                    Tab.Hoje -> {
                                        val today by model.today.collectAsStateWithLifecycle()
                                        HojeScreen(
                                            today, model::refresh, { page -> openAjustes("hoje", page) },
                                            bringQueue = queuePending,
                                            onQueueShown = { queuePending = false },
                                            review = model::review,
                                            launcher = model.launcher,
                                            onScreen = toScreen,
                                            onMonth = toMonth,
                                            onUse = model::used,
                                            onDayChecked = model::checkDay,
                                            // A tap asks Mia (her routine opens as it is); without her, Faturas.
                                            onNote = { n ->
                                                model.used("nota")
                                                model.seeNote(n.id)
                                                val entry = miaEntry.takeIf { mia?.ligada == true && mia?.versao == 2 }
                                                if (n.abre == "mia" && entry != null) entry.ask(n.pergunta) else go(Tab.Faturas)
                                            },
                                            onNoteGone = model::seeNote,
                                            onMoment = model::openStory,
                                            onMomentGone = model::momentSeen,
                                            launches = launches,
                                        )
                                    }
                                    Tab.Faturas -> {
                                        val invoices by model.invoices.collectAsStateWithLifecycle()
                                        val actions = remember(model) {
                                            FaturasActions(
                                                subscription = { key, mark, hidden, after -> model.markSubscription(key, mark, hidden, after = after) },
                                                review = { key, mark, after -> model.markSubscription(key, mark, reread = false, after = after) },
                                                reviewed = model::reviewed,
                                                owner = model::markOwner,
                                                person = model::markPerson,
                                                points = model::savePoints,
                                                vouchers = model::saveVouchers,
                                            )
                                        }
                                        FaturasScreen(invoices, { model.refresh(Tab.Faturas) }, onAjustes = { page -> openAjustes("faturas", page) }, onHoje = {
                                            // Where the change is: Para lançar comes into view, as the site's /#h-queue.
                                            queuePending = true
                                            fromFaturas = true
                                            go(Tab.Hoje)
                                        }, actions = actions, statement = model.statement, onStatement = model::readStatement, onReview = { reviewing = it }, home = faturasHome, ask = billAsk, onAsked = { billAsk = null })
                                    }
                                    Tab.Mes -> {
                                        val months by model.months.collectAsStateWithLifecycle()
                                        val history by model.history.collectAsStateWithLifecycle()
                                        MesScreen(
                                            months, history, monthAsk, { monthAsk = null },
                                            onSimular = {
                                                model.used("simular")
                                                simOpen = true
                                            },
                                            onStory = model::openStory,
                                        ) { model.refresh(Tab.Mes) }
                                    }
                                    Tab.Ajustes -> {
                                        val ajustes by model.ajustes.collectAsStateWithLifecycle()
                                        val devices by model.devices.collectAsStateWithLifecycle()
                                        val banks by model.banks.collectAsStateWithLifecycle()
                                        val closed by model.closed.collectAsStateWithLifecycle()
                                        val usage by model.usage.collectAsStateWithLifecycle()
                                        AjustesScreen(
                                            ajustes, { model.refresh(Tab.Ajustes) },
                                            AjustesActions(model::patchSettings, model::savePerson, model::removePerson, model::saveOwner, photos, model::logout),
                                            ajustesPlaces,
                                            reminders = remindersSwitch(),
                                            devices = DevicesList(devices, "devices" in closed, model::readDevices, model::endSession, model::endOtherSessions),
                                            lock = lockSwitch(),
                                            banks = BanksList(banks, "banks" in closed, model::readBanks, model::saveBanks, model::saveBankCards, model::saveAccountUse),
                                            launcher = model.launcher,
                                            launches = launches,
                                            scope = model.viewModelScope,
                                            usage = UsageList(usage, "usage" in closed),
                                            purchases = purchasesSwitch(),
                                            onBack = { leaveAjustes() },
                                            onMia = { p: MiaPlace -> miaPlace = p }.takeIf { mia?.ligada == true && mia?.versao == 2 },
                                        )
                                    }
                                }
                                }
                            }
                            // Ajustes is a page reached from Hoje's top and a review has its answers at the bottom: no
                            // tabs under them on a phone, the rail stays on a wide window.
                            if (rail || (tab != Tab.Ajustes && !(tab == Tab.Faturas && reviewing))) Dock(tab, { t ->
                                if (t == Tab.Faturas && tab == t) faturasHome++
                                fromMia = false
                                fromFaturas = false
                                go(t)
                            }, Modifier.align(if (rail) Alignment.TopStart else Alignment.BottomCenter))
                            }
                            }
                            }
                            // A moment, over everything (specs/009-momentos): seen as soon as it shows.
                            val story by model.story.collectAsStateWithLifecycle()
                            story?.let { s ->
                                LaunchedEffect(s.id) { model.momentSeen(s.id) }
                                StoryDialog(s, onClose = model::closeStory)
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(QUEUE_PENDING, queuePending)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    private fun handle(intent: Intent?) {
        launchFor(intent?.action)?.let {
            request = it
            asked = true
        }
        if (intent?.hasExtra(Reminders.TAP) == true) asked = true
        // A notification's tap counts once in Uso do Neko; taken off so a rotation does not count it again.
        intent?.getStringExtra(Reminders.TAP)?.let { tap ->
            model.used(tap)
            intent.removeExtra(Reminders.TAP)
        }
    }

    override fun onResume() {
        super.onResume()
        // The app opened by its own icon, not turned nor back from a dialog of the system's.
        if (model.away && !asked) model.arrived(LocalDate.now(ZoneId.of("America/Sao_Paulo")).toString())
        model.away = false
        asked = false
    }

    override fun onUserInteraction() {
        super.onUserInteraction()
        model.touched()
    }

    override fun onStart() {
        super.onStart()
        locked = clock.locked(SystemClock.elapsedRealtime(), lockOn)
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) {
            clock.left(SystemClock.elapsedRealtime())
            model.away = true
        }
    }

    private fun unlock() {
        AppLock.prompt(this, "Desbloquear o Neko") { ok ->
            if (ok) {
                clock.unlock()
                locked = false
            }
        }
    }

    /** Ajustes' lock switch: turning it on asks first, so nobody locks themselves out. */
    private fun lockSwitch() = LockSwitch(lockOn, AppLock.unavailable(this)) { want ->
        if (!want) {
            setLock(false)
        } else {
            AppLock.prompt(this, "Bloquear o Neko") { ok ->
                if (ok) {
                    clock.unlock()
                    setLock(true)
                }
            }
        }
    }

    private fun setLock(on: Boolean) {
        lockOn = on
        AppLock.setEnabled(this, on)
        AppLock.guardWindow(this, on)
    }

    /**
     * Ajustes' Avisos de compra: Android's permission is the state, read again each time the app
     * comes back (from Android's page for it, most often).
     */
    @Composable
    private fun purchasesSwitch(): PurchasesSwitch {
        var on by remember { mutableStateOf(Purchases.granted(this)) }
        var last by remember { mutableStateOf(Purchases.last(this)?.first) }
        LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
            on = Purchases.granted(this@MainActivity)
            last = Purchases.last(this@MainActivity)?.first
        }
        return PurchasesSwitch(on, last) {
            // Some Android builds lack the page for one app: the list of all of them, then.
            runCatching { startActivity(Purchases.settings(this)) }
                .onFailure { runCatching { startActivity(Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) } }
        }
    }

    /**
     * Ajustes' notifications switch: asks Android for notifications the first time it is turned on.
     * The evening hour is the account's: kept here for the phone's own schedule, and sent to the
     * Worker so the site's push follows it.
     */
    @Composable
    private fun remindersSwitch(): RemindersSwitch {
        var on by remember { mutableStateOf(Reminders.enabled(this) && Reminders.permitted(this)) }
        var blocked by remember { mutableStateOf(false) }
        var hour by remember { mutableIntStateOf(Reminders.eveningHour(this)) }
        val pickHour = { h: Int, after: (Throwable?) -> Unit ->
            model.saveEveningHour(h) { failed ->
                // Only once it is saved: the phone and the account never keep two hours.
                if (failed == null) {
                    hour = h
                    Reminders.setEveningHour(this, h)
                }
                after(failed)
            }
        }
        val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            blocked = !granted
            on = granted
            Reminders.setEnabled(this, granted)
        }
        // Back from that page: allowed there, what was asked for here goes on.
        LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
            if (blocked && Reminders.permitted(this@MainActivity)) {
                blocked = false
                on = true
                Reminders.setEnabled(this@MainActivity, true)
            }
        }
        return RemindersSwitch(on, blocked, hour = hour, onHour = pickHour) { want ->
            // Below Android 13 there is nothing to ask: permitted() is already true.
            if (want && blocked) {
                // Refused, Android does not ask again: its page for the app is where to undo that.
                startActivity(
                    Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName),
                )
            } else if (want && !Reminders.permitted(this)) {
                ask.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                blocked = false
                on = want
                Reminders.setEnabled(this, want)
            }
        }
    }
}

private const val QUEUE_PENDING = "queuePending"
