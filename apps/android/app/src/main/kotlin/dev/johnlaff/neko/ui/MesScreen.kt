package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.Installment
import dev.johnlaff.neko.data.HistoryView
import dev.johnlaff.neko.data.Insight
import dev.johnlaff.neko.data.MonthItem
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.Outflow
import dev.johnlaff.neko.data.Reserve
import dev.johnlaff.neko.data.ReserveSteps
import dev.johnlaff.neko.data.TrendPoint
import dev.johnlaff.neko.data.YearTotals
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.signed

/** A request to open Mês on a month, from a warning on Hoje; each tap is a new one, even for the same month. */
class MonthAsk(val key: String?, /** A panel to scroll to: [OUTFLOWS] for Hoje's "Ver para onde foi". */ val section: String? = null)

/** Para onde foi's key: Hoje's "Ver para onde foi" lands there, as the site's #para-onde-foi. */
const val OUTFLOWS = "para-onde-foi"

/** Lines shown before "Ver mais", as on the site. */
private const val OUTFLOWS_SHOWN = 5

/** The site's Mês (web/screens/Mes.tsx): how a month ends, where the money went, what is fixed. */
@Composable
fun MesScreen(
    state: ScreenState<MonthsView>,
    history: HistoryView? = null,
    /** A month another screen asked for ("2025-10"; null key for the current one), taken once. */
    open: MonthAsk? = null,
    /** The ask was taken: coming back to Mês later keeps whatever month was picked then. */
    onOpened: () -> Unit = {},
    /** Opens Simular, its own screen; null hides the link. */
    onSimular: (() -> Unit)? = null,
    onRefresh: () -> Unit,
) {
    var picked by rememberSaveable { mutableStateOf<String?>(null) }
    // The panel the ask named, kept until the screen has scrolled to it.
    var section by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(open) {
        if (open != null) {
            picked = open.key
            section = open.section
            onOpened()
        }
    }
    ScreenFrame("Mês", state, { it.readAt }, onRefresh, miaTopic = "mes", bring = section, onBrought = { section = null }) { v ->
        val idx = v.months.indexOfFirst { it.key == (picked ?: v.current) }.takeIf { it >= 0 }
            ?: v.months.indexOfFirst { it.key == v.current }.coerceAtLeast(0)
        val m = v.months.getOrNull(idx)
        if (m == null) {
            item {
                Panel {
                    QuietMark(64.dp)
                    Text("A planilha não tem meses para mostrar.", color = LocalLedger.current.muted)
                }
            }
            return@ScreenFrame
        }
        full {
            MonthNav(
                m,
                prev = v.months.getOrNull(idx - 1)?.let { p -> { picked = p.key } },
                next = v.months.getOrNull(idx + 1)?.let { n -> { picked = n.key } },
            )
        }
        item { Hero(m, v.months.filter { it.year == m.year }, history.takeIf { m.key == v.current }, onSimular) { picked = it } }
        // The warnings Hoje leaves to Mês: all of them on today's month, each also on its own (as on the site).
        val warnings = v.warnings.filter { m.key == v.current || warningMonth(it, v.current) == m.key }
        if (warnings.isNotEmpty()) item { Warnings(warnings, m.key, v.current) { picked = it } }
        if (m.days.isNotEmpty()) item { Thermo(m, v.today, v.saving) }
        column()
        if (m.outflows.isNotEmpty()) item(OUTFLOWS) { Outflows(m) }
        v.reserve?.let { r -> v.steps?.let { st -> item { ReservePanel(r, st, v.years.firstOrNull { it.year == m.year }) } } }
    }
}

/** The month a Mês warning is about ("2026-11"); a fixed bill that went up, today's. */
private fun warningMonth(i: Insight, current: String?): String? =
    if (i.year != null && i.month != null) "${i.year}-${i.month.toString().padStart(2, '0')}" else current

/** Each warning opens the month it is about; one already on it is a plain row, as on the site. */
@Composable
private fun Warnings(warnings: List<Insight>, shown: String, current: String?, onMonth: (String) -> Unit) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        warnings.forEach { i ->
            val line = Copy.insight(i) ?: return@forEach
            val key = warningMonth(i, current)
            Alert(line.title, line.detail, if (line.tone == Copy.Tone.Bad) l.neg else l.warn, key?.takeIf { it != shown }?.let { k -> { onMonth(k) } })
        }
    }
}

/**
 * The method's emergency reserve, climbed in steps as on the site. At a glance: what the sheet
 * shows as kept and how far the next step is. Behind "Como funciona": how to start, the steps, the
 * cost of living behind them, the year's Economia (the sheet's tab) and the method's rule.
 */
@Composable
internal fun ReservePanel(r: Reserve, s: ReserveSteps, year: YearTotals?) {
    val l = LocalLedger.current
    var more by rememberSaveable { mutableStateOf(false) }
    val hint = Learn.stepHint(s, r.kept)
    // Shown only when it adds something: with everything kept this year it repeats the total.
    val yearSaved = year?.takeIf { it.saved > 0 && it.saved != r.kept }
    Panel {
        PanelHead(Learn.RESERVE_TITLE) {
            Text(Learn.stepsMeta(s, r.kept), color = l.muted, style = MaterialTheme.typography.labelLarge)
        }
        if (r.kept > 0) {
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = l.text, fontSize = 24.sp, fontWeight = FontWeight.SemiBold)) { append(money(r.kept)) }
                    append("  guardados na planilha")
                },
                color = l.muted,
                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
            )
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (r.kept > 0) {
                // Display only: kept over the next step, so a step reached is never back at zero.
                Meter(
                    s.next?.let { if (it.amount <= 0) 0f else r.kept.toFloat() / it.amount } ?: 1f,
                    color = l.accent,
                    height = 6.dp,
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    Learn.stepLine(s, r.kept),
                    color = l.text,
                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                )
                // Past 6 months the meter climbs to 12: the line under it says so.
                if (r.kept > 0 && hint != null) {
                    Text(hint, color = l.muted, style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"))
                }
            }
        }
        // As the site's summary (margin -10px): the 48dp target overlaps the gaps around it, so the
        // words sit as close to the line above as they do there.
        Column(
            Modifier.layout { m, c ->
                val p = m.measure(c)
                val top = 10.dp.roundToPx()
                val bottom = if (more) 0 else top
                layout(p.width, p.height - top - bottom) { p.place(0, -top) }
            },
        ) {
            TextAction(Learn.RESERVE_MORE, { more = !more }, open = more)
            Reveal(more) {
                if (r.kept <= 0 && hint != null) {
                    Text(hint, color = l.muted, style = MaterialTheme.typography.bodyMedium)
                }
                Text(Learn.stepsRule(s), color = l.muted, style = MaterialTheme.typography.bodyMedium)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    LedgerLine(Learn.costLabel(r.costMonths), money(r.cost))
                    yearSaved?.let { LedgerLine("Guardado em ${it.year}", money(it.saved)) }
                }
                Text(Learn.RESERVE_RULE, color = l.muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun MonthNav(m: MonthItem, prev: (() -> Unit)?, next: (() -> Unit)?) {
    val l = LocalLedger.current
    // Capped like the site's 26rem, so on a tablet the arrows stay next to the month.
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Row(Modifier.widthIn(max = 416.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            MonthArrow(R.drawable.ic_chevron_left, "Mês anterior", prev)
            Text(
                "${capitalize(monthName(m.month))} ${m.year}",
                style = MaterialTheme.typography.headlineSmall,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f),
            )
            MonthArrow(R.drawable.ic_chevron_right, "Próximo mês", next)
        }
    }
}

@Composable
private fun MonthArrow(icon: Int, label: String, go: (() -> Unit)?) {
    val l = LocalLedger.current
    val haptics = LocalHapticFeedback.current
    androidx.compose.material3.IconButton(
        onClick = {
            haptics.performHapticFeedback(HapticFeedbackType.ContextClick)
            go?.invoke()
        },
        enabled = go != null,
    ) {
        androidx.compose.material3.Icon(
            androidx.compose.ui.res.painterResource(icon),
            contentDescription = label,
            tint = if (go != null) l.text else l.border,
        )
    }
}

@Composable
private fun Hero(m: MonthItem, year: List<MonthItem>, history: HistoryView?, onSimular: (() -> Unit)?, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    var ledger by remember(m.key) { mutableStateOf(false) }
    // The sheet's own balance on the month's last day: a date, not a guess (as on the site).
    val ends = if (m.past) "Terminou com"
    else "Saldo em ${shortDate(java.time.YearMonth.of(m.year, m.month).atEndOfMonth().toString())}"
    Panel {
        // The what-if lives beside the balance it plays with (it left Hoje), as on the site.
        // Its 48 target reaches into the panel's padding and gap, as on the site: the head keeps its height.
        PanelHead(ends) { onSimular?.let { Box(Modifier.trim(top = 12.dp, bottom = 12.dp)) { TextAction("Simular ›", it, color = l.text) } } }
        BigMoney(m.endSheet, if (m.endSheet < 0) l.neg else l.text)
        history?.let { Evolution(it) }
        Columns(
            items = year.map { x ->
                Bar(
                    key = x.key,
                    label = capitalize(monthName(x.month).take(1)),
                    value = x.endSheet,
                    description = "${capitalize(monthName(x.month))}: ${money(x.endSheet)}" + if (x.future) ", previsão da planilha" else "",
                    picked = x.key == m.key,
                    faint = x.future,
                )
            },
            onSelect = onPick,
        )
        // A sample of the bar itself, as on the site: "claras" read wrong in the dark theme.
        if (year.any { it.future }) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.size(10.dp).border(1.5.dp, l.faint, CircleShape))
            Text("Previsão da planilha", color = l.faint, style = MaterialTheme.typography.labelMedium)
        }
        // The month's totals share one line shape: label on the left (with what it counts under
        // it), the figure on the right, stacked with large text and read as one by TalkBack.
        m.result?.let { r ->
            LedgerLine(
                "Saldo ${if (r < 0) "desceu" else "subiu"} no mês",
                money(kotlin.math.abs(r)),
                when {
                    r > 0 -> l.pos
                    r < 0 -> l.neg
                    else -> l.text
                },
                valueStyle = MaterialTheme.typography.titleMedium,
            )
        }
        // The method's totals, as on the site: the share kept against its goal on a month that
        // came or has something planned to keep, and what a day really cost on one that came.
        m.savedShare?.takeIf { !m.future || m.saved > 0 }?.let { share ->
            // Reserva lines still ahead of today are to keep, not kept yet.
            val label = if (!m.past && m.savedToDate < m.saved) Learn.TO_SAVE else Learn.SAVED
            val amount = if (m.saved > 0) "${money(m.saved)}. " else ""
            LedgerLine(
                label,
                "$share%",
                // Jade for a goal met, not for one only planned.
                if (share >= Learn.KEPT_GOAL && label == Learn.SAVED) l.pos else l.text,
                valueStyle = MaterialTheme.typography.titleMedium,
                caption = if (m.saved > 0) "${money(m.saved)} · ${Learn.SAVE_GOAL}" else Learn.SAVE_GOAL,
                // The share first, then what it counts, as the site's screen reader says it.
                description = "$label: $share%. $amount${Learn.SAVE_GOAL}.",
            )
        }
        val daily = m.dailyAverage?.takeIf { m.result != null }
        daily?.let {
            LedgerLine(
                Learn.DAILY,
                money(it),
                valueStyle = MaterialTheme.typography.titleMedium,
                caption = Learn.DAILY_CAPTION,
                description = "${Learn.DAILY}: ${money(it)}. ${Learn.DAILY_CAPTION}.",
            )
        }
        // A closed month keeps the wins its recap celebrated, for whoever looks back at it.
        WinsBox(m.wins, "${capitalize(monthName(m.month))} de ${m.year}")
        TextAction(if (ledger) "Esconder extrato" else "Ver extrato", { ledger = !ledger }, open = ledger)
        Reveal(ledger) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                LedgerLine("Começou com", money(m.startBalance))
                LedgerLine("Entradas", signed(m.entrada, '+'), l.pos)
                LedgerLine("Saídas", signed(m.saida, '−'))
                // Zero when the diário goes on the card: it is in the bills, under Saídas.
                if (m.diario != 0L) LedgerLine("Diário", signed(m.diario, '−'))
                LedgerLine(ends, money(m.endSheet), if (m.endSheet < 0) l.neg else l.text, total = true)
            }
            m.result?.let { r ->
                Text(Learn.resultNote(r < 0), color = l.muted, style = MaterialTheme.typography.bodyMedium)
            }
            if (m.saved > 0) {
                LedgerLine(Learn.COST, money(m.livingCost), total = true)
                Text(Learn.COST_NOTE, color = l.muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/** How the current month's end moved since the first reading of the month, under the figure. */
@Composable
private fun Evolution(h: HistoryView) {
    val l = LocalLedger.current
    val first = h.points.firstOrNull() ?: return
    val delta = h.delta ?: return
    // Against the month's end as the sheet showed it on the first reading, so it never reads as
    // money the balance gained this month (that is "Saldo subiu" or "desceu" below), as on the site.
    val day = shortDate(first.today)
    // Neutral, and naming the forecast: it is a change in the projection, not a result, so it
    // never competes with the colored "Saldo desceu" below, as on the site.
    val text = if (delta == 0L) "Igual ao previsto em $day"
    else "${money(kotlin.math.abs(delta))} ${if (delta > 0) "a mais" else "a menos"} que o previsto em $day"
    Text(text, color = l.muted, style = MaterialTheme.typography.labelLarge)
}

@Composable
internal fun LedgerLine(
    label: String,
    value: String,
    color: androidx.compose.ui.graphics.Color = LocalLedger.current.text,
    total: Boolean = false,
    /** The amount's own style, when it stands out from its label (Guardado on the hero). */
    valueStyle: androidx.compose.ui.text.TextStyle? = null,
    /** A smaller line under the label: what the figure counts (Guardado's amount and goal). */
    caption: String? = null,
    /** What TalkBack says instead of label, caption and value in order. */
    description: String? = null,
) {
    val l = LocalLedger.current
    val style = if (total) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium
    // Label and amount are read as one line by TalkBack, or as the description when there is one.
    val spoken = if (description != null) Modifier.clearAndSetSemantics { contentDescription = description }
    else Modifier.semantics(mergeDescendants = true) {}
    val name = @Composable { modifier: Modifier ->
        Column(modifier) {
            Text(label, color = if (total) l.text else l.muted, style = style)
            caption?.let { Text(it, color = l.muted, style = MaterialTheme.typography.labelMedium) }
        }
    }
    // The label wraps and the value never does: with large text a long label used to squeeze the
    // amount to one character per line. Past 1.5× the two stack instead.
    if (LocalDensity.current.fontScale > 1.5f) {
        Column(Modifier.fillMaxWidth().then(spoken)) {
            name(Modifier)
            Text(value, color = color, style = valueStyle ?: style, softWrap = false)
        }
    } else {
        Row(Modifier.fillMaxWidth().then(spoken), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            name(Modifier.weight(1f))
            Text(value, color = color, style = valueStyle ?: style, softWrap = false)
        }
    }
}

@Composable
private fun Outflows(m: MonthItem) {
    val l = LocalLedger.current
    var all by remember(m.key) { mutableStateOf(false) }
    val top = m.outflows.first().amount
    val rest = m.outflows.size - OUTFLOWS_SHOWN
    Panel {
        // The arrows' legend lives in the head, not in a line of its own under the list.
        val compared = m.outflows.any { (it.change ?: 0L) != 0L }
        PanelHead("Para onde foi") {
            Text(
                when {
                    compared -> "▲▼ Comparado a ${monthName(if (m.month == 1) 12 else m.month - 1)}"
                    m.outflows.size == 1 -> "1 destino"
                    else -> "${m.outflows.size} destinos"
                },
                color = l.faint,
                style = MaterialTheme.typography.labelMedium,
            )
        }
        (if (all) m.outflows else m.outflows.take(OUTFLOWS_SHOWN)).forEach { OutflowRow(it, top) }
        if (rest > 0) TextAction(if (all) "Ver menos" else "Ver mais $rest", { all = !all }, open = all)
        if (m.fixed.isNotEmpty()) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                androidx.compose.material3.Icon(painterResource(R.drawable.ic_repeat), contentDescription = null, tint = l.faint, modifier = Modifier.size(14.dp))
                Text("Fixos somam ${money(m.fixedTotal)} no mês", color = l.faint, style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@Composable
private fun OutflowRow(o: Outflow, top: Long) {
    val l = LocalLedger.current
    val change = o.change ?: 0L
    var open by rememberSaveable(o.label) { mutableStateOf(false) }
    Column {
        ListRow(
            name = o.label,
            value = money(o.amount),
            // The whole line opens the destination's last months, as on the site.
            modifier = Modifier.clickable(onClickLabel = "ver os últimos meses") { open = !open },
            avatar = if (o.kind == "card") monogram(o.label) else o.label.take(1).uppercase(),
            // What the line is about, when its words say so; otherwise a card, a fixed line that repeats or a bill (as on the site).
            avatarIcon = if (o.kind == "card") R.drawable.ic_card else if (o.fixed != null) R.drawable.ic_repeat else R.drawable.ic_receipt,
            avatarVector = if (o.kind == "card") null else categoryIcon(o.label),
            card = o.label.takeIf { o.kind == "card" },
            meta = o.fixed?.installment?.let(::installmentLine),
            chips = { if (o.others) Chip("De outra pessoa", ChipTone.Plain) },
            open = open.takeIf { o.trend.isNotEmpty() },
            below = {
                // Display only: the line's amount scaled to the month's largest line.
                Meter(if (top <= 0) 0f else o.amount.toFloat() / top)
                if (change != 0L) {
                    // The head already says what the arrows compare to; the words stay for TalkBack, as on the site.
                    val said = "${money(kotlin.math.abs(change))} ${if (change > 0) "a mais" else "a menos"} que no mês anterior"
                    Text(
                        "${if (change > 0) "▲" else "▼"} ${money(kotlin.math.abs(change))}",
                        modifier = Modifier.semantics { contentDescription = said },
                        color = if (change > 0) l.neg else l.faint,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
            },
        )
        Reveal(open && o.trend.isNotEmpty()) { Trend(o.trend) }
    }
}

/** Where one destination went over the last months: tap a column to read it, as on the site. */
@Composable
internal fun Trend(points: List<TrendPoint>) {
    val l = LocalLedger.current
    val last = points.last()
    var picked by remember(points) { mutableStateOf("${last.year}-${last.month}") }
    val shown = points.firstOrNull { "${it.year}-${it.month}" == picked } ?: last
    Column(Modifier.padding(start = 48.dp, top = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Columns(
            items = points.map { p ->
                val k = "${p.year}-${p.month}"
                Bar(
                    key = k,
                    label = capitalize(monthName(p.month).take(3)),
                    value = p.amount,
                    description = "${capitalize(monthName(p.month))}: ${money(p.amount)}",
                    picked = k == picked,
                )
            },
            onSelect = { picked = it },
            height = 64.dp,
        )
        Text(
            "${capitalize(monthName(shown.month))} de ${shown.year}: " +
                if (shown.amount > 0) money(shown.amount) else "não apareceu",
            color = l.faint,
            style = MaterialTheme.typography.labelMedium,
        )
    }
}

/** "7 de 48 · Faltam R$ 36.490,00 até mar 2030", under an installment's name. */
private fun installmentLine(i: Installment) =
    "${i.paid} de ${i.total}" +
        if (i.left > 0) " · Faltam ${money(i.left)} até ${monthName(i.ends.month).take(3)} ${i.ends.year}" else ""
