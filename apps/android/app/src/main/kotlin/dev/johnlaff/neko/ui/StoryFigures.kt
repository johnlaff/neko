package dev.johnlaff.neko.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.StoryFigure
import dev.johnlaff.neko.ui.Format.maskMoney
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * The figure of a story's page (the site's StoryFigure), white on the page's ground: a picture for
 * the eye, which TalkBack hears as a list of what it shows.
 */
private val REST = Color.White.copy(alpha = 0.5f)
private val NONE = Color.White.copy(alpha = 0.12f)
private val BOX = RoundedCornerShape(22.dp)

/** A box on the page's ground, a darker glass. */
@Composable
internal fun StoryBox(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(
    modifier.fillMaxWidth().background(LocalLedger.current.surface2, BOX).padding(18.dp),
    verticalArrangement = Arrangement.spacedBy(14.dp),
    content = content,
)

@Composable
private fun BoxTitle(text: String, end: String? = null) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    val style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 19.sp)
    Text(text, Modifier.weight(1f), style = style)
    end?.let { Text(it, style = style, fontWeight = FontWeight.SemiBold) }
}

/** Heard in the picture's place: each part and its value. */
private fun said(title: String, items: List<Pair<String, String>>) =
    "$title. " + items.joinToString(", ") { (name, text) -> maskMoney("$name: $text") }

/** False for a kind this version does not know: nothing is drawn. */
@Composable
internal fun StoryFigureView(f: StoryFigure, high: Dp) {
    when (f.kind) {
        "bars" -> Bars(f, high)
        "meter" -> StoryBox(Modifier.semantics(mergeDescendants = true) {}) {
            BoxTitle(f.title, "${f.used}%")
            Track { drawBar(0f, (f.used / 100f).coerceIn(0f, 1f), Color.White) }
        }
        "range" -> Range(f)
        "steps" -> Steps(f, high)
        "months" -> Months(f)
        "ring" -> Ring(f)
        "line" -> Line(f)
        "card" -> PaintedCard(f.card, f.title, maskMoney(f.amount), Modifier.fillMaxWidth(), f.chip, page = true)
    }
}

@Composable
private fun Bars(f: StoryFigure, high: Dp) {
    val values = f.bars.map { it.value ?: 0L }
    val top = max(0L, values.maxOrNull() ?: 0L)
    val span = (top - minOf(0L, values.minOrNull() ?: 0L)).coerceAtLeast(1).toFloat()
    val words = said(f.title, f.bars.map { it.name to it.text })
    StoryBox(Modifier.clearAndSetSemantics { contentDescription = words }) {
        BoxTitle(f.title)
        Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
            f.bars.forEach { b ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Months that ended below zero hang under the line the others stand on.
                    Canvas(Modifier.fillMaxWidth().height(minOf(130.dp, high * 0.22f))) {
                        val v = b.value ?: 0L
                        val zero = size.height * top / span
                        val h = max(4.dp.toPx(), size.height * abs(v) / span)
                        drawRoundRect(
                            if (b.lit) Color.White else if (b.value == null) NONE else REST,
                            topLeft = Offset(0f, if (v < 0) zero else zero - h),
                            size = Size(size.width, h),
                            cornerRadius = CornerRadius(6.dp.toPx()),
                        )
                    }
                    Small(b.label, strong = b.lit)
                }
            }
        }
    }
}

@Composable
private fun Small(text: String, modifier: Modifier = Modifier, strong: Boolean = false) = Text(
    text, modifier,
    color = if (strong) Color.White else LocalLedger.current.muted,
    style = MaterialTheme.typography.labelSmall.copy(fontWeight = if (strong) FontWeight.SemiBold else FontWeight.Normal),
    maxLines = 1, softWrap = false,
)

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawBar(from: Float, width: Float, color: Color) =
    drawRoundRect(
        color, Offset(size.width * from, 0f), Size(size.width * width, size.height),
        CornerRadius(size.height / 2),
    )

@Composable
private fun Track(draw: androidx.compose.ui.graphics.drawscope.DrawScope.() -> Unit) =
    Box(Modifier.fillMaxWidth().height(10.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.2f)).drawBehind(draw))

/** Placed along the scale at [x], from the left edge at 0 to the right one at 1. */
private fun Modifier.along(x: Float) = layout { m, c ->
    val p = m.measure(c.copy(minWidth = 0))
    layout(c.maxWidth, p.height) { p.place(((c.maxWidth - p.width) * x).roundToInt(), 0) }
}

@Composable
private fun Range(f: StoryFigure) {
    fun at(n: Int) = (n.toFloat() / f.max.coerceAtLeast(1)).coerceIn(0f, 1f)
    StoryBox(Modifier.clearAndSetSemantics { contentDescription = "${f.title}: ${f.value}%" }) {
        BoxTitle(f.title)
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("${f.value}%", Modifier.fillMaxWidth().along(at(f.value)), style = MaterialTheme.typography.labelLarge)
            Track { drawBar(0f, at(f.value), Color.White) }
            // The method's range, held under the bar from one of its numbers to the other.
            Canvas(Modifier.fillMaxWidth().height(7.dp)) {
                val w = 2.dp.toPx()
                val corner = 4.dp.toPx()
                val left = size.width * at(f.from) + w / 2
                val right = size.width * at(f.to) - w / 2
                val base = size.height - w / 2
                val hold = Path().apply {
                    moveTo(left, 0f)
                    lineTo(left, base - corner)
                    quadraticTo(left, base, left + corner, base)
                    lineTo(right - corner, base)
                    quadraticTo(right, base, right, base - corner)
                    lineTo(right, 0f)
                }
                drawPath(hold, Color.White, style = Stroke(w))
            }
            Box(Modifier.fillMaxWidth()) {
                listOf(0, f.from, f.to, f.max).forEach { Small("$it%", Modifier.fillMaxWidth().along(at(it))) }
            }
        }
    }
}

/** On, a white block; ahead, only its outline in dashes. */
private fun Modifier.block(on: Boolean) =
    if (on) background(Color.White, RoundedCornerShape(14.dp))
    else drawBehind {
        val w = 1.5.dp.toPx()
        drawRoundRect(
            Color.White.copy(alpha = 0.65f), Offset(w / 2, w / 2), Size(size.width - w, size.height - w), CornerRadius(14.dp.toPx()),
            style = Stroke(w, pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx()))),
        )
    }

@Composable
private fun Steps(f: StoryFigure, high: Dp) {
    val words = said(f.title, f.steps.map { it.label to if (it.on) "Alcançada" else "Falta" })
    val full = minOf(150.dp, high * 0.24f)
    // The site's min(0.75rem, 4vw): a column is a fifth of the screen, and "meses" fits in it whole.
    val window = LocalWindowInfo.current.containerSize.width
    val small = MaterialTheme.typography.labelSmall
    val size = with(LocalDensity.current) { minOf(small.fontSize.toPx(), window * 0.04f).toSp() }
    Row(
        Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = words },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        f.steps.forEachIndexed { i, s ->
            Box(
                Modifier.weight(1f).heightIn(min = max(48.dp.value, full.value * (0.18f + 0.82f * (i + 1) / f.steps.size)).dp)
                    .block(s.on).padding(horizontal = 2.dp, vertical = 8.dp),
                contentAlignment = Alignment.BottomCenter,
            ) {
                Text(
                    maskMoney(s.label),
                    color = if (s.on) LocalLedger.current.bg else Color.White,
                    style = small.copy(fontSize = size, fontWeight = FontWeight.SemiBold, lineHeight = size * 1.2f),
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

@Composable
private fun Months(f: StoryFigure) {
    val words = "${f.title}: " + f.months.filter { it.on }.joinToString(", ") { it.name }
    StoryBox(Modifier.clearAndSetSemantics { contentDescription = words }) {
        BoxTitle(f.title)
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            f.months.chunked(6).forEach { half ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    half.forEach { m ->
                        Box(Modifier.weight(1f).height(44.dp).block(m.on), contentAlignment = Alignment.Center) {
                            Text(
                                m.label,
                                color = if (m.on) LocalLedger.current.bg else Color.White,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (m.on) FontWeight.SemiBold else null,
                            )
                        }
                    }
                }
            }
        }
    }
}

/** Dots round the number, one a day up to a hundred. */
private const val RING_DOTS = 100

@Composable
private fun Ring(f: StoryFigure) = Box(
    Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "${f.title}: ${f.count}" },
    contentAlignment = Alignment.Center,
) {
    BoxWithConstraints(Modifier.widthIn(max = 210.dp).fillMaxWidth().aspectRatio(1f), contentAlignment = Alignment.Center) {
        val dots = f.count.coerceIn(1, RING_DOTS)
        Canvas(Modifier.fillMaxWidth().fillMaxHeight()) {
            val r = size.width * (if (dots > 40) 0.015f else if (dots > 12) 0.03f else 0.05f)
            repeat(dots) { i ->
                val a = i.toDouble() / dots * 2 * PI - PI / 2
                drawCircle(Color.White, r, center + Offset(cos(a).toFloat(), sin(a).toFloat()) * (size.width * 0.45f))
            }
        }
        // A part of the drawing: its size follows the ring, not the system's text.
        val px = with(androidx.compose.ui.platform.LocalDensity.current) { (maxWidth * 0.3f).toSp() }
        Text("${f.count}", style = MaterialTheme.typography.displayLarge.copy(fontSize = px, lineHeight = px, letterSpacing = (-0.04).em))
    }
}

@Composable
private fun Line(f: StoryFigure) {
    val words = said(f.title, f.points.map { it.name to it.text })
    StoryBox(Modifier.clearAndSetSemantics { contentDescription = words }) {
        BoxTitle(f.title)
        Canvas(Modifier.fillMaxWidth().aspectRatio(300f / 110f)) {
            if (f.points.isEmpty()) return@Canvas
            val low = f.points.minOf { it.value }
            val span = (f.points.maxOf { it.value } - low).coerceAtLeast(1).toFloat()
            val pad = size.width * 8 / 300
            fun x(i: Int) = pad + i.toFloat() / (f.points.size - 1).coerceAtLeast(1) * (size.width - 2 * pad)
            fun y(v: Long) = size.height - pad - (v - low) / span * (size.height - 2 * pad)
            val path = Path().apply { f.points.forEachIndexed { i, p -> if (i == 0) moveTo(x(i), y(p.value)) else lineTo(x(i), y(p.value)) } }
            drawPath(path, Color.White.copy(alpha = 0.7f), style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            drawCircle(Color.White, 5.dp.toPx(), Offset(x(f.points.lastIndex), y(f.points.last().value)))
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Small(f.points.firstOrNull()?.label.orEmpty())
            Small(f.points.lastOrNull()?.label.orEmpty())
        }
    }
}
