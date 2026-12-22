package dev.johnlaff.neko.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.DayMove
import dev.johnlaff.neko.data.MonthItem
import dev.johnlaff.neko.data.ThermoDay
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.signed
import kotlin.math.abs
import kotlin.math.roundToInt

/** Past this part of the width, a fall's name fits on its left, where the line has not fallen yet. */
private const val NAME_LEFT = 0.36f

/** The line on a box of 1 by 1, stretched to the plot: display only, the values are the sheet's. */
private class Plot(days: List<ThermoDay>) {
    private val low = days.minOf { it.balance }

    /** Zero joins the scale only once the balance crosses it. */
    private val high = days.maxOf { it.balance }.let { if (low < 0) maxOf(it, 0L) else it }
    private val last = days.size - 1
    val below = low < 0

    fun x(i: Int) = if (last < 1) 0f else i.toFloat() / last

    /** A balance that never moves runs through the middle. */
    fun y(v: Long) = if (high == low) 0.5f else ((high - v).toDouble() / (high - low)).toFloat()
}

/**
 * The balance of every day of the month, the site's DayLine: a solid line until today, dashed for
 * the days ahead, which are the sheet's, coral below zero. Its largest falls are named. A finger
 * that slides along it (or TalkBack's slider, or the arrow keys) reads any day, a tick per day, and
 * once it stops, what moved the balance that day shows under the line.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DayLine(
    m: MonthItem,
    /** Today's day in this month; null in any other. */
    now: Int?,
    /** The month's extrato, at the card's foot. */
    foot: @Composable () -> Unit,
) {
    val l = LocalLedger.current
    val days = m.days
    val end = days.lastOrNull() ?: return
    val haptics = LocalHapticFeedback.current
    var picked by rememberSaveable(m.key) { mutableStateOf<Int?>(null) }
    var dragging by remember(m.key) { mutableStateOf(false) }
    val plot = remember(days) { Plot(days) }
    val last = days.size - 1
    fun at(day: Int?) = days.indexOfFirst { it.day == day }
    val todayAt = at(now)
    // Solid up to here: today, the whole of a closed month, nothing of one ahead.
    val until = if (m.past) last else todayAt
    val shownAt = at(picked)
    val shown = days.getOrNull(shownAt)
    val label = { d: ThermoDay -> MesText.dayLabelIn(m.year, m.month, d.day, now, d.future) }
    val read by rememberUpdatedState { i: Int ->
        val day = days[i.coerceIn(0, last)].day
        if (day != picked) haptics.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
        picked = day
    }

    Panel {
        PanelHead("Saldo dia a dia") {
            Text("Arraste para ver cada dia", color = l.muted, style = MaterialTheme.typography.labelMedium, modifier = Modifier.clearAndSetSemantics {})
        }
        TwoEnds(
            room = 96.sp,
            first = {
                when {
                    shown != null -> End(label(shown), shown.balance)
                    todayAt >= 0 -> End("Hoje", days[todayAt].balance)
                    else -> End(MesText.startLabel(m.past), m.startBalance)
                }
            },
            second = { End(MesText.dayLabelIn(m.year, m.month, end.day, null, !m.past), end.balance, if (largeText()) Alignment.Start else Alignment.End) },
        )
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val focus = remember { MutableInteractionSource() }
            val focused by focus.collectIsFocusedAsState()
            val spoken = shown ?: days.getOrNull(todayAt) ?: days.first()
            val measurer = rememberTextMeasurer()
            val word = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Normal, color = l.muted)
            val today = word.copy(fontWeight = FontWeight.SemiBold, color = l.text)
            Canvas(
                Modifier.fillMaxWidth()
                    // Where the keys are, when a keyboard brings them.
                    .then(if (focused) Modifier.border(2.dp, l.text, RoundedCornerShape(4.dp)) else Modifier)
                    .semantics {
                        contentDescription = "Saldo de cada dia de ${monthName(m.month)}"
                        stateDescription = "${label(spoken)}: ${money(spoken.balance)}"
                        progressBarRangeInfo = ProgressBarRangeInfo(at(spoken.day).toFloat(), 0f..last.toFloat().coerceAtLeast(1f), (last - 1).coerceAtLeast(0))
                        setProgress { to ->
                            read(to.roundToInt())
                            true
                        }
                    }
                    .onKeyEvent { e ->
                        val from = at(spoken.day)
                        val to = when (e.key) {
                            Key.DirectionLeft -> from - 1
                            Key.DirectionRight -> from + 1
                            Key.MoveHome -> 0
                            Key.MoveEnd -> last
                            else -> return@onKeyEvent false
                        }
                        if (e.type == KeyEventType.KeyDown) read(to)
                        true
                    }
                    .focusable(interactionSource = focus)
                    .pointerInput(m.key, last) {
                        val room = SIDE.toPx()
                        detectTapGestures { read(dayAt(it.x, size.width, room, last)) }
                    }
                    // Up and down stay the page's: only a finger that slides along the line reads it.
                    .pointerInput(m.key, last) {
                        val room = SIDE.toPx()
                        detectHorizontalDragGestures(
                            onDragStart = { dragging = true; read(dayAt(it.x, size.width, room, last)) },
                            onDragEnd = { dragging = false },
                            onDragCancel = { dragging = false },
                        ) { change, _ ->
                            change.consume()
                            read(dayAt(change.position.x, size.width, room, last))
                        }
                    }
                    // Room for "Hoje" over the line and for the dots at its ends.
                    .height(ABOVE + 132.dp + UNDER),
            ) {
                val box = Size(size.width - SIDE.toPx() * 2, 132.dp.toPx())
                val origin = Offset(SIDE.toPx(), ABOVE.toPx())
                fun x(i: Int) = origin.x + plot.x(i) * box.width
                fun y(v: Long) = origin.y + plot.y(v) * box.height
                val dots = days.mapIndexed { i, d -> Offset(x(i), y(d.balance)) }
                val zero = y(0)
                fun path(from: Int, to: Int) = Path().apply {
                    dots.subList(from, to + 1).forEachIndexed { i, p -> if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y) }
                }
                // Coral from the zero line down, in one stroke.
                fun ink(color: Color): Brush = if (!plot.below) Brush.verticalGradient(listOf(color, color)) else {
                    val stop = plot.y(0)
                    Brush.verticalGradient(0f to color, stop to color, stop to l.neg, 1f to l.neg, startY = origin.y, endY = origin.y + box.height)
                }
                if (plot.below) drawLine(l.borderInput, Offset(origin.x, zero), Offset(origin.x + box.width, zero), 1.dp.toPx())
                if (until < last) {
                    val dash = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 5.dp.toPx()))
                    drawPath(path(maxOf(0, until), last), ink(l.muted), style = Stroke(2.dp.toPx(), join = StrokeJoin.Round, pathEffect = dash))
                }
                if (until > 0) drawPath(path(0, until), ink(l.accent), style = Stroke(3.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
                if (plot.below) measurer.measure("Zero", word).let {
                    // At the end the line stands farther from it.
                    val left = if (abs(days.first().balance) < abs(end.balance)) origin.x + box.width - it.size.width else origin.x
                    word(it, l.surface, Offset(left, zero - it.size.height / 2f))
                }
                m.falls.forEach { f ->
                    val i = at(f.day)
                    if (i < 0) return@forEach
                    // From the day before: the month's start, before its first one, may be off the scale.
                    val from = if (i == 0) maxOf(origin.y, y(m.startBalance)) else dots[i - 1].y
                    val t = measurer.measure(MesText.fallName(f), word)
                    val px = dots[i].x
                    val left = if (plot.x(i) > NAME_LEFT) px - 12.dp.toPx() - t.size.width else px + 8.dp.toPx()
                    word(t, l.surface, Offset(left, (from + dots[i].y - t.size.height) / 2))
                }
                fun dot(p: Offset, color: Color) {
                    drawCircle(l.surface, 9.dp.toPx(), p)
                    drawCircle(color, 6.dp.toPx(), p)
                }
                if (m.past) dot(dots[last], l.accent) else {
                    drawCircle(l.surface, 6.dp.toPx(), dots[last])
                    drawCircle(l.text, 4.75.dp.toPx(), dots[last], style = Stroke(2.5.dp.toPx()))
                }
                if (todayAt >= 0) {
                    dot(dots[todayAt], l.accent)
                    if (shownAt < 0) {
                        val t = measurer.measure("Hoje", today)
                        // Under the dot when the line comes down to it, so the word never sits on the fall.
                        val fell = todayAt > 0 && dots[todayAt - 1].y < dots[todayAt].y - box.height * 0.12f
                        val p = dots[todayAt]
                        // The word stays inside the plot at the month's first and last days.
                        val left = when {
                            plot.x(todayAt) < 0.06f -> p.x
                            plot.x(todayAt) > 0.94f -> p.x - t.size.width
                            else -> p.x - t.size.width / 2f
                        }
                        word(t, l.surface, Offset(left, if (fell) p.y + 10.dp.toPx() else p.y - 10.dp.toPx() - t.size.height))
                    }
                }
                dots.getOrNull(shownAt)?.let { p ->
                    drawLine(l.borderInput, Offset(p.x, origin.y - 8.dp.toPx()), Offset(p.x, size.height), 1.dp.toPx())
                    dot(p, l.text)
                }
            }
            HorizontalDivider(color = l.border)
            Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.SpaceBetween) {
                Text(MesText.dayLabelIn(m.year, m.month, 1, null, false), style = word)
                Text(MesText.dayLabelIn(m.year, m.month, end.day, null, false), style = word)
            }
        }
        if (!m.past) FlowRow(
            Modifier.clearAndSetSemantics {},
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (until > 0) Key(MesText.KEY_UNTIL, l.accent, dashed = false)
            if (until < last) Key(MesText.KEY_AHEAD, l.muted, dashed = true)
        }
        if (shown != null && !dragging) androidx.compose.runtime.key(shown.day) {
            Column(Modifier.appear(200)) {
                HorizontalDivider(color = l.border)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        label(shown),
                        style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    IconButton({ picked = null }, Modifier.offset(x = 12.dp)) {
                        Icon(painterResource(R.drawable.ic_close), "Fechar o dia", tint = l.text, modifier = Modifier.size(18.dp))
                    }
                }
                Moves(shown.moves)
            }
        }
        Hint("mes", Learn.MES)
        foot()
    }
}

/** The plot's room at each side, over it and under it. */
private val SIDE = 8.dp
private val ABOVE = 26.dp
private val UNDER = 10.dp

private fun dayAt(x: Float, width: Int, side: Float, last: Int) =
    ((x - side) / (width - side * 2).coerceAtLeast(1f) * last).roundToInt().coerceIn(0, last)

/** A word on the line sits on the card's own colour, so the line never runs through its letters. */
private fun DrawScope.word(t: TextLayoutResult, ground: Color, at: Offset) {
    val pad = 3.dp.toPx()
    drawRoundRect(ground, Offset(at.x - pad, at.y), Size(t.size.width + pad * 2, t.size.height.toFloat()), CornerRadius(4.dp.toPx()))
    drawText(t, topLeft = at)
}

/** One end of the line in words: whose day, and its balance. */
@Composable
private fun End(label: String, cents: Long, align: Alignment.Horizontal = Alignment.Start) {
    val l = LocalLedger.current
    Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp), horizontalAlignment = align) {
        Text(label, color = l.muted, style = MaterialTheme.typography.labelMedium)
        Text(
            money(cents),
            color = if (cents < 0) l.neg else l.text,
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.01).em),
        )
    }
}

@Composable
private fun Key(text: String, color: Color, dashed: Boolean) {
    val l = LocalLedger.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Canvas(Modifier.size(14.dp, 3.dp)) {
            val y = size.height / 2
            if (dashed) drawLine(color, Offset(0f, y), Offset(size.width, y), 2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx())))
            else drawLine(color, Offset(y, y), Offset(size.width - y, y), size.height, StrokeCap.Round)
        }
        Text(text, color = l.muted, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Normal))
    }
}

/** What moved the picked day's balance, the way the sheet holds it. */
@Composable
private fun Moves(moves: List<DayMove>) {
    val l = LocalLedger.current
    if (moves.isEmpty()) {
        Text("Nada entrou nem saiu neste dia.", color = l.muted, style = MaterialTheme.typography.bodyMedium)
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        moves.forEach { m ->
            val income = m.kind == "income"
            val name = if (m.kind == "diario") "Diário" else m.description.ifBlank { "Sem detalhe" }
            ListRow(
                name = name,
                value = signed(m.amount, if (income) '+' else '−'),
                avatar = when (m.kind) {
                    "card" -> monogram(name)
                    "diario" -> "D"
                    else -> name.take(1).uppercase()
                },
                // Each line shows what it is, as on the site: an entry, a bill, a card or the diário (the calendar).
                avatarIcon = when (m.kind) {
                    "income" -> R.drawable.ic_income
                    "card" -> R.drawable.ic_card
                    else -> R.drawable.ic_receipt
                },
                avatarVector = when (m.kind) {
                    "card" -> null
                    "diario" -> TodayIcon
                    else -> categoryIcon(m.description)
                },
                card = name.takeIf { m.kind == "card" },
                valueColor = if (income) l.pos else l.text,
                accent = income,
            )
        }
    }
}
