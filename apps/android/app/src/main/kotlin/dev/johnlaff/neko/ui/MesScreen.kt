package dev.johnlaff.neko.ui

import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.HistoryView
import dev.johnlaff.neko.data.Insight
import dev.johnlaff.neko.data.MonthItem
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.Outflow
import dev.johnlaff.neko.data.Reserve
import dev.johnlaff.neko.data.ReserveSteps
import dev.johnlaff.neko.data.Story
import dev.johnlaff.neko.data.TrendPoint
import dev.johnlaff.neko.data.YearTotals
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.signed
import kotlin.math.abs

/** A request to open Mês on a month, from a warning on Hoje; each tap is a new one, even for the same month. */
class MonthAsk(val key: String?)

/** Lines shown before "Ver mais", as on the site. */
private const val OUTFLOWS_SHOWN = 5

/** Warnings in view, the worst first; the rest wait behind one line, as on Hoje. */
private const val NEWS_SHOWN = 2

/** The reserve's panel, which a closed month's news leads to. */
private const val RESERVE = "reserva"

/**
 * The site's Mês (web/screens/Mes.tsx) answers one question: does the balance hold until the end of
 * the month? The coloured top says it; under it the year, the month's totals, its warnings, the
 * balance day by day, where the money went and the reserve.
 */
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
    /** Opens a closed month's story, or a moment told in the last days (AppModel.openStory). */
    onStory: (Story) -> Unit = {},
    onRefresh: () -> Unit,
) {
    var picked by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(open) {
        if (open != null) {
            picked = open.key
            onOpened()
        }
    }
    val at = { v: MonthsView ->
        v.months.indexOfFirst { it.key == (picked ?: v.current) }.takeIf { it >= 0 }
            ?: v.months.indexOfFirst { it.key == v.current }
    }
    val bars = @Composable { v: MonthsView, m: MonthItem -> YearBars(v.months.filter { it.year == m.year }, m) { picked = it } }
    ScreenFrame(
        "Mês", state, { it.readAt }, onRefresh,
        loadingTop = true,
        ownTop = { v, head ->
            val idx = v?.let(at) ?: -1
            val m = v?.months?.getOrNull(idx)
            MesTop(
                m, head,
                back = v?.months?.getOrNull(idx - 1)?.takeIf { m != null }?.let { p -> { picked = p.key } },
                ahead = v?.months?.getOrNull(idx + 1)?.takeIf { m != null }?.let { n -> { picked = n.key } },
                onSimular = onSimular,
                current = m != null && m.key == v.current,
                empty = v != null && m == null,
                foot = m?.takeIf { it.past }?.let { { bars(v, it) } },
            )
        },
    ) { v ->
        val m = v.months.getOrNull(at(v))
        hero(heroOf(m?.state?.tone ?: "neutral"), strip = m?.let { { TopStrip(MesText.topLabel(it), it.endSheet, capitalize(monthName(it.month))) } }) {}
        if (m == null) return@ScreenFrame
        val now = m.key == v.today.take(7)
        // A closed month's year is in its top.
        if (!m.past) item("ano") { Panel { bars(v, m) } }
        item("totais") { Stats(m) }
        val steps = v.steps
        if (now) {
            if (v.moments.isNotEmpty()) item("rever") { Again(v.moments, onStory) }
        } else if (m.story != null || m.wins.any { it.kind == "reserve" }) {
            item("fechado") { key(m.key) { Closed(m, reserve = v.reserve != null && steps != null, onStory) } }
        }
        // Every warning on today's month, each also on its own (as on the site).
        val warnings = v.warnings.filter { now || warningMonth(it, v.today) == m.key }
        if (warnings.isNotEmpty()) item("avisos") { News(warnings, v.months, m.key) { picked = it } }
        val extrato = @Composable { key(m.key) { Extrato(m, history.takeIf { now }, v.readAt) } }
        item("dias") {
            if (m.days.isEmpty()) Panel { extrato() }
            else key(m.key) { DayLine(m, if (now) v.today.drop(8).toIntOrNull() else null, extrato) }
        }
        column()
        if (m.outflows.isNotEmpty()) item("destinos") { key(m.key) { Outflows(m) } }
        if (v.reserve != null && steps != null) item(RESERVE) { ReservePanel(v.reserve, steps, v.years.firstOrNull { it.year == m.year }) }
    }
}

/** The month a Mês warning is about ("2026-11"); a fixed bill that went up, today's. */
private fun warningMonth(i: Insight, today: String): String =
    if (i.year != null && i.month != null) "${i.year}-${i.month.toString().padStart(2, '0')}" else today.take(7)

private class Stat(val label: String, val value: String, val note: String? = null, val color: Color? = null)

/** The method's totals, one card each: what the balance did, what was kept, what a day cost. */
@Composable
private fun Stats(m: MonthItem) {
    val l = LocalLedger.current
    // Reserva lines still ahead of today are to keep, not kept yet.
    val toSave = !m.past && m.savedToDate < m.saved
    val stats = buildList {
        // A closed month's top already says it.
        if (!m.past && m.result != null) {
            add(Stat(MesText.resultLabel(m.result, m.future), money(abs(m.result)), color = if (m.result < 0) l.neg else if (m.result > 0) l.pos else null))
        }
        // On a month that came, or one with something planned to keep.
        if (m.savedShare != null && (!m.future || m.saved > 0)) add(
            Stat(
                if (toSave) Learn.TO_SAVE else Learn.SAVED,
                money(m.saved),
                MesText.keptNote(m.savedShare),
                // Jade for a goal met, not for one only planned.
                l.pos.takeIf { !toSave && m.savedShare >= Learn.KEPT_GOAL },
            ),
        )
        if (m.result != null && m.dailyAverage != null) add(Stat(Learn.DAILY, money(m.dailyAverage), Learn.DAILY_CAPTION.takeIf { m.past }))
        m.wins.firstOrNull { it.kind == "blue" }?.months?.let(MesText::blueRun)?.let { (value, note) -> add(Stat("No azul", value, note)) }
    }
    if (stats.isEmpty()) return
    StatCards {
        stats.forEach { s ->
            val shape = RoundedCornerShape(20.dp)
            Column(
                Modifier.background(l.surface, shape).border(1.dp, l.border, shape).padding(12.dp).semantics(mergeDescendants = true) {},
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                val small = MaterialTheme.typography.labelMedium
                Text(s.label, color = l.muted, style = small)
                Text(
                    s.value,
                    color = s.color ?: l.text,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em),
                )
                s.note?.let { Text(it, color = l.muted, style = small) }
            }
        }
    }
}

/** Cards side by side while their words fit whole, sharing the line; the ones that don't go under. */
@Composable
private fun StatCards(content: @Composable () -> Unit) {
    Layout(content, Modifier.fillMaxWidth()) { cards, c ->
        val gap = 8.dp.roundToPx()
        val least = cards.map { minOf(it.maxIntrinsicWidth(Constraints.Infinity), c.maxWidth) }
        val lines = mutableListOf(mutableListOf<Int>())
        least.forEachIndexed { i, w ->
            val line = lines.last()
            if (line.isNotEmpty() && line.sumOf { least[it] + gap } + w > c.maxWidth) lines += mutableListOf(i) else line += i
        }
        val rows = lines.map { line ->
            // Equal shares, except for a card whose words need more than its own.
            val wide = mutableSetOf<Int>()
            var share: Int
            do {
                val free = c.maxWidth - gap * (line.size - 1) - wide.sumOf { least[it] }
                share = free / (line.size - wide.size).coerceAtLeast(1)
                val more = line.filter { it !in wide && least[it] > share }
                wide += more
            } while (more.isNotEmpty() && wide.size < line.size)
            val widths = line.map { if (it in wide) least[it] else share }
            val height = line.zip(widths).maxOf { (i, w) -> cards[i].minIntrinsicHeight(w) }
            line.zip(widths).map { (i, w) -> cards[i].measure(Constraints.fixed(w, height)) }
        }
        layout(c.maxWidth, rows.sumOf { it.first().height } + gap * (rows.size - 1)) {
            var y = 0
            rows.forEach { row ->
                var x = 0
                row.forEach { p ->
                    p.placeRelative(x, y)
                    x += p.width + gap
                }
                y += row.first().height + gap
            }
        }
    }
}

/** The moments told in the last week, to see again on today's month. */
@Composable
private fun Again(stories: List<Story>, onStory: (Story) -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
    stories.forEach { s -> SoftButton(Format.maskMoney(s.name), Modifier.fillMaxWidth(), icon = PlayIcon) { onStory(s) } }
}

/** What a closed month leaves to celebrate: the reserve's new goal, and its story. */
@Composable
private fun Closed(m: MonthItem, reserve: Boolean, onStory: (Story) -> Unit) {
    val l = LocalLedger.current
    val show = LocalShowPanel.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        m.wins.firstOrNull { it.kind == "reserve" }?.months?.let { MesText.reserveReached(it, m.month) }?.let { (title, detail) ->
            val shape = RoundedCornerShape(Radii.panel)
            Row(
                Modifier.fillMaxWidth().clip(shape).background(l.surface).border(1.dp, l.border, shape)
                    .then(if (reserve) Modifier.clickable(onClickLabel = "ver a reserva", role = Role.Button) { show(RESERVE) } else Modifier)
                    .semantics(mergeDescendants = true) {}
                    .padding(horizontal = 16.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                FactTile(PiggyIcon, l.pos, l.surface2)
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                    Text(detail, color = l.muted, style = MaterialTheme.typography.bodySmall)
                }
                if (reserve) Icon(painterResource(R.drawable.ic_chevron_right), contentDescription = null, tint = l.faint, modifier = Modifier.size(18.dp))
            }
        }
        m.story?.let { SoftButton("Ver o resumo de ${monthName(m.month)}", Modifier.fillMaxWidth(), icon = PlayIcon) { onStory(it) } }
    }
}

/** The month a warning is about, as the screen names its months; null for one about none. */
private fun monthKey(i: Insight) = i.year?.let { y -> i.month?.let { "$y-${it.toString().padStart(2, '0')}" } }

/**
 * What the sheet already says of a month ahead (the site's News): whose month, what happens, why, and
 * the way there. One neutral card, the colour only on the icon.
 */
@Composable
private fun News(items: List<Insight>, months: List<MonthItem>, shown: String, onOpen: (String) -> Unit) {
    val l = LocalLedger.current
    // The top and the totals of the month on screen already say when it falls.
    val news = items.filterNot { it.kind == "month-negative" && monthKey(it) == shown }.mapNotNull { i -> MesText.monthNews(i, months)?.let { i to it } }
    if (news.isEmpty()) return
    val rows = @Composable { list: List<Pair<Insight, MesText.News>> ->
        list.forEachIndexed { n, (i, text) ->
            if (n > 0) HorizontalDivider(color = l.border)
            Row(Modifier.padding(vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(36.dp).background(l.surface2, CircleShape), contentAlignment = Alignment.Center) {
                    Icon(newsIcon(i.kind), contentDescription = null, tint = l.warn, modifier = Modifier.size(18.dp))
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(text.about, color = l.muted, style = MaterialTheme.typography.labelMedium)
                    Text(text.title, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), modifier = Modifier.semantics { heading() })
                    Text(text.detail, color = l.muted, style = MaterialTheme.typography.bodyMedium)
                    // A warning about the month on screen has nowhere else to go.
                    val month = monthKey(i)
                    if (text.go != null && month != null && month != shown) {
                        TextAction("${text.go} ›", { onOpen(month) }, l.text, modifier = Modifier.trim(bottom = 12.dp))
                    }
                }
            }
        }
    }
    Panel(padding = PaddingValues(horizontal = 16.dp, vertical = 4.dp), gap = 0.dp) {
        rows(news.take(NEWS_SHOWN))
        val rest = news.drop(NEWS_SHOWN)
        if (rest.isNotEmpty()) {
            var more by rememberSaveable { mutableStateOf(false) }
            HorizontalDivider(color = l.border)
            TextAction(if (rest.size == 1) "Mais 1 aviso" else "Mais ${rest.size} avisos", { more = !more }, open = more, style = MaterialTheme.typography.bodyMedium)
            Reveal(more) {
                Column {
                    HorizontalDivider(color = l.border)
                    rows(rest)
                }
            }
        }
    }
}

private fun newsIcon(kind: String): ImageVector = when (kind) {
    "month-negative" -> TrendDownIcon
    "income-committed" -> ReceiptIcon
    "fixed-up" -> TrendUpIcon
    else -> MonthIcon
}

/** The month line by line, closing on the same number as the top. */
@Composable
private fun Extrato(m: MonthItem, history: HistoryView?, readAt: String) {
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    val note = @Composable { text: String -> Text(text, color = l.muted, style = MaterialTheme.typography.bodyMedium) }
    Column(Modifier.trim(top = 10.dp, bottom = if (open) 0.dp else 10.dp)) {
        TextAction("Ver extrato", { open = !open }, l.text, open = open)
        Reveal(open) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                LedgerLine("Começou com", money(m.startBalance))
                LedgerLine("Entradas", signed(m.entrada, '+'), l.pos)
                LedgerLine("Saídas", signed(m.saida, '−'))
                // Zero when the diário goes on the card: it is in the bills, under Saídas.
                if (m.diario != 0L) LedgerLine("Diário", signed(m.diario, '−'))
                LedgerLine(MesText.topLabel(m), money(m.endSheet), if (m.endSheet < 0) l.neg else l.text, total = true)
            }
            history?.let(::evolution)?.let { note(it) }
            if (m.result != null && m.result != 0L) note(Learn.resultNote(m.result < 0))
            if (m.saved > 0) {
                LedgerLine(Learn.COST, money(m.livingCost), total = true)
                note(Learn.COST_NOTE)
            }
            Text("Planilha lida ${readAtText(readAt)}", color = l.faint, style = MaterialTheme.typography.bodySmall)
        }
    }
}

/**
 * How the current month's end moved since the first reading of the month: against the end as the
 * sheet showed it then, and saying so, so it never reads as money the balance gained this month.
 */
private fun evolution(h: HistoryView): String? {
    val first = h.points.firstOrNull() ?: return null
    val delta = h.delta ?: return null
    val day = shortDate(first.today)
    return if (delta == 0L) "O fim do mês é igual ao previsto em $day."
    else "O fim do mês está ${money(abs(delta))} ${if (delta > 0) "acima" else "abaixo"} do previsto em $day."
}

@Composable
internal fun LedgerLine(
    label: String,
    value: String,
    color: Color = LocalLedger.current.text,
    total: Boolean = false,
) {
    val l = LocalLedger.current
    val style = if (total) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium
    // Label and amount are read as one line by TalkBack.
    val spoken = Modifier.semantics(mergeDescendants = true) {}
    // The label wraps and the value never does: with large text a long label used to squeeze the
    // amount to one character per line. Past 1.5× the two stack instead.
    if (LocalDensity.current.fontScale > 1.5f) {
        Column(Modifier.fillMaxWidth().then(spoken)) {
            Text(label, color = if (total) l.text else l.muted, style = style)
            Text(value, color = color, style = style, softWrap = false)
        }
    } else {
        Row(Modifier.fillMaxWidth().then(spoken), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), color = if (total) l.text else l.muted, style = style)
            Text(value, color = color, style = style, softWrap = false)
        }
    }
}

/** Where the month's Saída went, by description: the engine groups, the screen lists. */
@Composable
private fun Outflows(m: MonthItem) {
    val l = LocalLedger.current
    var all by rememberSaveable { mutableStateOf(false) }
    val top = m.outflows.first().amount
    val rest = m.outflows.drop(OUTFLOWS_SHOWN)
    val rows = @Composable { list: List<Outflow> ->
        Column {
            list.forEachIndexed { i, o ->
                key(o.label) {
                    if (i > 0) HorizontalDivider(Modifier.padding(start = 48.dp), color = l.border)
                    OutflowRow(o, top)
                }
            }
        }
    }
    Panel(gap = 0.dp) {
        PanelHead("Para onde foi") {
            if (m.outflows.any { it.change != null }) {
                Text("Comparado com ${monthName(if (m.month == 1) 12 else m.month - 1)}", color = l.muted, style = MaterialTheme.typography.labelMedium)
            }
        }
        rows(m.outflows.take(OUTFLOWS_SHOWN))
        if (rest.isNotEmpty()) {
            TextAction("Ver mais ${rest.size}", { all = !all }, l.text, open = all)
            Reveal(all) { rows(rest) }
        }
        if (m.fixed.isNotEmpty()) {
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(painterResource(R.drawable.ic_repeat), contentDescription = null, tint = l.faint, modifier = Modifier.size(14.dp))
                Text("Fixos somam ${money(m.fixedTotal)} no mês", color = l.faint, style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

/**
 * One destination: what kind of line it is, its amount over what changed, and under them a bar
 * against the month's largest, in its bank's colour. The whole line opens its last months.
 */
@Composable
private fun OutflowRow(o: Outflow, top: Long) {
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    val card = o.kind == "card"
    val kind = MesText.outflowKind(o)
    val change = MesText.changeText(o.change)
    Row(
        Modifier.fillMaxWidth()
            .clickable(onClickLabel = "ver os últimos meses", role = Role.Button) { open = !open }
            .semantics { stateDescription = if (open) "Aberto" else "Fechado" }
            .padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (card) CardMark(o.label) else Tile(o.label, o.label, if (o.fixed != null) R.drawable.ic_repeat else R.drawable.ic_receipt)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            val strong = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold)
            TwoEnds(
                first = { Text(o.label, style = strong.copy(fontWeight = FontWeight.Medium)) },
                second = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(money(o.amount), style = strong)
                        Disclosure(open, l.faint)
                    }
                },
            )
            if (kind != null || change != null) TwoEnds(
                first = { Text(kind ?: "", color = l.muted, style = MaterialTheme.typography.labelMedium) },
                second = change?.let { { Text(it, color = l.muted, style = MaterialTheme.typography.labelMedium) } },
            )
            // Display only: the line's amount scaled to the month's largest line.
            val bank = if (card && institutionOf(o.label) != null) paintOf(o.label) else null
            Meter(
                if (top <= 0) 0f else o.amount.toFloat() / top,
                Modifier.padding(top = 8.dp),
                color = bank?.let { Color((if (l.bg.luminance() < 0.5f) it.dark else it.light)[1]) } ?: l.faint,
                height = 6.dp,
            )
        }
    }
    Column { Reveal(open && o.trend.isNotEmpty()) { Trend(o.trend) } }
}

/** Where one destination went over the last months: tap a column to read it, as on the site. */
@Composable
internal fun Trend(points: List<TrendPoint>) {
    val l = LocalLedger.current
    val last = points.last()
    var picked by remember(points) { mutableStateOf("${last.year}-${last.month}") }
    val shown = points.firstOrNull { "${it.year}-${it.month}" == picked } ?: last
    Column(Modifier.padding(top = 4.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
            height = 72.dp,
        )
        Text(
            "${capitalize(monthName(shown.month))} de ${shown.year}: " +
                if (shown.amount > 0) money(shown.amount) else "não apareceu",
            color = l.muted,
            style = MaterialTheme.typography.labelMedium,
        )
    }
}

/**
 * The method's emergency reserve, goal by goal (the site's ReservePanel). At a glance: what the sheet
 * shows as kept, the five goals by name and how far the next one is. Behind "Como funciona": how to
 * start, the months behind the cost of living and the method's rule.
 */
@Composable
internal fun ReservePanel(r: Reserve, s: ReserveSteps, year: YearTotals?) {
    val l = LocalLedger.current
    var more by rememberSaveable { mutableStateOf(false) }
    val kept = r.kept > 0
    // Shown only when it adds something: with everything kept this year it repeats the total.
    val yearSaved = year?.takeIf { it.saved > 0 && it.saved != r.kept }
    val body = MaterialTheme.typography.bodyMedium
    Panel {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            FactTile(PiggyIcon, if (kept) l.pos else l.text, l.surface2)
            Column(Modifier.weight(1f)) {
                Text(
                    Learn.RESERVE_TITLE,
                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold),
                    modifier = Modifier.semantics { heading() },
                )
                Text(Learn.stepsMeta(s, r.kept), color = l.muted, style = MaterialTheme.typography.labelMedium)
            }
        }
        if (kept) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            BigMoney(r.kept, secondary = true)
            Text(Learn.RESERVE_KEPT, color = l.muted, style = body)
        }
        Goals(s)
        val left = Learn.stepLeft(s, r.kept)
        Text(
            buildAnnotatedString {
                append(left.before)
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(left.amount) }
                append(left.after)
            },
            style = MaterialTheme.typography.bodyLarge,
            modifier = if (kept) Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(14.dp) else Modifier,
        )
        if (kept) Facts(listOfNotNull(Learn.RESERVE_COST to money(r.cost), yearSaved?.let { "Guardado em ${it.year}" to money(it.saved) }))
        else Text(Learn.RESERVE_START, color = l.muted, style = body)
        Column(Modifier.trim(top = 10.dp, bottom = if (more) 0.dp else 10.dp)) {
            TextAction(Learn.RESERVE_MORE, { more = !more }, l.text, open = more)
            Reveal(more) {
                listOfNotNull(
                    Learn.RESERVE_EMPTY.takeIf { !kept },
                    Learn.stepsRule(s),
                    "${Learn.costLabel(r.costMonths)}: ${money(r.cost)}.",
                    Learn.RESERVE_RULE,
                ).forEach { Text(it, color = l.muted, style = body) }
            }
        }
    }
}

/** The goals by name, one part of the bar each: the ones reached in jade, the next one outlined. */
@Composable
private fun Goals(s: ReserveSteps) {
    val l = LocalLedger.current
    val measurer = rememberTextMeasurer()
    val style = MaterialTheme.typography.labelSmall
    val strong = style.copy(fontWeight = FontWeight.SemiBold)
    BoxWithConstraints {
        // Text too large for five names in a row: only the next goal keeps its own, whole.
        val word = with(LocalDensity.current) {
            s.steps.flatMap { Learn.goalName(it).split(' ') }.maxOf { measurer.measure(it, strong).size.width }.toDp()
        }
        val named = word <= (maxWidth - 4.dp * (s.steps.size - 1)) / s.steps.size
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                s.steps.forEachIndexed { i, g ->
                    val on = i < s.reached
                    val next = g == s.next
                    val shape = RoundedCornerShape(4.dp)
                    Column(
                        Modifier.weight(1f).semantics(mergeDescendants = true) {
                            if (on || next) stateDescription = if (on) "cumprida" else "próxima meta"
                            if (!named) contentDescription = Learn.goalName(g)
                        },
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            Modifier.fillMaxWidth().heightIn(min = 8.dp).background(if (on) l.accent else l.surface3, shape)
                                .then(if (next) Modifier.border(1.5.dp, l.borderInput, shape) else Modifier),
                        )
                        if (named) Text(
                            Learn.goalName(g),
                            color = if (next) l.text else l.muted,
                            style = if (next) strong else style.copy(fontWeight = FontWeight.Normal),
                        )
                    }
                }
            }
            val at = s.steps.indexOf(s.next)
            if (!named && at >= 0) Row(Modifier.clearAndSetSemantics {}) {
                // From its own part on, or up to it near the end of the row.
                val end = at >= 3
                if (!end && at > 0) Spacer(Modifier.weight(at.toFloat()))
                Text(
                    Learn.goalName(s.steps[at]),
                    Modifier.weight(if (end) at + 1f else (s.steps.size - at).toFloat()),
                    color = l.text, style = strong, textAlign = if (end) TextAlign.End else TextAlign.Start,
                )
                if (end && at < s.steps.size - 1) Spacer(Modifier.weight(s.steps.size - 1f - at))
            }
        }
    }
}

/** A label over its figure, two side by side; one under the other with large text. */
@Composable
private fun Facts(facts: List<Pair<String, String>>) {
    val fact = @Composable { (label, value): Pair<String, String>, modifier: Modifier ->
        Column(modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, color = LocalLedger.current.muted, style = MaterialTheme.typography.labelMedium)
            Text(value, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        }
    }
    if (largeText()) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { facts.forEach { fact(it, Modifier) } }
    else Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { facts.forEach { fact(it, Modifier.weight(1f)) } }
}
