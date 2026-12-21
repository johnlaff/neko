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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.clearAndSetSemantics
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
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalDensity
import androidx.core.net.toUri
import dev.johnlaff.neko.data.CanSpend
import dev.johnlaff.neko.data.HealthIssue
import dev.johnlaff.neko.data.Insight
import dev.johnlaff.neko.data.MiaNote
import dev.johnlaff.neko.data.Saving
import dev.johnlaff.neko.data.SavingStep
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
    ScreenFrame("Hoje", state, { it.readAt }, onRefresh, onAjustes = onAjustes, loadingTop = true) { v ->
        // The answer in the top, in the colour of the month's state (as on the site): the head and
        // the figure white on the glow.
        hero(todayState(v.canSpend)) { Hero(v, onUse, onWhereItWent) }
        // What the daily watch found, or Mia's routine: one line, right under the top (as on the site).
        // On a visit that opens with something to launch, it waits under Para lançar, so Lançar fits
        // the first screen. Keyed, so a panel that comes or goes above another never takes its place
        // and what it holds (a half-typed Lançar à mão).
        val busy = Hints.busyVisit(!v.queue.isNullOrEmpty() || v.saldo?.draft != null)
        val nota = v.nota?.let { n -> { item("nota") { MiaLine(n, { onNote(n) }, { onNoteGone(n.id) }) } } }
        if (!busy) nota?.invoke()
        // What asks for a tap comes right after the figure, as on the site: what the bank found,
        // then launching by hand, then the sheet's points (none when all is well), then on payday
        // what to save (pay yourself first). What to know follows.
        if (v.queue != null) item("queue") { ParaLancar(v, launcher, bringQueue, onQueueShown, onToast = { undoText = it }) { undo = it } }
        if (busy) nota?.invoke()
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
        v.saving?.let { s -> item("save") { SaveCard(s, v.savingStep) { onMonth(s.date.take(7)) } } }
        // A wide window's second column, as on the site: what to know. Hoje keeps three fixed parts
        // (the top, Para lançar, the next 7 days); the rest shows only on the day it matters.
        column()
        v.habit?.takeIf { it.milestone != null || it.record != null || it.atRisk || it.mended }?.let { h -> item("streak") { Streak(h) } }
        // Over the plan, the red figure already says the bill is high: no second card (as on the site).
        val over = v.canSpend?.pace == "over"
        val insights = v.insights.filter { !(over && it.kind == "bill-above-average") }
        if (insights.isNotEmpty()) item("insights") { Insights(insights, onAjustes, { onScreen("faturas") }, onMonth) }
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

/**
 * The colour of Hoje's top, the month's state in one glance (as the site's): coral past the plan,
 * amber above the pace (or from 75% of the month's ceiling, which has no pace), green on it, and
 * a quiet brown with no card in the sheet.
 */
internal fun todayState(cs: CanSpend?): HeroState = when {
    cs == null -> HeroState.Neutral
    cs.pace == "over" -> HeroState.Negative
    cs.mode == "cards" -> if (cs.used >= 75) HeroState.Attention else HeroState.Good
    cs.mode == "month" && cs.daysBehind > 0 -> HeroState.Attention
    cs.paceGap < 0 -> HeroState.Attention
    else -> HeroState.Good
}

/** What the top's colour says, in words (as the site's), said aloud when a launch or an undo changes it. */
internal fun stateWords(cs: CanSpend): String = when {
    cs.pace == "over" -> "${if (cs.mode == "cards") "Passou do teto" else if (cs.mode == "month") "Passou do previsto" else "Passou do plano"} em ${money(cs.overBy)}"
    cs.mode == "cards" -> if (cs.used < 75) "Abaixo de 75% do teto" else if (cs.used == 100) "No teto" else "75% ou mais do teto"
    todayState(cs) == HeroState.Attention -> if (cs.mode == "month" && cs.daysBehind > 0) "Acima do previsto até ontem" else "Acima do ritmo"
    else -> "No ritmo"
}

@Composable
private fun Hero(v: TodayView, onUse: (String) -> Unit, onWhereItWent: () -> Unit) {
    val l = LocalLedger.current
    val cs = v.canSpend
    if (cs == null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            QuietMark(64.dp)
            Text("Nenhum cartão na planilha", style = MaterialTheme.typography.headlineSmall)
            Text(Learn.CARDS_COME_FROM, color = l.muted)
            // The next step, not only where: the sheet's row of today, where the notes are (as on the site).
            v.todayUrl?.let { url ->
                val context = LocalContext.current
                TextAction("Abrir a planilha ›", { context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri())) }, color = l.text)
            }
        }
        return
    }
    val over = cs.pace == "over"
    // With the Diário previsto on, the dial is the month's: cards and Pix against the Diário.
    val month = cs.mode == "month"
    // With the month's ceiling, the dial is next month's bills on all his cards and this month's Pix.
    val cards = cs.mode == "cards"
    // Behind the Diário, the line under the figure says by how much: the chip would repeat it.
    val behind = month && !over && cs.daysBehind > 0
    var formula by remember { mutableStateOf(false) }
    // A change of colour under the reader's eyes is said aloud; the first colour, as the reading
    // lands, is not: the head already says the sheet was read (as the site's).
    val tone = todayState(cs)
    // Once the words change (another amount, values hidden) the news is old and goes, so nobody finds
    // there an amount the screen no longer shows.
    val words = stateWords(cs)
    var was by remember { mutableStateOf(tone) }
    var said by remember { mutableStateOf("") }
    LaunchedEffect(tone, words) {
        said = if (tone != was) words else ""
        was = tone
    }
    val monthTitle = Format.monthName(v.today.substring(5, 7).toInt())
    val answer = @Composable {
        PanelHead(if (month) "Diário de $monthTitle" else if (cards) "Teto de $monthTitle" else cs.card) {
            // The ruler shows how full it is; the chip says whether the pace holds. With the month's
            // ceiling there is no even pace: the chip warns from 75% of it (as on the site).
            if (!over && !cards && !behind)
                if (cs.pace == "on-pace") Chip("No ritmo", ChipTone.Ok) else Chip("Acima do ritmo", ChipTone.Warn)
            if (!over && cards && cs.used >= 75) Chip(if (cs.used == 100) "No teto" else "75% ou mais", ChipTone.Warn)
        }
        // The answer first, read in a glance and as one sentence: "Ainda cabem, R$ 1.480,00, de
        // R$ 3.500,00 de teto · faltam 12 dias". The ruler under it, its legend always there. What
        // still fits is never split by the days left: the diário is an average, and a day above it
        // does not lower the next ones.
        Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                if (!over) "Ainda cabem" else if (cards) "Passou do teto" else if (month) "Passou do previsto" else "Passou do plano",
                color = l.muted,
                style = MaterialTheme.typography.labelMedium,
            )
            BigMoney(if (over) cs.overBy else cs.left, if (over) l.neg else l.text)
            Text(
                when {
                    over -> if (cards) "em cartões e Pix" else if (month) "neste mês" else "neste ciclo"
                    cards -> "de ${money(cs.budget)} de teto"
                    month -> "de ${money(cs.budget)} no mês"
                    else -> "de ${money(cs.budget)} no ciclo"
                } + when {
                    cs.daysLeft <= 1 -> " · último dia"
                    // A card's cycle closes on its own day: the date says which bill a purchase lands on.
                    // A guessed closing day is marked, as everywhere else ("≈ 5 nov").
                    !month && !cards -> " · fecha ${if (cs.closingEstimated) "≈ " else ""}${shortDate(cs.closing)}"
                    else -> " · faltam ${days(cs.daysLeft)}"
                },
                color = l.muted,
                style = MaterialTheme.typography.labelMedium,
            )
        }
        // The figure counts what the banks show: with one not read for days, it says so here, in the
        // same glance, not only under Para lançar (as on the site).
        // Not prose like the pace sentence: the head's offline pattern, a solid dot and semibold words.
        if (v.stalled.isNotEmpty())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val dot = with(LocalDensity.current) { MaterialTheme.typography.bodyMedium.lineHeight.toDp() }
                Box(Modifier.height(dot), contentAlignment = Alignment.Center) { Box(Modifier.size(8.dp).background(l.warn, CircleShape)) }
                Text(Format.stalledText(v.stalled), color = l.warn, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            }
        // How far ahead of the Diário the month went, in days without spending: the verdict sits with
        // the figure, before the ruler that shows it, read in the same glance.
        if (behind)
            Text(
                "${money(-cs.paceGap)} acima do previsto até ontem. Uns ${days(cs.daysBehind)} sem gastar e você volta a ele.",
                color = l.warn,
                // Balanced lines, so no word is left alone on the last (the site's text-wrap: pretty).
                style = MaterialTheme.typography.bodyMedium.copy(
                    lineBreak = androidx.compose.ui.text.style.LineBreak(
                        androidx.compose.ui.text.style.LineBreak.Strategy.Balanced,
                        androidx.compose.ui.text.style.LineBreak.Strictness.Normal,
                        androidx.compose.ui.text.style.LineBreak.WordBreak.Default,
                    ),
                ),
            )
    }
    val ruler = @Composable {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Ruler(cs.accumulated, cs.budget, if (cards) null else cs.paceExpected)
            val ahead = !over && !cards && cs.paceGap < 0
            RulerLegend(
                "Gasto ${money(cs.accumulated)}",
                // A swatch names only the stretch it paints: with amber or coral on the ruler, the
                // ink is not all of Gasto, so Gasto is said in words alone (as on the site).
                swatch = !over && !ahead,
                tick = if (over || cards) "${if (cards) "Teto" else if (month) "Previsto do mês" else "Plano do ciclo"} ${money(cs.budget)}"
                else "${if (month) "Previsto até ontem" else "Ritmo de hoje"} ${money(cs.paceExpected)}",
                // The amber or coral stretch has its own words: never only a colour.
                past = when {
                    ahead -> "Acima ${money(-cs.paceGap)}" to l.pastOr(l.warn)
                    over -> "Passou ${money(cs.overBy)}" to l.pastOr(l.neg)
                    else -> null
                },
            )
        }
        // What the month's ceiling adds up, so the figure is never a mystery (the top's gap above it, as on the site).
        if (cards)
            Text("Cartões ${money(cs.bills)} · Pix ${money(cs.pix)}", color = l.muted, style = MaterialTheme.typography.bodySmall)
        // The coral has its own tip: one seen on a calm day never hides it. With items to launch,
        // the tips wait for a calmer visit, so Lançar fits the first screen (as on the site).
        val busy = Hints.busyVisit(!v.queue.isNullOrEmpty() || v.saldo?.draft != null)
        if (busy) Unit
        else if (over) Hint("hojePassou", Learn.HOJE_PASSOU)
        else Hint("hoje", if (month) Learn.HOJE_MES else if (cards) Learn.HOJE_CARTOES else Learn.HOJE)
        // Past it, one next step and no daily goal: a screen that scolds is the one people stop
        // opening (the ostrich effect). Where the month went is on Mês.
        if (over) TextAction("Ver as faturas ›", { onUse("ver_faturas"); onWhereItWent() }, color = l.text)
    }
    // In the top: no panel of its own, the glow is its ground. On a desk-wide top the answer is on
    // the left and the ruler with its words on the right, level in the middle; "Como é calculado"
    // runs under both, so opening it grows the top downward (as on the site).
    // What the colour says sits on its own small node, there from the first frame (a live region
    // speaks when its words change) and beside the column, so the top keeps its gaps.
    val keep = TopRoom.keeper()
    val density = LocalDensity.current
    Box(Modifier.onSizeChanged { if (!formula) keep(with(density) { it.height.toDp() }) }) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (LocalWideTop.current)
            Row(horizontalArrangement = Arrangement.spacedBy(56.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { answer() }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) { ruler() }
            }
        else {
            answer()
            ruler()
        }
        // The toggle and what it opens sit together: closed, the top spends no gap on it. Quiet,
        // as the site's: the small size in the top's softer white, not a heading.
        Column {
            TextAction("Como é calculado", {
                formula = !formula
                if (formula) onUse("calculo")
            }, open = formula, color = l.faint, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Normal))
            Reveal(formula) { Formula(cs, v) }
        }
    }
    Box(Modifier.size(1.dp).semantics { liveRegion = LiveRegionMode.Polite; if (said.isNotEmpty() && said == words) contentDescription = said })
    }
}

/**
 * The ruler's legend, as the site's: what was spent (with an ink square when the ink is all of
 * it), the tick's value (the pace, or the ceiling where there is no pace or once over) with a small
 * tick, and what is past the tick (amber Acima, coral Passou) with its own square; apart when they
 * fit, one under the other when they don't.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun RulerLegend(spent: String, swatch: Boolean, tick: String, past: Pair<String, Color>?) {
    val l = LocalLedger.current
    val style = MaterialTheme.typography.bodySmall
    // In sp, so the marks grow with the text, as the site's em.
    val square = with(LocalDensity.current) { 10.sp.toDp() }
    val tall = with(LocalDensity.current) { 14.sp.toDp() }
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
    androidx.compose.foundation.layout.FlowRow(
        Modifier.fillMaxWidth(),
        // On a wide ruler (448 and up, the site's 28rem) each label follows the last, not spread
        // under marks it does not name.
        horizontalArrangement = if (maxWidth >= 448.dp) Arrangement.spacedBy(28.dp) else Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(Modifier.padding(end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            if (swatch) {
                Box(Modifier.size(square).background(l.text, RoundedCornerShape(2.dp)))
                Spacer(Modifier.width(6.dp))
            }
            Text(spent, color = l.muted, style = style)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.width(2.dp).height(tall).background(l.text, RoundedCornerShape(1.dp)))
            Spacer(Modifier.width(6.dp))
            Text(tick, color = l.muted, style = style)
        }
        // Last, as on the ruler: ink, the tick, then the amber or coral past it.
        if (past != null)
            Row(Modifier.padding(end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(square).background(past.second, RoundedCornerShape(2.dp)))
                Spacer(Modifier.width(6.dp))
                Text(past.first, color = l.muted, style = style)
            }
    }
    }
}

@Composable
private fun Formula(cs: CanSpend, v: TodayView) {
    val l = LocalLedger.current
    if (cs.mode == "cards") {
        val bills = Format.monthName(cs.due.substring(5, 7).toInt())
        val month = Format.monthName(v.today.substring(5, 7).toInt())
        Text(
            "${money(cs.budget)} de teto no mês menos ${money(cs.bills)} que o banco já mostra nas faturas de $bills dos seus cartões " +
                "(compras, parcelas e assinaturas) e ${money(cs.pix)} de Pix e débito de $month que a planilha não planejou. " +
                "O cartão e as compras de outra pessoa, as contas da planilha e o que vai para a reserva ficam de fora.",
            color = l.muted,
        )
        Text(Learn.TOP_COLOUR_CEILING, color = l.muted)
        return
    }
    if (cs.mode == "month") {
        Text(
            "${money(cs.budget)} de Diário previsto no mês (${money(v.dailyForecast)} por dia) menos ${money(cs.accumulated)} " +
                "gastos até ontem nos seus cartões e no Pix, como o banco mostra.",
            color = l.muted,
        )
        Text(
            if (cs.pace == "over") "O traço na régua é o previsto do mês, e a parte depois dele é o quanto passou."
            else "O traço na régua é o previsto até ontem: o mês está ${money(kotlin.math.abs(cs.paceGap))} " +
                "${if (cs.paceGap >= 0) "abaixo" else "acima"} dele.",
            color = l.muted,
        )
        Text(Learn.TOP_COLOUR_PACE, color = l.muted)
        return
    }
    val budget = if (cs.budgetSource == "diario")
        "de diário no ciclo (${money(v.dailyForecast)} por dia, ${Copy.dailySource(v.dailySource)})"
    else "de teto para o ciclo"
    Text(
        "${money(cs.budget)} $budget menos ${money(cs.accumulated)} na fatura.",
        color = l.muted,
    )
    Text(
        if (cs.pace == "over") "O traço na régua é o plano do ciclo, e a parte depois dele é o quanto passou."
        else "O traço na régua é o ritmo de hoje: a fatura está ${money(kotlin.math.abs(cs.paceGap))} " +
            "${if (cs.paceGap >= 0) "abaixo" else "acima"} dele.",
        color = l.muted,
    )
    Text(Learn.TOP_COLOUR_PACE, color = l.muted)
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

@Composable
internal fun Alert(
    title: String,
    detail: String,
    color: androidx.compose.ui.graphics.Color,
    onClick: (() -> Unit)? = null,
) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.inner)
    Row(
        Modifier.fillMaxWidth()
            .semantics(mergeDescendants = true) {}
            // Calm rows: only the dot carries the status color.
            .background(l.surface, shape)
            .border(1.dp, l.border, shape)
            .clip(shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(8.dp).background(color, CircleShape))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(detail, color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
        if (onClick != null)
            Icon(painterResource(R.drawable.ic_chevron_right), null, tint = l.faint, modifier = Modifier.size(16.dp))
    }
}

/**
 * Mia's line on top of Hoje (the site's MiaLine): her mark, a small title in her amber and her
 * sentence in at most three lines. The row asks her (or opens Faturas without her); the cross beside
 * it sets the line aside.
 * A row like the Avisos, never a second hero.
 */
@Composable
internal fun MiaLine(nota: MiaNote, onOpen: () -> Unit, onGone: () -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.inner)
    Row(
        Modifier.fillMaxWidth()
            .background(l.surface, shape)
            .border(1.dp, l.border, shape)
            .clip(shape),
        verticalAlignment = Alignment.Top,
    ) {
        Row(
            Modifier.weight(1f)
                .heightIn(min = 48.dp)
                .clickable(
                    onClickLabel = if (nota.abre == "faturas") "abrir Faturas" else "perguntar à Mia",
                    role = Role.Button,
                    onClick = onOpen,
                )
                .semantics(mergeDescendants = true) {}
                .padding(start = 14.dp, top = 12.dp, bottom = 12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            MiaMark(28.dp, Modifier.padding(top = 3.dp))
            Spacer(Modifier.width(12.dp))
            // Her title, then at most three lines of what she found: the store and the amount come
            // first, and the step to take still fits. As on the site; with large text, all of it. The
            // whole note is a tap away, in Mia, and TalkBack reads it whole.
            val large = LocalDensity.current.fontScale >= 1.3f
            Column(Modifier.weight(1f)) {
                // Her name before the title: the mark alone differs from Neko's only by its eyes. The
                // chevron says the line opens, as on the alert rows (TalkBack reads the note, not it).
                Text("Mia · ${nota.titulo}\u00a0›", Modifier.clearAndSetSemantics { contentDescription = "Mia · ${nota.titulo}" }, color = l.text, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                Text(
                    Format.maskMoney(nota.texto),
                    style = MaterialTheme.typography.bodyLarge,
                    // When the tap only opens Faturas (Mia off), nothing would show the rest: all of it.
                    maxLines = if (large || nota.abre == "faturas") Int.MAX_VALUE else 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Box(
            Modifier.padding(top = 4.dp, end = 4.dp)
                .size(48.dp)
                .clip(CircleShape)
                .clickable(onClickLabel = "dispensar", role = Role.Button, onClick = onGone),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.ic_close), "Dispensar", tint = l.faint, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun Insights(
    insights: List<Insight>,
    onAjustes: () -> Unit,
    onFaturas: () -> Unit,
    onMonth: (String?) -> Unit,
) {
    val l = LocalLedger.current
    // One warning in view, the rest behind one quiet line, most important first (as on the site).
    val known = insights.mapNotNull { i -> Copy.insight(i)?.let { i to it } }
    var more by rememberSaveable { mutableStateOf(false) }
    val rest = known.size - ShownAlerts
    val row = @Composable { (i, line): Pair<Insight, Copy.Line> ->
        // Each warning opens where to look next, as on the site; a guessed closing day is fixed in Ajustes.
        val open: () -> Unit = when (i.kind) {
            "closing-estimated" -> onAjustes
            "bill-above-average" -> onFaturas
            "goes-negative" -> { { onMonth(i.start?.take(7)) } }
            else -> { { onMonth(null) } }
        }
        // A setup question, not a warning: color stays for real deviations, as on the site.
        val tone = when {
            line.tone == Copy.Tone.Bad -> l.neg
            i.kind == "closing-estimated" -> l.muted
            else -> l.warn
        }
        Alert(line.title, line.detail, tone, open)
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        known.take(ShownAlerts).forEach { row(it) }
        // The toggle, then what it opens under it, as on the site.
        if (rest > 0) {
            TextAction(
                if (rest == 1) "Mais 1 aviso" else "Mais $rest avisos",
                { more = !more },
                open = more,
            )
            Reveal(more) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { known.drop(ShownAlerts).forEach { row(it) } }
            }
        }
    }
}

private const val ShownAlerts = 1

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

@Composable
private fun SaveCard(s: Saving, step: SavingStep?, onMonth: () -> Unit) {
    val l = LocalLedger.current
    // A panel of its own on the payday, as on the site: nothing is wrong on a day to save.
    Panel {
        PanelHead("Dia de guardar")
        Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Na conta, dá para guardar ${money(s.amount)} hoje", style = MaterialTheme.typography.titleMedium)
            step?.let { Text(Learn.saveStepText(it), color = l.text, style = MaterialTheme.typography.bodyMedium) }
            Text("Depois de guardar, menor saldo até ${shortDate(s.until)}: ${money(s.leftAtLowest)}", color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
        TextAction("Ver no mês ›", onMonth, color = l.text)
    }
}

@Composable
private fun Upcoming(v: TodayView) {
    val l = LocalLedger.current
    Panel {
        PanelHead("Próximos 7 dias") {
            if (v.upcomingCount > 0) Text("${v.upcomingCount} itens", color = l.faint, style = MaterialTheme.typography.labelMedium)
        }
        if (v.upcoming.isEmpty()) Text("Nada lançado nos próximos 7 dias.", color = l.muted)
        v.upcoming.forEach { Day(it, v.today) }
    }
}

@Composable
private fun Day(d: UpcomingDay, today: String) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // A band names the day, as on the site; its total only when it adds up more than one line.
        Row(
            Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(horizontal = 10.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // The day name wraps first; the total keeps its figure on one line.
            Text(
                relativeDay(d.date, today),
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f),
            )
            if (d.items.size > 1) {
                Text(
                    signed(kotlin.math.abs(d.net), if (d.net > 0) '+' else '−'),
                    color = if (d.net > 0) l.pos else l.muted,
                    style = MaterialTheme.typography.labelLarge,
                    softWrap = false,
                )
            }
        }
        d.items.forEach { u ->
            val income = u.kind == "income"
            ListRow(
                name = u.description.ifBlank { "Sem descrição" },
                value = signed(u.amount, if (income) '+' else '−'),
                modifier = Modifier.semantics(mergeDescendants = true) {},
                avatar = "",
                avatarIcon = when (u.kind) {
                    "income" -> R.drawable.ic_income
                    "card" -> R.drawable.ic_card
                    else -> R.drawable.ic_receipt
                },
                // What the line is about, when its words say so (as on the site); a card keeps its mark.
                avatarVector = if (u.kind == "card") null else categoryIcon(u.description),
                card = u.description.takeIf { u.kind == "card" },
                valueColor = if (income) l.pos else l.text,
                accent = income,
            )
        }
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
