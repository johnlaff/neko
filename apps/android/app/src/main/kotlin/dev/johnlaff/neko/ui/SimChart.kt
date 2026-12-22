package dev.johnlaff.neko.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.ScenarioDay
import dev.johnlaff.neko.data.ScenarioPoint
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.roundMoney
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** "20 mil", "−5 mil", "0": an axis reads in thousands of reais, never in cents. */
private fun axisMoney(cents: Long): String {
    if (cents == 0L) return "0"
    // While values are hidden the axis keeps only its zero, as on the site.
    if (Format.hidden) return ""
    val k = (abs(cents) / 100_000.0).roundToInt()
    val thousands = k.toString().reversed().chunked(3).joinToString(".").reversed()
    return "${if (cents < 0) "−" else ""}$thousands mil"
}

/** About four round steps that cover the whole range, so no line runs off the top (the site's ticksFor). */
internal fun ticksFor(lo: Long, hi: Long): List<Long> {
    val span = max(hi - lo, 100_000L).toDouble()
    val raw = span / 4
    val mag = 10.0.pow(floor(log10(raw)))
    val step = listOf(1.0, 2.0, 2.5, 5.0, 10.0).map { it * mag }.firstOrNull { it >= raw } ?: raw
    val out = mutableListOf<Long>()
    var v = floor(lo / step) * step
    while (true) {
        out += Math.round(v)
        if (v >= hi) break
        v += step
    }
    return out
}

/** Cents counting to [target] from where they were, and from zero the first time when [fromZero]. */
@Composable
internal fun counted(target: Long, fromZero: Boolean = true): Long {
    var from by remember { mutableStateOf(if (fromZero) 0L else target) }
    var to by remember { mutableStateOf(if (fromZero) 0L else target) }
    val e = remember { Animatable(1f) }
    LaunchedEffect(target) {
        from += ((to - from) * e.value).roundToLong()
        to = target
        e.snapTo(0f)
        e.animateTo(1f, tween(MORPH_MS, easing = Motion.Settle))
    }
    return from + ((to - from) * e.value).roundToLong()
}

/** What each line on the chart is; the dashed rule says its own name on the plot. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Legend(simName: String, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    FlowRow(
        modifier.clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        listOf(Triple(simName, l.text, false), Triple("Só a planilha", l.borderInput, true)).forEach { (name, color, dashed) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                // The sheet's swatch is dashed like its line.
                Canvas(Modifier.size(width = 14.dp, height = 2.dp)) {
                    drawLine(
                        color, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), size.height,
                        pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx())) else null,
                    )
                }
                Text(name, color = l.muted, style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

/**
 * The site's SimChart: the sheet as it is (quiet) and the simulation (accent, red where it goes
 * below zero, on a red wash) from today to the sheet's last day, the amounts in a gutter of their
 * own, a dot on the day the answer names and a dashed rule where the pace starts to count. With a
 * pace the scale is the simulation's: the sheet runs off the top, an arrow where it leaves. A
 * finger reads any day; the table carries every month's value for TalkBack.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SimChart(
    days: List<ScenarioDay>,
    same: Boolean,
    today: String,
    mark: ScenarioPoint?,
    label: String,
    fit: Boolean = false,
    from: String? = null,
    // Beside the dashed rule, named as the chip picked: from there on, that spending is assumed.
    fromText: String = "Com o dia a dia →",
    /** The simulation's line, named as the pace picked: "Com o teto". */
    simName: String = "Simulação",
) {
    val l = LocalLedger.current
    // The grid's labels of two answers at once, while one fades into the other.
    val measurer = rememberTextMeasurer(cacheSize = 32)
    val density = LocalDensity.current
    val target = remember(days, same, fit, mark, from) { frameOf(days, same, fit, mark, from) }
    // The chart moves from the last answer to the new one: line, scale and grid together. A new
    // answer midway starts from where the drawing is; "Remove animations" makes it jump there.
    var was by remember { mutableStateOf(target) }
    var goal by remember { mutableStateOf(target) }
    val e = remember { Animatable(1f) }
    LaunchedEffect(target) {
        if (target === goal) return@LaunchedEffect
        was = mix(was, goal, e.value)
        goal = target
        e.snapTo(0f)
        e.animateTo(1f, tween(MORPH_MS, easing = Motion.Settle))
    }
    var at by remember(days.size) { mutableStateOf<Int?>(null) }
    val small = TextStyle(fontFamily = Geist, fontSize = 12.sp, color = l.faint)
    val tip = MaterialTheme.typography.labelMedium
    if (days.size < 2) return
    // The left side is a gutter for the amounts, so no line ever runs through a label.
    val gutterOf = { ticks: List<Long> -> ticks.maxOf { measurer.measure(axisMoney(it), small).size.width } + with(density) { 10.dp.toPx() } }
    val gutter = gutterOf(goal.ticks)
    Column {
        // Always in its place, only fading, so the plot never slides while the line moves.
        val legend by animateFloatAsState(if (same) 0f else 1f, tween(160), label = "legend")
        Legend(simName, Modifier.padding(bottom = 12.dp).graphicsLayer { alpha = legend })
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(200.dp)
                .semantics { contentDescription = label }
                .pointerInput(days.size, gutter) {
                    val right = 8.dp.toPx()
                    val pick = { x: Float -> ((x - gutter) / (size.width - gutter - right) * (days.size - 1)).roundToInt().coerceIn(0, days.size - 1) }
                    detectTapGestures { at = pick(it.x) }
                }
                .pointerInput(days.size, gutter) {
                    val right = 8.dp.toPx()
                    val pick = { x: Float -> ((x - gutter) / (size.width - gutter - right) * (days.size - 1)).roundToInt().coerceIn(0, days.size - 1) }
                    detectHorizontalDragGestures(onDragStart = { at = pick(it.x) }) { change, _ -> at = pick(change.position.x) }
                },
        ) {
            val p = e.value
            // What is on screen now: the line, the scale and the sheet's line between two answers.
            val now = mix(was, goal, p)
            val padTop = 12.dp.toPx()
            val padRight = 8.dp.toPx()
            val padBottom = 26.dp.toPx()
            val lo = now.lo
            val hi = now.hi
            val left = gutterOf(was.ticks) + (gutter - gutterOf(was.ticks)) * p
            val plotW = size.width - left - padRight
            val plotH = size.height - padTop - padBottom
            val bottom = size.height - padBottom
            val x = { i: Int -> left + i.toFloat() / (days.size - 1) * plotW }
            val y = { v: Float -> padTop + (hi - v) / (if (hi - lo == 0f) 1f else hi - lo) * plotH }
            val zero = y(0f)
            if (zero > padTop && zero < bottom) {
                drawRect(l.neg.copy(alpha = 0.09f), Offset(left, zero), Size(plotW, bottom - zero))
            }
            // The grid moves with the scale: a line both answers share stays, the old ones fade out
            // as the new ones fade in, and any of them fades as it leaves the plot.
            val grid = goal.ticks.map { it to if (it in was.ticks) 1f else p } +
                was.ticks.filter { it !in goal.ticks }.map { it to 1f - p }
            grid.forEach { (t, o) ->
                val ty = y(t.toFloat())
                val out = max(max(padTop - ty, ty - bottom), 0f)
                val a = o * (1f - out / 16.dp.toPx()).coerceIn(0f, 1f)
                if (a <= 0.01f) return@forEach
                val color = if (t == 0L) l.borderInput else l.border
                drawLine(color.copy(alpha = color.alpha * a), Offset(left, ty), Offset(size.width - padRight, ty), 1.dp.toPx())
                val text = measurer.measure(axisMoney(t), small)
                drawText(text, topLeft = Offset(left - 8.dp.toPx() - text.size.width, ty - text.size.height / 2f), alpha = a)
            }
            val line = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            fades(was.fromAt, goal.fromAt, p).forEach { (i, a) ->
                if (i > 0 && a > 0.01f) {
                    drawLine(
                        l.faint.copy(alpha = l.faint.alpha * a), Offset(x(i), padTop), Offset(x(i), bottom), 1.5.dp.toPx(),
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 4.dp.toPx())),
                    )
                }
            }
            if (now.sheet > 0.01f) {
                clipRect(top = padTop, bottom = bottom) {
                    // Beside the simulation, the sheet's line is the reference: dashed, told apart by
                    // shape and not only by tone, as on the site.
                    val dashed = Stroke(
                        2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 5.dp.toPx())),
                    )
                    drawPath(path(days.map { it.sheet.toFloat() }, x, y), l.borderInput, alpha = now.sheet, style = dashed)
                }
            }
            if (at == null) {
                fades(was.exitAt, goal.exitAt, p).forEach { (i, a) ->
                    if (i < 0 || a <= 0.01f) return@forEach
                    val text = measurer.measure("↑ planilha", small)
                    val cx = x(i).coerceIn(left + text.size.width / 2f, size.width - padRight - text.size.width / 2f)
                    drawText(text, topLeft = Offset(cx - text.size.width / 2f, padTop - 2.dp.toPx() - text.size.height * 0.85f), alpha = a)
                }
            }
            // Below zero the line itself turns red, not only the wash behind it; alone, the sheet
            // is the answer and reads in full ink, taking the accent as the simulation leaves it.
            val sim = path(now.sim, x, y)
            clipRect(top = 0f, bottom = zero) { drawPath(sim, lerp(l.muted, l.text, now.sheet), style = line) }
            clipRect(top = zero, bottom = size.height) { drawPath(sim, l.neg, style = line) }
            // Right of the rule the day to day is an assumption: said on the plot, on the panel's
            // color where a line runs through it.
            fades(was.fromAt, goal.fromAt, p).forEach { (i, a) ->
                if (i <= 0 || a <= 0.01f) return@forEach
                val text = measurer.measure(fromText, small.copy(color = l.muted))
                val tx = min(x(i) + 5.dp.toPx(), size.width - padRight - text.size.width)
                val ty = bottom - 6.dp.toPx() - text.firstBaseline
                val pad = 2.dp.toPx()
                drawRoundRect(
                    l.surface, Offset(tx - pad, ty), Size(text.size.width + 2 * pad, text.size.height.toFloat()),
                    CornerRadius(3.dp.toPx()), alpha = a,
                )
                drawText(text, topLeft = Offset(tx, ty), alpha = a)
            }
            val ring = 2.dp.toPx()
            val simAt = { i: Int -> now.sim.getOrElse(i) { 0f } }
            val dot = { v: Float -> if (v < 0) l.neg else lerp(l.muted, l.text, now.sheet) }
            // The day the answer names: a dot on the line itself, so a one-day dip still reaches it.
            // It rides the moving line, or hands over to the new day.
            fades(was.markAt, goal.markAt, p).forEach { (i, a) ->
                if (i >= 0 && a > 0.01f) drawCircle(dot(simAt(i)), 3.5.dp.toPx(), Offset(x(i), y(simAt(i))), alpha = a)
            }
            // A month's name at each first day, every second or third month on a narrow screen; the
            // year on the first one when the chart spans more than one, and where it turns.
            val firsts = days.indices.filter { days[it].date.endsWith("-01") }
            val every = ceil(firsts.size / max(2f, floor(plotW / 64.dp.toPx()))).toInt().coerceAtLeast(1)
            var year = if (today.take(4) != days.last().date.take(4)) "" else today.take(4)
            firsts.filterIndexed { k, _ -> k % every == 0 }.forEach { i ->
                val d = days[i].date
                val name = capitalize(monthName(d.substring(5, 7).toInt()).take(3)) + if (d.take(4) == year) "" else " ${d.take(4)}"
                year = d.take(4)
                val text = measurer.measure(name, small)
                drawText(text, topLeft = Offset(x(i) - text.size.width / 2f, size.height - 8.dp.toPx() - text.size.height * 0.8f))
            }
            val i = at ?: return@Canvas
            val d = days[i]
            val cx = x(i)
            drawLine(l.faint, Offset(cx, padTop), Offset(cx, bottom), 1.dp.toPx())
            if (!same && d.sheet <= hi) {
                drawCircle(l.surface, 4.dp.toPx() + ring, Offset(cx, y(d.sheet.toFloat())))
                drawCircle(l.borderInput, 4.dp.toPx(), Offset(cx, y(d.sheet.toFloat())))
            }
            drawCircle(l.surface, 4.dp.toPx() + ring, Offset(cx, y(simAt(i))))
            drawCircle(dot(simAt(i)), 4.dp.toPx(), Offset(cx, y(simAt(i))))
            // The day read, beside the line on the side with more room, so it never covers the dots.
            val lines = buildList {
                add(measurer.measure(SimText.dayOf(d.date, today), tip.copy(color = l.faint)))
                add(measurer.measure("${roundMoney(d.sim)}${if (same) "" else " simulação"}", tip.copy(color = l.text)))
                if (!same) add(measurer.measure("${roundMoney(d.sheet)} planilha", tip.copy(color = l.muted)))
            }
            val padIn = 10.dp.toPx()
            val w = lines.maxOf { it.size.width } + 2 * padIn
            val h = lines.sumOf { it.size.height } + 2 * 8.dp.toPx()
            val boxLeft = if (cx > size.width / 2) cx - 12.dp.toPx() - w else cx + 12.dp.toPx()
            val top = 4.dp.toPx()
            drawRoundRect(l.surface2, Offset(boxLeft, top), Size(w, h), CornerRadius(8.dp.toPx()))
            drawRoundRect(l.border, Offset(boxLeft, top), Size(w, h), CornerRadius(8.dp.toPx()), style = Stroke(1.dp.toPx()))
            var ly = top + 8.dp.toPx()
            lines.forEach {
                drawText(it, topLeft = Offset(boxLeft + padIn, ly))
                ly += it.size.height
            }
        }
    }
}

/**
 * What the chart draws for one answer: the simulation, the scale and what sits on it. A new
 * answer mixes the last one into it, so the line, the scale and the grid move together.
 */
private class Frame(
    val sim: List<Float>,
    val lo: Float,
    val hi: Float,
    val ticks: List<Long>,
    /** The sheet's own line: 1 drawn, 0 while the simulation is the sheet itself. */
    val sheet: Float,
    val markAt: Int,
    val fromAt: Int,
    /** Where the sheet's rosier line leaves the top; -1 when it never does. */
    val exitAt: Int,
)

private fun frameOf(days: List<ScenarioDay>, same: Boolean, fit: Boolean, mark: ScenarioPoint?, from: String?): Frame {
    if (days.isEmpty()) return Frame(emptyList(), 0f, 1f, listOf(0L), 0f, -1, -1, -1)
    val values = (if (fit) emptyList() else days.map { it.sheet }) + days.map { it.sim } + 0L
    val ticks = ticksFor(values.min(), values.max())
    return Frame(
        days.map { it.sim.toFloat() },
        ticks.first().toFloat(),
        ticks.last().toFloat(),
        ticks,
        if (same) 0f else 1f,
        mark?.let { m -> days.indexOfFirst { it.date == m.date } } ?: -1,
        from?.let { f -> days.indexOfFirst { it.date == f } } ?: -1,
        if (same) -1 else days.indexOfFirst { it.sheet > ticks.last() },
    )
}

/** Two answers mixed by [e]; another day count (the sheet read again on a new day) jumps. */
private fun mix(a: Frame, b: Frame, e: Float): Frame {
    if (a.sim.size != b.sim.size) return b
    val by = { x: Float, y: Float -> x + (y - x) * e }
    val half = if (e < 0.5f) a else b
    return Frame(
        List(b.sim.size) { by(a.sim[it], b.sim[it]) },
        by(a.lo, b.lo),
        by(a.hi, b.hi),
        half.ticks,
        by(a.sheet, b.sheet),
        half.markAt,
        half.fromAt,
        half.exitAt,
    )
}

/** One mark in each answer: kept where it stays, else the old one fades out as the new one comes. */
private fun fades(a: Int, b: Int, e: Float): List<Pair<Int, Float>> =
    if (a == b) listOf(b to 1f) else listOf(a to 1f - e, b to e)

private fun path(values: List<Float>, x: (Int) -> Float, y: (Float) -> Float) = Path().apply {
    values.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) }
}
