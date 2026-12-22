package dev.johnlaff.neko.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.SaldoView
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.ui.Format.money
import kotlin.math.abs
import kotlinx.serialization.json.JsonObject

/* Para lançar on Hoje, one card at a time (specs/005-lancamentos, as web/lancar/Deck.tsx). */

/** One card of the deck: an item of the queue or, last, the Saldo that does not match. */
private sealed class Entry(val key: String, val title: String) {
    class Item(val item: QueueItem) : Entry(item.key, item.title)
    class Gap(val saldo: SaldoView, val draft: JsonObject) : Entry(saldo.key, saldo.title)
}

/** How many things Para lançar asks, the Saldo that does not match included: "1 de 6" there, "6 para lançar" on the widget. */
internal fun toLaunch(v: TodayView): Int = entriesOf(v).size

private fun entriesOf(v: TodayView): List<Entry> {
    val saldo = v.saldo
    val draft = saldo?.draft
    return v.queue.orEmpty().map { Entry.Item(it) } + if (saldo != null && draft != null) listOf(Entry.Gap(saldo, draft)) else emptyList()
}

/** Whether Para lançar has anything to draw: without it, Hoje keeps only Lançar à mão. */
internal fun hasDeck(v: TodayView): Boolean = v.queue != null &&
    (v.queue.isNotEmpty() || v.saldo != null || v.stalled.isNotEmpty() || v.ignored.isNotEmpty() || (v.writing && v.launched.isNotEmpty()))

/** A finger's sideways move that turns the page, as on the site. */
private val SWIPE = 64.dp

/** A row that reaches past its column's edges, so its ground has room around the words. */
private fun Modifier.bleed(by: Dp) = layout { m, c ->
    val extra = by.roundToPx() * 2
    val p = m.measure(c.copy(minWidth = c.maxWidth + extra, maxWidth = c.maxWidth + extra))
    layout(c.maxWidth, p.height) { p.place(-extra / 2, 0) }
}

/**
 * What the bank and Mia bring, then the Saldo when it does not match, then the day is closed. The
 * pill says where you are and opens the list of all of them; a swipe goes to the next one.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ParaLancar(
    v: TodayView,
    launcher: Launcher,
    launches: Launches,
    /** Hoje's last reading failed: the Saldo waits for the next one. */
    readFailed: Boolean = false,
    /** Scroll Hoje to this panel once (the widget's "N para lançar"), then say so with `onBrought`. */
    bring: Boolean = false,
    onBrought: () -> Unit = {},
    /** Ajustes › Planilha e lançamentos, where writing is switched on. */
    onAjustes: () -> Unit = {},
    /** Lançar à mão, or the day in the sheet while Neko does not write. */
    onByHand: () -> Unit,
) {
    val l = LocalLedger.current
    val requester = remember { BringIntoViewRequester() }
    val scope = rememberCoroutineScope()
    val banks = rememberRefreshBanks(launcher)
    val wayBack = remember { WayBack(scope) }
    val actions = remember { mutableMapOf<String, CardActions>() }
    val all = entriesOf(v)
    // Answered items count as done, so "5 de 6" never moves when Hoje is read again.
    val gone = launches.answered.filter { (k, on) -> v.readAt <= on || all.none { it.key == k } }.keys
    // Each item keeps the number it first showed up with, so skipping one and answering the next
    // never renumbers it; one that arrives later takes its place after the item before it.
    val seen = remember { mutableListOf<String>() }
    all.forEachIndexed { n, e ->
        if (e.key !in seen) seen.add(if (n == 0) 0 else seen.indexOf(all[n - 1].key) + 1, e.key)
    }
    // After a turn of the phone only the answered keys are left: they came before the rest.
    launches.answered.keys.filter { it !in seen }.reversed().forEach { seen.add(0, it) }
    val entries = all.filter { it.key !in gone }
    var at by rememberSaveable { mutableIntStateOf(0) }
    var back by remember { mutableStateOf(false) }
    // An item's Outro valor is open: no paging until it is sent or Cancelar.
    var typing by remember { mutableStateOf(false) }
    // Each item's picked option ("Só a fatura"), so a peek at the next item never undoes it.
    var choices by rememberSaveable { mutableStateOf(emptyMap<String, Int>()) }
    var listing by rememberSaveable { mutableStateOf(false) }
    val index = at.coerceIn(0, (entries.size - 1).coerceAtLeast(0))
    val entry = entries.getOrNull(index)
    val numbered = seen.filter { k -> k in gone || entries.any { it.key == k } }
    val total = numbered.size
    val place = entry?.let { numbered.indexOf(it.key) + 1 } ?: total
    fun go(to: Int) {
        back = to < index
        at = to
    }

    // The title takes the focus only when parked there, like the site's h2 with tabIndex -1: with
    // no answer to move to, it waits on the deck instead of dropping out of it.
    val head = remember { FocusRequester() }
    var parked by remember { mutableStateOf(false) }
    var headFocused by remember { mutableStateOf(false) }
    // A ring as the site's :focus-visible, only for a keyboard: a finger or TalkBack shows its own.
    val keyboard = LocalInputModeManager.current.inputMode == InputMode.Keyboard
    fun park() {
        parked = true
        runCatching { head.requestFocus() }
    }
    LaunchedEffect(bring) {
        if (bring) {
            requester.bringIntoView()
            // From the widget or a notice, a screen reader starts here too, not at the top of Hoje.
            park()
            onBrought()
        }
    }
    val title = Modifier
        .drawBehind {
            if (headFocused && keyboard) {
                val out = 3.dp.toPx()
                drawRoundRect(l.text, Offset(-out, -out), Size(size.width + 2 * out, size.height + 2 * out), CornerRadius(10.dp.toPx()), style = Stroke(2.dp.toPx()))
            }
        }
        .focusProperties { canFocus = parked }
        .focusRequester(head)
        .onFocusChanged {
            headFocused = it.isFocused
            if (!it.isFocused) parked = false
        }
        .focusable()
        .semantics { heading() }
    var focusNext by remember { mutableStateOf(false) }
    LaunchedEffect(entries.isEmpty(), focusNext) {
        if (focusNext && entries.isEmpty()) {
            park()
            focusNext = false
        }
    }
    // What Desfazer or Trazer de volta brought is the one in front, with its buttons working again.
    LaunchedEffect(launches.back, entries.map { it.key }) {
        val to = entries.indexOfFirst { it.key == launches.back }
        if (to < 0) return@LaunchedEffect
        at = to
        launches.shown()
    }
    val current = entry?.let { actions.getOrPut(it.key) { CardActions(scope) } }
    LaunchedEffect(current, current?.done) { if (current?.done == true) current.reset() }

    val readAt by rememberUpdatedState(v.readAt)
    val deck = Deck(
        v, launcher, launches,
        onGone = { key ->
            back = false
            launches.answer(key, readAt)
            // The next item's first answer takes the focus, so a run of items goes tap by tap.
            focusNext = true
        },
        focusFirst = focusNext,
        onFocused = { took ->
            focusNext = false
            if (!took) park()
        },
    )
    val history = History(if (v.writing) v.launched else emptyList(), v.ignored, launcher, launches, wayBack, onBack = ::park)
    val headline = LaunchType.title.copy(fontSize = MaterialTheme.typography.headlineSmall.fontSize, lineHeight = MaterialTheme.typography.headlineSmall.lineHeight, letterSpacing = MaterialTheme.typography.headlineSmall.letterSpacing)

    Column(Modifier.fillMaxWidth().bringIntoViewRequester(requester), verticalArrangement = Arrangement.spacedBy(20.dp)) {
        if (v.stalled.isNotEmpty()) StalledCard(v.stalled, banks)
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (entry != null) Row(
                Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Para lançar", title.weight(1f, fill = false), color = l.text, style = headline)
                Count(place, total, enabled = !typing) { listing = true }
            }
            AnimatedContent(
                entry,
                Modifier.fillMaxWidth().pointerInput(index, entries.size, typing) {
                    var dx = 0f
                    detectHorizontalDragGestures(
                        onDragStart = { dx = 0f },
                        onDragEnd = {
                            if (typing) return@detectHorizontalDragGestures
                            val far = SWIPE.toPx()
                            if (dx < -far && index < entries.size - 1) go(index + 1)
                            else if (dx > far && index > 0) go(index - 1)
                        },
                    ) { _, amount -> dx += amount }
                },
                contentKey = { it?.key },
                transitionSpec = {
                    val from = if (back) -1 else 1
                    (slideInHorizontally(tween(Motion.ENTER_MS, easing = Motion.Enter)) { from * it / 12 } + fadeIn(tween(Motion.ENTER_MS)))
                        .togetherWith(slideOutHorizontally(tween(Motion.EXIT_MS, easing = Motion.Exit)) { -from * it / 12 } + fadeOut(tween(Motion.EXIT_MS, easing = Motion.Exit)))
                        .using(SizeTransform(clip = false))
                },
                label = "deck",
            ) { shown ->
                // Only the card coming in takes the focus: the one leaving still has its Lançar.
                val front = shown?.key == entry?.key
                val mine = if (front) deck else Deck(v, launcher, launches, deck.onGone, focusFirst = false, onFocused = {})
                when (shown) {
                    is Entry.Item -> ItemCard(
                        shown.item, mine, actions.getOrPut(shown.key) { CardActions(scope) },
                        choices[shown.key] ?: 0, { choices = choices + (shown.key to it) },
                        onTyping = { if (front) typing = it },
                    )
                    is Entry.Gap -> SaldoCard(shown.saldo, shown.draft, mine, actions.getOrPut(shown.key) { CardActions(scope) })
                    null -> Closed(v, rereading = all.isNotEmpty(), readFailed, title, headline) { HistoryLists(history) }
                }
            }
            if (!v.writing && entry != null) FlowRow(
                Modifier.padding(horizontal = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                Text(Learn.Launch.OFF, color = l.faint, style = LaunchType.sub)
                TextAction(Learn.Launch.OFF_LINK, onAjustes, color = l.text)
            }
            // Where the deck is, said after each page, pick or answer, as the site's hidden live line.
            Box(Modifier.size(1.dp).semantics {
                liveRegion = LiveRegionMode.Polite
                contentDescription = if (entry != null) "$place de $total, ${entry.title}" else if (v.allLaunched) "Dia fechado" else ""
            })
            FlowRow(
                Modifier.fillMaxWidth().trim(top = 16.dp).padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                if (v.writing || v.todayUrl != null) ByHand(if (v.writing) "Lançar à mão" else "Lançar na planilha", onByHand)
                // Alone on its row, what is at the right stays at the right.
                Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                    if (entry != null && (history.launched.isNotEmpty() || history.ignored.isNotEmpty())) HistoryLink(history)
                    // A bank that stopped has its own Tentar agora on the card above.
                    else if (v.stalled.isEmpty()) BanksRead(banks, v.bankSyncedAt, v.today)
                }
            }
            if (v.stalled.isEmpty()) RefreshSaid(banks, Modifier.padding(start = 4.dp, end = 4.dp, bottom = 8.dp))
        }
    }
    if (listing) Sheet("Para lançar", { listing = false }, named = true, aside = if (entries.size == 1) "1 item" else "${entries.size} itens") {
        Column {
            entries.forEachIndexed { k, e ->
                PickRow(e, now = k == index) {
                    go(k)
                    listing = false
                }
            }
            if (v.stalled.isEmpty()) {
                Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.CenterEnd) { BanksRead(banks, v.bankSyncedAt, v.today) }
                RefreshSaid(banks, Modifier.padding(vertical = 8.dp))
            }
        }
    }
}

/** "5 de 6": where you are, and the list of all of them behind it. 32 drawn, 48 to tap. */
@Composable
private fun Count(place: Int, total: Int, enabled: Boolean, onClick: () -> Unit) {
    val l = LocalLedger.current
    Row(
        Modifier.trim(top = 8.dp, bottom = 8.dp).minimumInteractiveComponentSize()
            .graphicsLayer { alpha = if (enabled) 1f else 0.5f }
            .clip(CircleShape).background(l.surface2)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = Format.jumpLabel(place, total) }
            .heightIn(min = 32.dp).padding(start = 12.dp, end = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text("$place de $total", color = l.muted, style = LaunchType.sub.copy(fontWeight = LaunchType.name.fontWeight))
        Disclosure(false, l.muted, Modifier.size(14.dp))
    }
}

/** Launching by hand, quiet at the foot of the deck. */
@Composable
private fun ByHand(text: String, onClick: () -> Unit) = Row(
    Modifier.clickable(role = Role.Button, onClick = onClick).heightIn(min = 48.dp).padding(end = 16.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
) {
    val l = LocalLedger.current
    Icon(PlusIcon, contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp))
    Text(text, color = l.text, style = LaunchType.answer)
}

/** A row of the list of items: the mark, the name over what it is, and the value. */
@Composable
private fun PickRow(entry: Entry, now: Boolean, onClick: () -> Unit) {
    val l = LocalLedger.current
    val row = Modifier.bleed(10.dp).clip(RoundedCornerShape(Radii.inner))
        .background(if (now) l.surface2 else l.surface)
        .clickable(role = Role.Button, onClick = onClick)
        .semantics { selected = now }
        .heightIn(min = 56.dp).padding(10.dp)
    when (entry) {
        is Entry.Item -> {
            val item = entry.item
            val forecast = item.options.firstOrNull()?.lines?.firstOrNull().takeIf { item.kind == "previsto" }
            val into = item.kind == "entrada" || item.kind == "resgate"
            ListLine(
                { ItemMark(item, big = false) }, item.title,
                if (forecast != null) "${item.hint} ${money(forecast.before ?: 0)} → ${money(forecast.after)}" else item.hint, row,
                end = item.amount?.let { { Text(if (into) Format.signed(it, '+') else money(it), color = if (into) l.pos else l.text, style = LaunchType.name, maxLines = 1) } },
            )
        }
        is Entry.Gap -> ListLine(
            { SaldoMark(entry.saldo, big = false) }, entry.title,
            "${money(abs(entry.saldo.diff))} a ${if (entry.saldo.diff > 0) "mais" else "menos"} no banco", row,
        )
    }
}

/** Nothing waits: the day is closed, or why Neko cannot say it is. What was answered stays open. */
@Composable
private fun Closed(v: TodayView, rereading: Boolean, readFailed: Boolean, title: Modifier, headline: TextStyle, history: @Composable () -> Unit) {
    val l = LocalLedger.current
    val closed = v.allLaunched && !rereading
    val saldo = v.saldo
    Panel {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            // The tick in jade, the one thing here that means good.
            Tile(56.dp, if (closed) l.accent else l.surface2, CircleShape) {
                Icon(BoldCheckIcon, contentDescription = null, tint = if (closed) l.bg else l.muted, modifier = Modifier.size(28.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(if (closed) "Dia fechado" else "Nada para lançar", title, color = l.text, style = headline)
                Text(
                    when {
                        closed && saldo != null -> Learn.closedText(saldo.diff, saldo.waiting)
                        rereading -> if (readFailed) Learn.Launch.CHECKED_LATER else Learn.Launch.CHECKING
                        else -> Learn.Launch.NO_BALANCE
                    },
                    color = l.muted, style = LaunchType.note,
                )
            }
        }
        history()
    }
}
