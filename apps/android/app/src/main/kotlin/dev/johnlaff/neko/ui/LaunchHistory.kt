package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.IgnoredItem
import dev.johnlaff.neko.data.LaunchedItem
import dev.johnlaff.neko.data.StalledBank
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.plainMoney
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/*
 * What surrounds the cards of Para lançar (specs/005-lancamentos): what was already answered today,
 * as web/lancar/History.tsx, and when the banks were read, as web/lancar/Refresh.tsx.
 */

/** Desfazer and Trazer de volta: which row asked, kept by the deck, so closing the list loses nothing. */
internal class WayBack(scope: CoroutineScope) {
    val action = Action(scope)
    /** The launch's id or the item's key. */
    var on by mutableStateOf<String?>(null)
        private set

    fun run(id: String, block: suspend () -> Unit) {
        if (action.busy) return
        on = id
        action.run(block = block)
    }
}

/** Today's launches and what Ignorar set aside, with what each one needs to come back. */
internal class History(
    val launched: List<LaunchedItem>,
    val ignored: List<IgnoredItem>,
    val launcher: Launcher,
    val launches: Launches,
    val back: WayBack,
    /** Something was undone or brought back: the deck shows it, and takes the focus. */
    val onBack: () -> Unit,
)

/** The way back at a row's right edge, close to the row as the site's margins keep it. */
@Composable
private fun RowAction(text: String, about: String, enabled: Boolean, external: Boolean = false, onClick: () -> Unit) {
    val l = LocalLedger.current
    Row(Modifier.trim(top = 12.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        TextAction(text, onClick, l.text, enabled = enabled, style = LaunchType.action, modifier = Modifier.semantics { contentDescription = if (external) "$text: $about" else "$text $about" })
        if (external) Icon(ExternalIcon, contentDescription = null, tint = l.text, modifier = Modifier.size(14.dp))
    }
}

/**
 * Today's launches: each one undone after its toast is gone, while the sheet still holds what Neko
 * wrote, the last one of a day first; otherwise the sheet is where to undo.
 */
@Composable
private fun Launched(h: History, onBack: () -> Unit) = Column {
    val context = LocalContext.current
    h.launched.forEachIndexed { n, i ->
        if (n > 0) Hairline()
        val undoing = h.back.action.busy && h.back.on == i.entryId
        val later = i.undoFirst
        ListLine(
            { RowTile(i.brand, i.title, painterResource(R.drawable.ic_receipt)) },
            "${i.title} · ${money(i.amount)}", i.where, Modifier.padding(vertical = 12.dp),
            note = later?.let { Format.undoFirstText(it.title, it.amount) } ?: Learn.Launch.CHANGED.takeIf { i.changed },
        ) {
            val url = i.url
            if (!i.changed) RowAction(if (undoing) "Desfazendo…" else "Desfazer", i.title, enabled = !h.back.action.busy) {
                h.back.run(i.entryId) {
                    val undone = h.launcher.undo(i.entryId)
                    h.launches.say(Toast(if (undone) "Desfeito: ${i.title}, ${plainMoney(i.amount)}" else Learn.Launch.UNDO_THERE))
                    onBack()
                }
            } else if (later == null && url != null) RowAction("Abrir na planilha", i.title, enabled = true, external = true) { context.open(url) }
        }
    }
    if (h.launched.any { it.entryId == h.back.on }) h.back.action.error?.let { Failed(it) }
}

/** What Ignorar set aside: any of it comes back after Desfazer is gone. */
@Composable
private fun Ignored(h: History, onBack: () -> Unit) = Column {
    h.ignored.forEachIndexed { n, i ->
        if (n > 0) Hairline()
        val bringing = h.back.action.busy && h.back.on == i.key
        ListLine(
            {
                val brand = i.brand
                if (brand != null && institutionOf(brand) != null) BankTile(brand, big = false)
                else IconTile(if (i.key.startsWith("saldo")) painterResource(R.drawable.ic_repeat) else rememberVectorPainter(PixIcon), big = false)
            },
            i.title, i.where, Modifier.padding(vertical = 12.dp),
        ) {
            RowAction(if (bringing) "Trazendo…" else "Trazer de volta", i.title, enabled = !h.back.action.busy) {
                h.back.run(i.key) {
                    h.launcher.undo("$IGNORED${i.key}")
                    h.launches.bringBack(i.key)
                    h.launches.say(Toast("De volta em Para lançar: ${i.title}"))
                    onBack()
                }
            }
        }
    }
    if (h.ignored.any { it.key == h.back.on }) h.back.action.error?.let { Failed(it) }
}

/** Both lists, each under its name: open in a closed day, in a sheet while items wait. */
@Composable
internal fun HistoryLists(
    h: History,
    /** Off when what holds the only list already says its name. */
    titled: Boolean = true,
    onBack: () -> Unit = h.onBack,
) = Column(Modifier.fillMaxWidth()) {
    val name = @Composable { text: String -> Text(text, Modifier.semantics { heading() }, color = LocalLedger.current.muted, style = LaunchType.sub) }
    if (h.launched.isNotEmpty()) {
        if (titled) name("Lançados hoje")
        Launched(h, onBack)
    }
    if (h.ignored.isNotEmpty()) {
        if (h.launched.isNotEmpty()) Hairline(Modifier.padding(bottom = 14.dp))
        if (titled) name(if (h.ignored.size == 1) "Ignorado" else "Ignorados")
        Ignored(h, onBack)
    }
}

/** A quiet line under the deck that answers a tap: 13 in the muted tone, a finger tall. */
@Composable
private fun FootLink(text: String, spoken: String, busy: Boolean = false, icon: (@Composable () -> Unit)? = null, onClick: () -> Unit) = Row(
    // Whole on its line, so the foot breaks between its two sides and never inside this one.
    Modifier.width(IntrinsicSize.Max).clickable(role = Role.Button) { if (!busy) onClick() }.heightIn(min = 48.dp).semantics(mergeDescendants = true) {
        contentDescription = spoken
        if (busy) disabled()
    },
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(6.dp),
) {
    icon?.invoke()
    Text(text, color = LocalLedger.current.muted, style = LaunchType.sub.copy(fontWeight = FontWeight.Medium))
}

/** "2 lançados hoje · 1 ignorado" under the deck, while other items wait: a tap opens the lists. */
@Composable
internal fun HistoryLink(h: History) {
    val label = Format.historyCount(h.launched.size, h.ignored.size)
    var open by rememberSaveable { mutableStateOf(false) }
    if (label.isEmpty()) return
    FootLink(label, label) { open = true }
    val both = h.launched.isNotEmpty() && h.ignored.isNotEmpty()
    if (open) Sheet(
        if (both) "Lançados e ignorados" else if (h.ignored.isNotEmpty()) "Ignorados" else "Lançados hoje",
        onClose = { open = false }, named = true,
    ) {
        HistoryLists(h, titled = both) {
            // The toast that says what came back is under the sheet.
            open = false
            h.onBack()
        }
    }
}

/** Where the owner sees the banks of the account, and signs in to one that stopped. */
private const val MEU_PLUGGY = "https://passport.pluggy.ai"

/**
 * Meu Pluggy reads every bank now (about half a minute) and the screen shows the news. With no
 * session there, Entrar opens Meu Pluggy's login in the app (MeuPluggyLogin), and the session it
 * ends with goes to Neko.
 */
class RefreshBanks internal constructor(private val scope: CoroutineScope, private val launcher: Launcher) {
    var reading by mutableStateOf(false)
        private set
    /** What came of it, when it is not just newer numbers on screen. */
    var said by mutableStateOf<String?>(null)
        private set
    /** Neko has no session at Meu Pluggy: Entrar goes with what is said. */
    var signIn by mutableStateOf(false)
        private set
    /** Meu Pluggy's login page, while it is open. */
    var url by mutableStateOf<String?>(null)
        private set
    private var opening = false

    fun run() {
        if (reading) return
        reading = true
        said = null
        signIn = false
        scope.launch {
            // A bank is named only when Neko itself answered: a call that failed says nothing about them.
            val answer = try {
                launcher.refreshBanks()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                null
            }
            reading = false
            signIn = answer == Banks.SignIn
            said = when (answer) {
                Banks.Done -> null
                Banks.SignIn -> "Para ler os bancos agora, entre no Meu Pluggy."
                Banks.Failed -> Learn.Launch.BANK_SILENT
                null -> Learn.Launch.REFRESH_FAILED
            }
        }
    }

    fun open() {
        if (opening) return
        opening = true
        scope.launch {
            url = runCatching { launcher.meuPluggySignIn() }.getOrNull()
            if (url == null) said = "O Meu Pluggy não abriu. Tente mais tarde."
            opening = false
        }
    }

    suspend fun keep(cookie: String) = launcher.meuPluggySession(cookie)

    /** The login page closed: null when the owner left it before the end. */
    fun ended(kept: Boolean?) {
        url = null
        if (kept == null) return
        signIn = !kept
        said = if (kept) "Pronto, o Neko entrou no Meu Pluggy. Os bancos já estão sendo lidos."
        else "O Meu Pluggy não confirmou a entrada. Tente Entrar de novo."
    }
}

@Composable
internal fun rememberRefreshBanks(launcher: Launcher): RefreshBanks {
    val scope = rememberCoroutineScope()
    val banks = remember(launcher) { launcher.banks ?: RefreshBanks(scope, launcher) }
    banks.url?.let { MeuPluggyLogin(it, keep = banks::keep, onDone = banks::ended) }
    return banks
}

/** What the last try said, on its own line under what was tapped, clear of what is around it. */
@Composable
internal fun RefreshSaid(banks: RefreshBanks, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    // Always there, so a screen reader hears what comes.
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        val said = banks.said ?: return@Column
        Column(modifier) {
            Text(said, color = l.muted, style = LaunchType.sub)
            if (banks.signIn) TextAction("Entrar", banks::open, l.text, style = LaunchType.action)
        }
    }
}

/** "Bancos lidos às 06:00": how fresh the items are, and a tap reads the banks again. */
@Composable
internal fun BanksRead(banks: RefreshBanks, syncedAt: String?, today: String) {
    val l = LocalLedger.current
    val text = if (banks.reading) "Lendo os bancos…" else Format.banksRead(syncedAt, today)
    FootLink(text, if (banks.reading) text else "$text. Ler de novo", busy = banks.reading, icon = {
        if (banks.reading) Spinner(l.muted) else Icon(RefreshIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(14.dp))
    }, onClick = banks::run)
}

/**
 * A bank Meu Pluggy stopped reading, over Para lançar: which one and since when, what is missing
 * because of it, and the two ways out.
 */
@Composable
internal fun StalledCard(stalled: List<StalledBank>, banks: RefreshBanks) {
    val first = stalled.firstOrNull() ?: return
    val l = LocalLedger.current
    val context = LocalContext.current
    Panel {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box {
                BankTile(first.label, big = true)
                Box(
                    Modifier.align(Alignment.BottomEnd).offset(5.dp, 5.dp).size(22.dp).background(l.surface3, CircleShape).border(2.dp, l.surface, CircleShape),
                    contentAlignment = Alignment.Center,
                ) { Icon(ClockIcon, contentDescription = null, tint = l.warn, modifier = Modifier.size(12.dp)) }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(Format.stalledTitle(stalled), Modifier.semantics { heading() }, color = l.text, style = LaunchType.name)
                Text(Format.stalledText(stalled), color = l.muted, style = LaunchType.sub)
            }
        }
        // What the try said goes with the two buttons, so with nothing said it takes no room.
        Column {
            Answers {
                Answer(if (banks.reading) "Lendo…" else "Tentar agora", Modifier.weight(1f), busy = banks.reading, raised = true, icon = RefreshIcon, onClick = banks::run)
                Answer("Ver no Meu Pluggy", Modifier.weight(1f), raised = true) { context.open(MEU_PLUGGY) }
            }
            RefreshSaid(banks, Modifier.padding(top = 12.dp))
        }
    }
}
