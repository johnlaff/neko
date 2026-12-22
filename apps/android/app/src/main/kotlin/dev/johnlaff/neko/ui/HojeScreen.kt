package dev.johnlaff.neko.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import dev.johnlaff.neko.R
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.Icon
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import kotlinx.coroutines.launch
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.core.net.toUri
import dev.johnlaff.neko.data.HealthIssue
import dev.johnlaff.neko.data.MiaNote
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.UpcomingDay
import dev.johnlaff.neko.ui.Format.days
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.relativeDay
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.signed

@Composable
fun HojeScreen(
    state: TodayState,
    onRefresh: () -> Unit,
    onAjustes: () -> Unit,
    /** The widget's "N para lançar" was tapped: bring Para lançar into view, then `onQueueShown`. */
    bringQueue: Boolean = false,
    onQueueShown: () -> Unit = {},
    /** Opens another screen: "hoje", "faturas" or "mes". */
    onScreen: (String) -> Unit = {},
    /** Opens Mês on a month ("2025-10"), or on the current one for null, as the site's alerts do. */
    onMonth: (String?) -> Unit = { onScreen("mes") },
    /** Past the plan, "Ver as faturas": the bills, where the purchases that took it past are. */
    onWhereItWent: () -> Unit = { onScreen("faturas") },
    review: Review? = null,
    launcher: Launcher? = null,
    /** Opens Lançar à mão, as the "Lançar" shortcut and the prints do. */
    launchOpen: Boolean = false,
    /** Counts a tap for Ajustes › Uso do Neko: "lancar", "calculo", "ver_faturas". */
    onUse: (String) -> Unit = {},
    /** Para lançar says "Tudo lançado" and today does not count yet: count it (AppModel.checkDay). */
    onDayChecked: () -> Unit = {},
    /** Mia's line tapped: asks her about it, or opens Faturas without her (MainActivity). */
    onNote: (MiaNote) -> Unit = {},
    /** Mia's line set aside with its cross: its id, kept seen on every device (AppModel.seeNote). */
    onNoteGone: (String) -> Unit = {},
    /** The day's moment: its line opens it, or sets it aside for good (AppModel). */
    onMoment: (dev.johnlaff.neko.data.Story) -> Unit = {},
    onMomentGone: (String) -> Unit = {},
) {
    var launching by rememberSaveable { mutableStateOf(launchOpen) }
    // Each opening is a new form: the list keeps a closed item's saved fields under its key.
    var forms by rememberSaveable { mutableIntStateOf(0) }
    // What Conferência's last tap hid: kept here, so the panel stays to bring them back.
    var hidPoints by rememberSaveable { mutableStateOf<List<String>?>(null) }
    var undo by remember { mutableStateOf<String?>(null) }
    var undoText by remember { mutableStateOf("Lançado na planilha") }
    // Z presses Desfazer from anywhere on Hoje, as on the site; a field that takes the key keeps it.
    var undoAsk by remember { mutableIntStateOf(0) }
    Box(Modifier.fillMaxSize().onKeyEvent { e ->
        val z = e.type == KeyEventType.KeyDown && e.key == Key.Z && !e.isAltPressed && !e.isShiftPressed && !e.isMetaPressed
        if (z && undo != null && undo != NOTICE) { undoAsk++; true } else false
    }) {
    // A stale widget count can open Hoje with nothing waiting: the ask ends there, not on a later read.
    val nothingWaiting = !state.loading && state.view?.let { it.queue == null } == true
    LaunchedEffect(bringQueue, nothingWaiting) { if (bringQueue && nothingWaiting) onQueueShown() }
    // A quiet day is a day in order: "Tudo lançado" on screen counts it, asked once per reading
    // (as on the site); the reading after shows it counted.
    val view = state.view
    val dayDue = view != null && view.allLaunched && view.habit?.let { it.editedToday || it.checkedToday } != true
    LaunchedEffect(dayDue, view?.readAt) { if (dayDue) onDayChecked() }
    // On a window this tall Mia's line fits in the top with Lançar still in sight, as on the board.
    val tall = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.height.toDp() } >= 760.dp
    val context = LocalContext.current
    // The payday whose tip this phone set aside.
    var tipGone by remember { mutableStateOf(SaveTipGone.read(context)) }
    ScreenFrame("Hoje", state, { it.readAt }, onRefresh, onAjustes = onAjustes, loadingTop = true, day = { Format.longDay(it.today) }) { v ->
        val cs = v.canSpend
        val answer = cs?.let(::answerOf)
        // A visit that opens with items to launch keeps its first screen for them (latched).
        val busy = Hints.busyVisit(!v.queue.isNullOrEmpty() || v.saldo?.draft != null)
        // One box in the top at a time: its own (the days ahead, the cycle's end) or Mia's line, what the
        // daily watch found or her routine. On a short window with items to launch the line waits under
        // Para lançar, so Lançar stays in sight.
        // The day's moment goes before it, under the head; on a short window, first under the top.
        val moment = v.moment?.let { m -> @Composable { MomentLine(m.name, { onMoment(m) }, { onMomentGone(m.id) }, tall) } }
        val inTop = cs != null && !(moment != null && tall) && boxOf(cs, v.dailyForecast) == null && (tall || !busy)
        val note = v.nota?.let { n -> @Composable { MiaLine(n, { onNote(n) }, { onNoteGone(n.id) }, inTop) } }
        // The answer in the top, in the colour of the month's state (as on the site): the head and
        // the figure white on the glow; once it scrolls away, the same words in one line.
        hero(answer?.tone ?: HeroState.Neutral, strip = cs?.let { { AnswerStrip(it) } }) {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                if (tall) moment?.invoke()
                if (cs != null) TopAnswer(cs, v.dailyForecast, v.dailySource, v.readAt, v.stalled, onUse, onWhereItWent, note.takeIf { inTop })
                else NoCards(v.todayUrl)
            }
        }
        if (!tall && moment != null) item("moment") { moment() }
        // Keyed, so a panel that comes or goes above another never takes its place and what it holds
        // (a half-typed Lançar à mão).
        val line = note.takeIf { !inTop }?.let { n -> { item("nota") { n() } } }
        if (!busy) line?.invoke()
        // What asks for a tap comes right after the figure, as on the site: what the bank found,
        // then launching by hand, then the sheet's points (none when all is well), then on payday
        // what to save (pay yourself first). What to know follows.
        if (v.queue != null) item("queue") { ParaLancar(v, launcher, bringQueue, onQueueShown, onToast = { undoText = it }) { undo = it } }
        if (busy) line?.invoke()
        // One filled button per screen: with items waiting, it is the queue's Lançar and launching by
        // hand is the quiet way in, after the queue; so it is while the sheet's balance is off from the
        // bank's (Lançar a diferença is the next step then); with neither, this one. Writing on, it opens the
        // form here; off, today's row in the sheet. Simular lives on Mês, beside the balance it plays with.
        val writes = v.writing && launcher != null
        if (writes) item("lancar") {
            LancarButton(filled = v.queue.isNullOrEmpty() && v.saldo?.draft == null, open = launching) {
                launching = !launching
                if (launching) {
                    forms++
                    onUse("lancar")
                }
            }
        } else v.todayUrl?.let { url -> item("lancar") { SheetButton(url) { onUse("lancar") } } }
        if (writes && launching && launcher != null) item("form-$forms") {
            // Opened from the button or the shortcut, the form comes into view.
            val bring = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
            LaunchedEffect(Unit) { bring.bringIntoView() }
            Panel(Modifier.bringIntoViewRequester(bring)) {
                EntryForm(launcher, v.today, { launching = false }, { undoText = "Lançado na planilha"; undo = it }, cards = v.entryCards)
            }
        }
        if (v.issues.isNotEmpty() || hidPoints != null) item("conference") { Conference(v, review, hidPoints) { hidPoints = it } }
        v.saving?.takeIf { it.date != tipGone }?.let { s ->
            item("save") {
                SaveTip(
                    s, v.savingStep, v.today, launcher.takeIf { writes }, v.todayUrl,
                    onLaunched = { undoText = "Lançado na planilha"; undo = it },
                    onGone = {
                        SaveTipGone.keep(context, s.date)
                        tipGone = s.date
                    },
                )
            }
        }
        // A wide window's second column, as on the site: what to know. Hoje keeps three fixed parts
        // (the top, Para lançar, the next 7 days); the rest shows only on the day it matters.
        column()
        // Over the plan, the top already says the bill is high: no second notice (as on the site).
        val insights = v.insights.filter { !(answer?.over == true && it.kind == "bill-above-average") && Copy.insight(it) != null }
        if (insights.isNotEmpty()) item("insights") {
            AlertList(insights, SHOWN_ALERTS) { i ->
                // Each warning opens where to look next; a guessed closing day is fixed in Ajustes.
                when (i.kind) {
                    "closing-estimated" -> onAjustes
                    "bill-above-average" -> ({ onScreen("faturas") })
                    "goes-negative" -> ({ onMonth(i.start?.take(7)) })
                    else -> ({ onMonth(if (i.year != null && i.month != null) "${i.year}-${i.month.toString().padStart(2, '0')}" else null) })
                }
            }
        }
        // The run, once there is one: the counter stays in sight, its days a tap away.
        v.habit?.takeIf { it.streak > 0 || it.atRisk }?.let { h -> item("streak") { Streak(h) } }
        item("next") { Upcoming(v) }
        // Every three months: after what is due this week, the order of real use (as on the site).
        if (v.previsto?.review != null && v.previsto.on) item("previsto") { PrevistoReview(v.previsto, v.writing, launcher, { undoText = KEPT_TEXT; undo = NOTICE }, onAjustes) { undoText = "Diário previsto: ${money(v.previsto?.review?.real ?: 0L)} por dia"; undo = it } }
    }
    UndoBar(
        undo, launcher, { undo = null },
        // Over the tab bar on a phone; low on a wide window, where the tabs are a rail (the site's 24).
        Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = if (LocalRail.current) 24.dp else 90.dp),
        done = undoText,
        ask = undoAsk,
    )
    }
}

/** Warnings in view, the worst first; the rest wait behind one line. */
private const val SHOWN_ALERTS = 2

/** No card in the sheet: where cards come from, and the way there. */
@Composable
private fun NoCards(todayUrl: String?) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        QuietMark(64.dp)
        Text("Nenhum cartão na planilha", style = MaterialTheme.typography.headlineSmall)
        Text(Learn.CARDS_COME_FROM, color = l.muted)
        // The next step, not only where: the sheet's row of today, where the notes are (as on the site).
        todayUrl?.let { url ->
            val context = LocalContext.current
            TextAction("Abrir a planilha ›", { context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) }, color = l.text)
        }
    }
}

/** Writing off: today's row in the sheet, in the browser; the queue has no Lançar then, so it is filled. */
@Composable
private fun SheetButton(url: String, onOpen: () -> Unit) {
    val context = LocalContext.current
    LancarButton("Lançar na planilha", filled = true) {
        onOpen()
        context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
    }
}

/**
 * Launching by hand, after Para lançar, as on the site. The screen keeps one filled button: the
 * queue's Lançar while items wait, so this one is outlined then (`filled` false), and filled when
 * none does. `open` says whether the form under it is open.
 */
@Composable
private fun LancarButton(label: String = "Lançar à mão", filled: Boolean, open: Boolean? = null, onClick: () -> Unit) {
    val l = LocalLedger.current
    OutlinedButton(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)
            .then(if (open != null) Modifier.semantics { stateDescription = if (open) "Aberto" else "Fechado" } else Modifier),
        colors = if (filled) ButtonDefaults.outlinedButtonColors(containerColor = l.text, contentColor = l.bg)
        else ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = androidx.compose.foundation.BorderStroke(1.dp, if (filled) l.text else l.borderInput),
        shape = androidx.compose.foundation.shape.CircleShape,
        contentPadding = ButtonDefaults.ButtonWithIconContentPadding,
    ) {
        Icon(painterResource(R.drawable.ic_add), contentDescription = null, modifier = Modifier.size(ButtonDefaults.IconSize))
        Spacer(Modifier.width(ButtonDefaults.IconSpacing))
        // The theme's text style carries ink: on the filled button the label takes the paper colour.
        Text(label, color = if (filled) l.bg else l.text, style = MaterialTheme.typography.labelLarge, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
    }
}

/**
 * Mia's line in Hoje's top (the site's MiaLine): her mark, a small title in ink and her sentence in at
 * most three lines, on a dark glass; where the top has no room, a card of its own under it. The row
 * asks her (or opens Faturas without her); the cross in its corner sets the line aside.
 */
@Composable
internal fun MiaLine(nota: MiaNote, onOpen: () -> Unit, onGone: () -> Unit, inTop: Boolean = false) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(if (inTop) Radii.inner else Radii.panel)
    val style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 18.sp)
    Box(
        Modifier.fillMaxWidth()
            .background(if (inTop) l.surface2 else l.surface, shape)
            .then(if (inTop) Modifier else Modifier.border(1.dp, l.border, shape))
            .clip(shape),
    ) {
        Row(
            Modifier.fillMaxWidth()
                .clickable(
                    onClickLabel = if (nota.abre == "faturas") "abrir Faturas" else "perguntar à Mia",
                    role = Role.Button,
                    onClick = onOpen,
                )
                .semantics(mergeDescendants = true) {}
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier.size(40.dp).background(if (inTop) TOP_TILE else l.surface2, RoundedCornerShape(Radii.icon)),
                contentAlignment = Alignment.Center,
            ) { MiaMark(26.dp) }
            // Her title, then at most three lines of what she found; with large text, all of it. What to
            // do about it is a tap away, in Mia, and TalkBack reads the line whole.
            val large = largeText()
            // The cross's column: its 48 target never covers the words, which open the line.
            Column(Modifier.weight(1f).padding(end = 36.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                // The chevron says the line opens, as on the alert rows; the mark with amber eyes says
                // whose line it is, and TalkBack hears her name.
                Text(
                    "${nota.titulo}\u00a0›",
                    Modifier.clearAndSetSemantics { contentDescription = "Mia · ${nota.titulo}" },
                    color = l.text, style = style, fontWeight = FontWeight.SemiBold,
                )
                Text(
                    Format.maskMoney(nota.curto ?: nota.texto),
                    color = if (inTop) l.muted else l.text,
                    style = style,
                    // When the tap only opens Faturas (Mia off), nothing would show the rest: all of it.
                    maxLines = if (large || nota.abre == "faturas") Int.MAX_VALUE else 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Box(
            Modifier.align(Alignment.TopEnd)
                .size(48.dp)
                .clip(CircleShape)
                .clickable(onClickLabel = "dispensar", role = Role.Button, onClick = onGone),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.ic_close), "Dispensar", tint = l.faint, modifier = Modifier.size(18.dp))
        }
    }
}

/** A month's wins in words, on a closed Mês. */
@Composable
internal fun WinsBox(all: List<dev.johnlaff.neko.data.Win>, title: String) {
    val wins = all.mapNotNull(Copy::win)
    val share = all.mapNotNull(Copy::winShare)
    if (wins.isEmpty()) return
    val l = LocalLedger.current
    Column(
        Modifier.fillMaxWidth()
            // Neutral, never a tinted box: the words carry it (DESIGN.md, no tinted badges).
            .background(l.surface2, RoundedCornerShape(Radii.inner))
            .padding(horizontal = 14.dp, vertical = 6.dp),
    ) {
        Column(Modifier.fillMaxWidth().padding(top = 8.dp).semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            wins.forEach { Text(it, color = l.text, style = MaterialTheme.typography.titleSmall) }
        }
        // The picture carries the wins only, never an amount (share/WinCard.kt).
        Box(Modifier.align(Alignment.End).padding(bottom = 6.dp)) {
            ShareButton("$title fechou", share, "Compartilhar as conquistas de ${title.lowercase()}")
        }
    }
}

/** Opens the share sheet with an achievement's picture (share/WinCard.kt), one at a time. */
@Composable
private fun ShareButton(title: String, lines: List<String>, label: String) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    OutlinedButton(
        onClick = {
            busy = true
            scope.launch {
                try {
                    dev.johnlaff.neko.share.WinCard.share(context, title, lines)
                } finally {
                    busy = false
                }
            }
        },
        shape = androidx.compose.foundation.shape.CircleShape,
        enabled = !busy,
        modifier = Modifier.heightIn(min = 40.dp).semantics { contentDescription = label },
        colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = androidx.compose.foundation.BorderStroke(1.dp, l.muted),
        contentPadding = PaddingValues(horizontal = 14.dp),
    ) { Text("Compartilhar", style = MaterialTheme.typography.labelLarge, maxLines = 1) }
}

/** Days shown before "Ver mais": whole days only, until about this many items (as on the site). */
private const val UPCOMING_SHOWN = 4

private val KIND_NAME = mapOf("card" to "Fatura", "bill" to "Conta", "income" to "Entrada")

/** How many whole days fit in about [UPCOMING_SHOWN] items; the first one always does. */
internal fun daysShown(days: List<UpcomingDay>): Int {
    var count = 0
    var cut = 0
    while (cut < days.size && (cut == 0 || count + days[cut].items.size <= UPCOMING_SHOWN)) {
        count += days[cut].items.size
        cut++
    }
    return cut
}

@Composable
private fun Upcoming(v: TodayView) {
    val l = LocalLedger.current
    Panel {
        PanelHead("Próximos 7 dias") {
            if (v.upcomingCount > 0)
                Text(if (v.upcomingCount == 1) "1 item" else "${v.upcomingCount} itens", color = l.faint, style = MaterialTheme.typography.labelMedium)
        }
        if (v.upcoming.isEmpty()) Text("Nada lançado nos próximos 7 dias.", color = l.muted)
        val cut = daysShown(v.upcoming)
        v.upcoming.take(cut).forEach { Day(it, v.today) }
        val rest = v.upcoming.drop(cut)
        if (rest.isNotEmpty()) {
            var more by rememberSaveable { mutableStateOf(false) }
            Column {
                TextAction(
                    "Ver mais ${days(rest.size)}", { more = !more }, open = more, color = l.faint,
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Normal),
                    modifier = Modifier.trim(top = 10.dp, bottom = if (more) 0.dp else 10.dp),
                )
                Reveal(more) { rest.forEach { Day(it, v.today) } }
            }
        }
    }
}

/** A day by its name, with its total only when it adds up more than one line; then its lines. */
@Composable
private fun Day(d: UpcomingDay, today: String) {
    val l = LocalLedger.current
    Column {
        val total = if (d.items.size > 1 && d.net != 0L) " · ${if (d.net > 0) "Entram" else "Saem"} ${money(kotlin.math.abs(d.net))}" else ""
        val name = relativeDay(d.date, today) + total
        Text(
            name.uppercase(),
            // Read as words, not shouted letter by letter.
            Modifier.padding(top = 4.dp).semantics { heading(); contentDescription = name },
            color = l.muted,
            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold, letterSpacing = 0.02.em),
        )
        d.items.forEachIndexed { n, u ->
            if (n > 0) HorizontalDivider(thickness = 1.dp, color = l.border)
            UpcomingRow(u)
        }
    }
}

/** What it is over its kind, the amount beside both. */
@Composable
private fun UpcomingRow(u: dev.johnlaff.neko.data.UpcomingItem) {
    val l = LocalLedger.current
    val income = u.kind == "income"
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.padding(vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val bank = u.description.takeIf { u.kind == "card" }?.let(::institutionOf)
        Box(
            Modifier.size(36.dp).background(bank?.let { Color(it.bg) } ?: l.surface2, RoundedCornerShape(Radii.icon)),
            contentAlignment = Alignment.Center,
        ) {
            if (bank != null) Icon(painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(22.dp))
            else {
                val tint = if (income) l.pos else l.muted
                // What the line is about, when its words say so; money coming in keeps its arrow,
                // whatever it is called, and a card its mark.
                val about = if (u.kind == "bill") categoryIcon(u.description) else null
                if (about != null) Icon(about, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                else Icon(
                    painterResource(if (income) R.drawable.ic_income else if (u.kind == "card") R.drawable.ic_card else R.drawable.ic_receipt),
                    contentDescription = null, tint = tint, modifier = Modifier.size(18.dp),
                )
            }
        }
        val amount = @Composable {
            Text(
                signed(u.amount, if (income) '+' else '−'),
                color = if (income) l.pos else l.text,
                style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium,
                maxLines = 1, softWrap = false,
            )
        }
        // With large text the name keeps the line whole, the amount under it.
        val large = largeText()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                u.description.ifBlank { "Sem descrição" },
                style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold,
                maxLines = if (large) Int.MAX_VALUE else 2, overflow = TextOverflow.Ellipsis,
            )
            if (large) amount()
            KIND_NAME[u.kind]?.let { Text(it, color = l.faint, style = MaterialTheme.typography.bodySmall) }
        }
        if (!large) amount()
    }
}

/** Sets Conferência points aside (hide) or brings them back; true once the settings saved. */
typealias Review = suspend (keys: List<String>, hide: Boolean) -> Boolean

/** A point's stable name, kept in settings once checked (shared/today.ts `issueKey`). */
private fun issueKey(i: HealthIssue) = "${i.kind}|${i.date}|${i.ref.tab}!${i.ref.a1}"

/**
 * Sheet points the method says should hold but do not. Ones already checked can be set aside, so
 * an old difference nobody will fix does not keep the panel yellow; a new one shows up again.
 */
@Composable
private fun Conference(v: TodayView, review: Review?, justHid: List<String>?, setJustHid: (List<String>?) -> Unit) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // Which save is on its way (hide or undo), so the button says so; and whether the last one failed.
    var busy by remember { mutableStateOf<Boolean?>(null) }
    var failed by remember { mutableStateOf(false) }
    // Points brought back (Ajustes › Como funciona) come in a newer Hoje: the last hide is then over.
    var seen by remember { mutableStateOf(v.issues) }
    LaunchedEffect(v.issues) {
        if (v.issues != seen) {
            seen = v.issues
            if (v.issues.any { issueKey(it.issue) in justHid.orEmpty() }) setJustHid(null)
        }
    }
    // The Worker leaves checked points out; until Hoje is read again, the ones just hidden stay out here.
    val open = v.issues.filter { issueKey(it.issue) !in justHid.orEmpty() }
    Panel {
        PanelHead("Conferência") {
            val n = open.size
            Chip(
                when (n) {
                    0 -> "Tudo certo"
                    1 -> "1 ponto"
                    else -> "$n pontos"
                },
                if (n == 0) ChipTone.Ok else ChipTone.Warn,
            )
        }
        // All clear is the title and its chip alone: a sentence saying so again only adds height.
        open.forEach { t ->
            val line = Copy.issue(t.issue)
            Column(
                Modifier.fillMaxWidth()
                    .clickable(onClickLabel = "abrir na planilha", role = Role.Button) {
                        context.startActivity(Intent(Intent.ACTION_VIEW, t.url.toUri()))
                    }
                    .padding(vertical = 4.dp),
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(line.title, modifier = Modifier.weight(1f))
                    Text(shortDate(t.issue.date), color = l.muted)
                }
                Text(line.detail, color = l.faint, style = MaterialTheme.typography.labelMedium)
            }
        }
        if (review != null && open.isNotEmpty()) {
            TextAction(
                when {
                    busy == true -> "Escondendo…"
                    open.size == 1 -> "Já conferi, esconder este"
                    else -> "Já conferi, esconder os ${open.size}"
                },
                {
                    if (busy == null) {
                        val keys = open.map { issueKey(it.issue) }
                        busy = true
                        scope.launch {
                            failed = !review(keys, true)
                            if (!failed) setJustHid(keys)
                            busy = null
                        }
                    }
                },
                l.text,
            )
        }
        val hid = justHid
        if (review != null && open.isEmpty() && hid != null) {
            Row(
                Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    if (hid.size == 1) "1 ponto escondido." else "${hid.size} pontos escondidos.",
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f, fill = false),
                )
                TextAction(if (busy == false) "Desfazendo…" else "Desfazer", {
                    if (busy == null) {
                        busy = false
                        scope.launch {
                            failed = !review(hid, false)
                            if (!failed) setJustHid(null)
                            busy = null
                        }
                    }
                }, l.text)
            }
        }
        if (failed) SaveFailed()
    }
}
