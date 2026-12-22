package dev.johnlaff.neko.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.MonthItem
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import kotlin.math.abs

/** How far a finger goes sideways on the top before the month turns (the site's SWIPE). */
private val SWIPE = 56.dp

/** The top's colour for a month's tone. */
internal fun heroOf(tone: String) = when (tone) {
    "good" -> HeroState.Good
    "attention" -> HeroState.Attention
    "negative" -> HeroState.Negative
    else -> HeroState.Neutral
}

/**
 * The inside of Mês's top, the site's MesFrame: the screen's name beside the month between its two
 * arrows, with how much the month ends, and under it a chip with the head's buttons. The same rows
 * before the first reading and after it ([m] null), so the head stays in place while the colour and
 * the numbers land. A sideways swipe turns the month, as the arrows do.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MesTop(
    m: MonthItem?,
    head: TopHead,
    /** Null at the sheet's first month, and at its last. */
    back: (() -> Unit)?,
    ahead: (() -> Unit)?,
    onSimular: (() -> Unit)?,
    /** This is today's month, whose height the next first reading takes. */
    current: Boolean,
    /** Read, and the sheet has no month to show. */
    empty: Boolean = false,
    /** Under it all: a closed month's year. */
    foot: (@Composable () -> Unit)? = null,
) {
    val turnBack by rememberUpdatedState(back)
    val turnAhead by rememberUpdatedState(ahead)
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current
    val keep = TopRoom.keeper(TopRoom.MES)
    val room = if (m == null && !empty) TopRoom.read(TopRoom.MES) else null
    Column(
        (if (room != null) Modifier.height(room).clipToBounds() else Modifier)
            .fillMaxWidth()
            .pointerInput(Unit) {
                var gone = 0f
                detectHorizontalDragGestures(
                    onDragStart = { gone = 0f },
                    onDragEnd = {
                        val turn = if (gone < 0) turnAhead else turnBack
                        if (abs(gone) >= SWIPE.toPx() && turn != null) {
                            haptics.performHapticFeedback(HapticFeedbackType.ContextClick)
                            turn()
                        }
                    },
                ) { _, by -> gone += by }
            }
            .onSizeChanged { if (m != null && current) keep(with(density) { it.height.toDp() }) },
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(8.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "Mês",
                style = MaterialTheme.typography.displayLarge.copy(fontSize = 28.sp, lineHeight = 34.sp, letterSpacing = (-0.02).em),
                modifier = Modifier.padding(end = 12.dp).semantics {
                    heading()
                    // When all is well the line of the reading is only here, and at the extrato's foot.
                    contentDescription = listOfNotNull("Mês", head.said?.takeIf { head.quiet }).joinToString(". ")
                    // Pull to refresh has no button: the heading offers the same read.
                    customActions = listOf(CustomAccessibilityAction("Ler a planilha de novo") { head.onRefresh(); true })
                },
            )
            if (m != null) MonthPill(m, back, ahead) else if (!empty) Shape(176.dp, 48.dp)
        }
        when {
            m != null -> Answer(m)
            empty -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                QuietMark(64.dp)
                Text("A planilha não tem meses para mostrar.", color = LocalLedger.current.muted)
            }
            else -> AnswerShape()
        }
        ToneNews(m)
        FlowRow(
            Modifier.fillMaxWidth(),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            val chip: (@Composable () -> Unit)? = when {
                m == null -> null
                m.past -> m.result?.let { { ResultChip(it) } }
                else -> onSimular?.let { { SimulateChip(it) } }
            }
            // Out of sight when all is well. With no chip beside the buttons it takes its place, so the
            // answer lands at the same height.
            if (!head.quiet && head.said != null) ReadLine(head, if (chip == null) Modifier else Modifier.fillMaxWidth())
            chip?.invoke()
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    HideValues()
                    if (LocalRail.current) RoundButton(
                        R.drawable.ic_sheet_refresh, "Ler a planilha", head.onRefresh, named = true,
                        busy = "Lendo a planilha".takeIf { head.loading },
                    )
                }
            }
        }
        foot?.invoke()
    }
}

/** When the sheet was read, while reading, right after a read asked for, or when something is off. */
@Composable
private fun ReadLine(head: TopHead, modifier: Modifier) {
    val l = LocalLedger.current
    Row(modifier.padding(end = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (head.warn) Box(Modifier.size(8.dp).background(l.warn, CircleShape))
        Text(
            head.said ?: "",
            color = if (head.warn) l.warn else l.muted,
            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = if (head.warn) FontWeight.SemiBold else FontWeight.Medium),
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

/** The month's name between its arrows, in one glass pill. */
@Composable
private fun MonthPill(m: MonthItem, back: (() -> Unit)?, ahead: (() -> Unit)?) {
    Row(Modifier.background(LocalLedger.current.surface2, CircleShape), verticalAlignment = Alignment.CenterVertically) {
        MonthArrow(R.drawable.ic_chevron_left, "Mês anterior", back)
        Text(
            "${capitalize(monthName(m.month))} ${m.year}",
            style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
            textAlign = TextAlign.Center,
            maxLines = 1,
            modifier = Modifier.widthIn(min = with(LocalDensity.current) { 112.sp.toDp() }).semantics {
                heading()
                liveRegion = LiveRegionMode.Polite
            },
        )
        MonthArrow(R.drawable.ic_chevron_right, "Próximo mês", ahead)
    }
}

/** At the sheet's first and last month the arrow stays in place, quiet: nothing past it. */
@Composable
private fun MonthArrow(icon: Int, label: String, go: (() -> Unit)?) {
    val haptics = LocalHapticFeedback.current
    Box(
        Modifier.size(48.dp).clip(CircleShape)
            // Still focusable at the edge (said as off), so the keys stay on it, as the site's.
            .clickable(role = Role.Button) {
                if (go != null) {
                    haptics.performHapticFeedback(HapticFeedbackType.ContextClick)
                    go()
                }
            }
            .semantics {
                contentDescription = label
                if (go == null) disabled()
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            painterResource(icon), contentDescription = null, tint = LocalLedger.current.text,
            modifier = Modifier.size(18.dp).graphicsLayer { alpha = if (go == null) 0.4f else 1f },
        )
    }
}

/** The question the top answers: with how much the month ends, and whether it holds until then. */
@Composable
private fun Answer(m: MonthItem) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(MesText.topLabel(m), color = LocalLedger.current.muted, style = MaterialTheme.typography.bodyLarge)
        BigMoney(m.endSheet, inTop = true)
        m.state.below?.let {
            Text(
                MesText.belowText(m.year, m.month, it),
                style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold),
                modifier = Modifier.padding(top = 2.dp),
            )
        }
    }
}

/** What the colour says, spoken when the month or a new reading changes it. */
@Composable
private fun ToneNews(m: MonthItem?) {
    // A month with nothing to say (neutral) is a colour like the others, so the one after it is news.
    val tone = m?.state?.tone
    var was by remember { mutableStateOf(tone) }
    var said by remember { mutableStateOf("") }
    LaunchedEffect(m?.key, tone) {
        val words = if (m != null && was != null && tone != was) MesText.toneSaid(m.state.tone, m.past) else ""
        said = if (words.isEmpty()) "" else "${capitalize(monthName(m!!.month))}: $words"
        was = tone
    }
    if (said.isNotEmpty()) Box(Modifier.size(1.dp).semantics { liveRegion = LiveRegionMode.Polite; contentDescription = said })
}

@Composable
private fun ChipWords(icon: androidx.compose.ui.graphics.vector.ImageVector?, text: String, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    Row(
        modifier.heightIn(min = 36.dp).padding(start = 12.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        icon?.let { Icon(it, contentDescription = null, tint = l.text, modifier = Modifier.size(16.dp)) }
        Text(text, color = l.text, style = MaterialTheme.typography.labelLarge)
    }
}

/** The what-if, beside the balance it plays with: a chip 36 tall in a 48 target. */
@Composable
private fun SimulateChip(onClick: () -> Unit) {
    val touch = remember { MutableInteractionSource() }
    Box(
        Modifier.heightIn(min = 48.dp).clickable(role = Role.Button, interactionSource = touch, indication = null, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        ChipWords(
            SparkIcon, "Simular uma compra",
            Modifier.clip(CircleShape).background(LocalLedger.current.surface2).indication(touch, LocalIndication.current),
        )
    }
}

/** What a closed month did to the balance. */
@Composable
private fun ResultChip(result: Long) {
    ChipWords(
        if (result == 0L) null else if (result > 0) TrendUpIcon else TrendDownIcon,
        MesText.resultLabel(result, false) + if (result == 0L) "" else " ${money(abs(result))}",
        Modifier.background(LocalLedger.current.surface2, CircleShape),
    )
}

/**
 * How each month of the year ends (the site's YearBars): solid for what came, an outline for the
 * months ahead, which are only what the sheet already has. A tap opens the month. On a closed month
 * the bars live in the top, on the others in a card under it.
 */
@Composable
internal fun YearBars(months: List<MonthItem>, shown: MonthItem, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    Column(
        // In the top they follow the chip, a step further down.
        if (l.past.isSpecified) Modifier.padding(top = 6.dp) else Modifier,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Columns(
            items = months.map { x ->
                Bar(
                    key = x.key,
                    label = capitalize(monthName(x.month).take(1)),
                    value = x.endSheet,
                    description = "${capitalize(monthName(x.month))}: ${money(x.endSheet)}" + if (x.future) ", pela planilha" else "",
                    picked = x.key == shown.key,
                    faint = x.future,
                )
            },
            onSelect = onPick,
            height = 72.dp,
            thick = true,
            description = "Saldo no fim de cada mês de ${shown.year}",
        )
        if (months.any { it.future }) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(7.dp, 14.dp).border(1.5.dp, l.faint, RoundedCornerShape(4.dp)))
            Text(MesText.AHEAD, color = l.faint, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Normal))
        }
    }
}

/** A white glass shape in the place of what the reading brings, with the skeletons' shimmer. */
@Composable
private fun Shape(width: Dp, height: Dp) {
    val l = LocalLedger.current
    val shimmer = rememberInfiniteTransition(label = "mes-skeleton")
    val x by shimmer.animateFloat(-1f, 2f, infiniteRepeatable(tween(1600, easing = LinearEasing)), label = "x")
    val glow = Color.White.copy(alpha = 0.06f)
    Box(
        Modifier.widthIn(max = width).fillMaxWidth().height(height).clip(CircleShape).drawWithContent {
            drawRect(l.pill)
            drawRect(Brush.horizontalGradient(listOf(Color.Transparent, glow, Color.Transparent), startX = size.width * (x - 0.5f), endX = size.width * (x + 0.5f)))
        }.clearAndSetSemantics {},
    )
}

@Composable
private fun AnswerShape() {
    val density = LocalDensity.current
    val big = with(density) { topFigureSize().toDp() }
    val label = with(density) { 22.sp.toDp() }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.height(label), contentAlignment = Alignment.CenterStart) { Shape(144.dp, 14.dp) }
        Box(Modifier.height(big), contentAlignment = Alignment.CenterStart) { Shape(big * 3.6f, big * 0.75f) }
    }
}
