package dev.johnlaff.neko.ui

import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.heading
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.unit.em
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.foundation.layout.height
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.layout.RowScope
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.TextUnit
import kotlin.math.roundToInt

/** A hairline-bordered card round 24, the site's `.panel`. */
@Composable
fun Panel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.panel)
    Column(
        modifier
            .fillMaxWidth()
            .background(l.surface, shape)
            .border(1.dp, l.border, shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** Title on the left, a chip or a count on the right; the chip drops below when both don't fit. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PanelHead(
    title: String,
    /** A card's name: when it names a known bank, its mark sits before the title. */
    card: String? = null,
    /** On the title itself, such as a FocusRequester that parks the focus there (web h2 tabIndex -1). */
    titleModifier: Modifier = Modifier,
    trailing: @Composable () -> Unit = {},
) {
    val bank = card?.let(::institutionOf)
    // A wide chip ("R$ 1.023,02 abaixo da média") used to squeeze the title to "His…" on a small
    // phone; wrapping keeps both whole.
    FlowRow(
        Modifier.fillMaxWidth(),
        // In the wide top's own column the state stands beside the title it speaks of, as on the site.
        horizontalArrangement = if (LocalWideTop.current) Arrangement.spacedBy(4.dp) else Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(6.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        // At least 24 tall, as the site's .panel-head, so a head keeps its place with or without a control.
        Row(Modifier.padding(end = 8.dp).heightIn(min = 24.dp), verticalAlignment = Alignment.CenterVertically) {
            if (bank != null) {
                androidx.compose.foundation.layout.Box(
                    Modifier.size(28.dp).background(Color(bank.bg), androidx.compose.foundation.shape.RoundedCornerShape(Radii.icon * 28 / 32)),
                    contentAlignment = Alignment.Center,
                ) {
                    androidx.compose.material3.Icon(androidx.compose.ui.res.painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(17.dp))
                }
                Spacer(Modifier.width(10.dp))
            }
            // The site's h2: 0.9375rem, weight 600.
            Text(title, style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold), modifier = titleModifier.semantics { heading() })
        }
        trailing()
    }
}

/** `Quiet`: the site's plain `.chip`, a faint dot; `Plain`: no dot at all. */
enum class ChipTone { Ok, Warn, Bad, Quiet, Plain }

@Composable
fun Chip(text: String, tone: ChipTone, wrap: Boolean = false, onTint: Boolean = false) {
    val l = LocalLedger.current
    val color = when (tone) {
        ChipTone.Ok -> l.pos
        ChipTone.Warn -> l.warn
        ChipTone.Bad -> l.neg
        ChipTone.Quiet, ChipTone.Plain -> l.faint
    }
    // The site's `.chip`: one neutral pill, the tone only in a small dot before the words.
    Row(
        Modifier
            // On a tinted block (`onTint`) the pill takes the panel's colour, as the site's does there.
            .background(if (onTint) l.surface else l.surface2, RoundedCornerShape(50))
            .padding(horizontal = 10.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (tone != ChipTone.Plain) Box(Modifier.size(6.dp).background(color, CircleShape))
        // Whole on one line; beside a name on a narrow row (`wrap`) it breaks in two instead of being cut.
        Text(text, style = MaterialTheme.typography.labelMedium, color = l.muted, maxLines = if (wrap) 2 else 1, softWrap = wrap)
    }
}

/**
 * `R$ 847,00` as a figure: small currency, big integer, small cents, like the site's BigMoney.
 * The integer's digits are odometer wheels (site's Figures.tsx): the figure opens already in place,
 * and only a new value (a launch, an undo, fresh data) rolls each digit to it, in 250 ms.
 */
@Composable
fun BigMoney(
    cents: Long,
    color: Color = LocalLedger.current.text,
    /** On a page over a screen (Parcelas, a person): a step under the screen's own answer (site .page-figure). */
    secondary: Boolean = false,
    /** On a card of Para lançar, over what it writes: between the two (site .q-figure). */
    card: Boolean = false,
) {
    val text = Format.money(cents)
    // Hidden, the dots take the integer's place, so the figure keeps its size, as on the site.
    val m = Regex("""^(−?)R\$[\s\u00A0]([\d.]+|•+)(,\d{2})?$""").find(text)
    val base = MaterialTheme.typography.bodyLarge.copy(fontFamily = Geist, lineHeight = 58.sp, color = color)
    // Hidden, TalkBack says so instead of reading the dots, as on the site.
    val describe = Modifier.clearAndSetSemantics { contentDescription = if (text == Format.HIDDEN_MONEY) "valor escondido" else text }
    if (m == null) {
        Text(text, style = base, modifier = describe)
        return
    }
    // The site's caps by the screen's width: min(3.625rem, 15vw) on the integer (4rem on a wide
    // window), min(1.25rem, 5.2vw) on R$ and min(1.625rem, 6.75vw) on the cents. So a large system
    // text grows the figure until it fills the line, never past the edge, and the cents never
    // outgrow the integer. Measured in dp, so Android's non-linear text scaling is honoured.
    val window = LocalWindowInfo.current.containerSize.width
    val density = LocalDensity.current
    val width = with(density) { window.toDp() }
    fun capped(size: TextUnit, share: Float): TextUnit = with(density) { minOf(size.toDp(), width * share).toSp() }
    // Currency and cents stay muted whatever the tone, as on the site: only the integer takes it.
    val bigSize = if (card) capped(44.sp, 0.12f) else figureSize(secondary)
    val small = base.copy(
        lineHeight = if (secondary) bigSize else base.lineHeight,
        fontSize = if (card) capped(17.sp, 0.046f) else if (secondary) capped(18.sp, 0.047f) else capped(20.sp, 0.052f),
        fontWeight = FontWeight.Medium,
        color = LocalLedger.current.muted,
    )
    val cents = small.copy(
        fontSize = if (card) capped(21.sp, 0.057f) else if (secondary) capped(22.sp, 0.058f) else capped(26.sp, 0.0675f),
        fontWeight = FontWeight.SemiBold,
        letterSpacing = (-0.01).em,
    )
    val big = base.copy(fontSize = bigSize, fontWeight = FontWeight.SemiBold, lineHeight = bigSize)
    // The site's −0.045em on the integer: each character is its own text here (the digits roll),
    // so the tracking is taken from each one's box instead.
    val track = with(density) { bigSize.toPx() * 0.045f }
    val int = m.groupValues[2]
    // On a card, as tall as its digits' size (the site's line-height 1), so the words over and under
    // it stay close: the font's own line is a third taller, and Compose does not go under it.
    val tight = if (!card) Modifier else Modifier.layout { measurable, constraints ->
        val p = measurable.measure(constraints)
        val height = bigSize.roundToPx()
        layout(p.width, height) { p.place(0, (height - p.height) / 2) }
    }
    Row(describe.then(tight)) {
        // The site's gaps: 7 after R$ (its 4 and 3), 4 before the cents.
        Text("${m.groupValues[1]}R$", style = small, modifier = Modifier.alignByBaseline().padding(end = 7.dp))
        int.forEach { ch ->
            if (ch.isDigit()) {
                Wheel(ch.digitToInt(), big, track)
            } else {
                Text(ch.toString(), style = big, modifier = Modifier.alignByBaseline().tracked(track))
            }
        }
        Text(m.groupValues[3], style = cents, modifier = Modifier.alignByBaseline().padding(start = 4.dp))
    }
}

/**
 * The size of [BigMoney]'s integer, which is also its line's height: the site's min(3.625rem, 15vw)
 * (4rem on a wide window), or min(2.75rem, 11.5vw) on a page over a screen. A placeholder that holds the
 * figure's place takes it too.
 */
@Composable
fun figureSize(secondary: Boolean = false): TextUnit {
    val density = LocalDensity.current
    val width = with(density) { LocalWindowInfo.current.containerSize.width.toDp() }
    fun capped(size: TextUnit, share: Float): TextUnit = with(density) { minOf(size.toDp(), width * share).toSp() }
    return if (secondary) capped(44.sp, 0.115f) else capped(if (width >= 768.dp) 64.sp else 58.sp, 0.15f)
}

/** Takes [px] off a character's box, half on each side: the tracking of a word set as single characters. */
private fun Modifier.tracked(px: Float) = layout { measurable, constraints ->
    val p = measurable.measure(constraints)
    val cut = px.roundToInt()
    layout((p.width - cut).coerceAtLeast(0), p.height) { p.place(-cut / 2, 0) }
}

/** One digit: an invisible face holds width and baseline; the strip 0–9 slides under a clip. */
@Composable
private fun RowScope.Wheel(digit: Int, style: TextStyle, track: Float) {
    // Starts at its digit: nothing counts up when a screen opens, only a change rolls.
    val roll = remember { Animatable(digit.toFloat()) }
    LaunchedEffect(digit) { roll.animateTo(digit.toFloat(), tween(Motion.CHANGE_MS, easing = Motion.Standard)) }
    val measurer = rememberTextMeasurer()
    val strip = remember(style, measurer) { (0..9).map { measurer.measure(it.toString(), style) } }
    Text(
        digit.toString(),
        style = style.copy(color = Color.Transparent),
        modifier = Modifier.alignByBaseline().tracked(track).drawWithContent {
            val h = size.height
            clipRect {
                (0..9).forEach { i ->
                    val y = (i - roll.value) * h
                    if (y > -h && y < h) {
                        val face = strip[i]
                        drawText(face, topLeft = Offset((size.width - face.size.width) / 2f, y + (h - face.size.height) / 2f))
                    }
                }
            }
        },
    )
}

/**
 * What was spent against the plan, on one line, as the site's Ruler (web/Figures.tsx): length reads
 * truer than an arc's angle. Ink up to what was spent, amber where it ran ahead of the pace, coral
 * past the ceiling; a tick marks the pace, or the ceiling where there is no pace or once over. The
 * scale grows past the ceiling, so the overflow keeps its true size instead of stopping at 100%; a
 * tiny overflow still shows a sliver. Over, there is no amber: only the part past the ceiling
 * counts, and the legend names it. `pace` only where the method has an even pace (Diário, the card
 * cycle): with the month's ceiling, parcels and subscriptions sit on the bill from the first day.
 * The legend under it says the same in words, so TalkBack skips the ruler.
 */
@Composable
fun Ruler(spent: Long, budget: Long, pace: Long?, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    val over = spent > budget
    // After a launch or an undo it moves with the number, in the same 250 ms; it opens in place
    // (the first composition does not animate), and "Remove animations" makes it jump.
    val move = tween<Float>(Motion.CHANGE_MS, easing = Motion.Standard)
    val spentAt by animateFloatAsState(spent.toFloat(), move, label = "spent")
    val budgetAt by animateFloatAsState(budget.toFloat(), move, label = "budget")
    val paceAt by animateFloatAsState((pace ?: 0L).toFloat(), move, label = "pace")
    val scale = maxOf(budgetAt, spentAt, 1f)
    val kept = if (pace == null || over) minOf(spentAt, budgetAt) else minOf(spentAt, paceAt)
    Canvas(modifier.fillMaxWidth().height(20.dp).clearAndSetSemantics {}) {
        fun x(n: Float) = n.coerceIn(0f, scale) / scale * size.width
        // Past the ceiling, its mark stops 8 short of the end, so the overflow never hides under it.
        val cap = if (over) minOf(x(budgetAt), size.width - 8.dp.toPx()) else x(budgetAt)
        // The bar is 10 tall in the middle; the tick reaches 5 above and below it.
        val top = 5.dp.toPx()
        val bar = 10.dp.toPx()
        val round = CornerRadius(3.dp.toPx())
        val track = Path().apply { addRoundRect(RoundRect(0f, top, size.width, top + bar, round)) }
        clipPath(track) {
            drawRect(l.surface2, Offset(0f, top), Size(size.width, bar))
            // The empty part is room still left: its edge holds 3:1 against the panel (WCAG 1.4.11).
            val line = 1.dp.toPx()
            drawRoundRect(l.borderInput, Offset(line / 2, top + line / 2), Size(size.width - line, bar - line), round, style = Stroke(line))
            drawRect(l.text, Offset(0f, top), Size(if (over) cap else x(kept), bar))
            if (pace != null && !over && spent > pace) drawRect(l.pastOr(l.warn), Offset(x(paceAt), top), Size(x(spentAt) - x(paceAt), bar))
            if (over) drawRect(l.pastOr(l.neg), Offset(cap, top), Size(size.width - cap, bar))
        }
        // A 2-wide ink tick with a ring of the panel's colour, so it reads on ink and on the track.
        val at = if (pace == null || over) cap else x(paceAt)
        val w = 2.dp.toPx()
        val ring = 2.dp.toPx()
        drawRoundRect(if (l.tickRing.isSpecified) l.tickRing else l.surface, Offset(at - w / 2 - ring, -ring), Size(w + ring * 2, size.height + ring * 2), CornerRadius(1.dp.toPx() + ring))
        drawRoundRect(l.text, Offset(at - w / 2, 0f), Size(w, size.height), CornerRadius(1.dp.toPx()))
    }
}

/**
 * The site's negative margins: takes less room than it draws, its target stays whole. What it takes
 * is the room a 48 target leaves around normal text, so it shrinks as the text grows and is gone at
 * 200%, where the text fills the target (the site's `1lh`).
 */
internal fun Modifier.trim(
    top: androidx.compose.ui.unit.Dp = 0.dp,
    bottom: androidx.compose.ui.unit.Dp = 0.dp,
    end: androidx.compose.ui.unit.Dp = 0.dp,
) = layout { m, c ->
    val k = (2f - fontScale).coerceIn(0f, 1f)
    val t = (top.toPx() * k).roundToInt()
    val p = m.measure(c.copy(minHeight = 0, maxHeight = androidx.compose.ui.unit.Constraints.Infinity))
    layout((p.width - end.roundToPx()).coerceAtLeast(0), (p.height - t - (bottom.toPx() * k).roundToInt()).coerceAtLeast(0)) { p.place(0, -t) }
}
