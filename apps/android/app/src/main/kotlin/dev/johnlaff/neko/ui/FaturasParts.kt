@file:OptIn(ExperimentalLayoutApi::class)

package dev.johnlaff.neko.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.LinearGradientShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.AlignmentLine
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.ui.Format.money
import kotlinx.coroutines.launch

/**
 * The site's Sheet (web/Sheet.tsx): what a tap opens over the page, a bottom sheet with its title
 * and Fechar, closed too by a swipe down, back or a tap outside.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Sheet(
    title: String,
    onClose: () -> Unit,
    /** What the sheet is about, in the title's place ([ItemHead]); the title still names the sheet. */
    item: (@Composable () -> Unit)? = null,
    /** The title is the name of the one thing the sheet is about, at the answer size (DESIGN.md). */
    named: Boolean = false,
    /** A few words on the title's line, before Fechar: "6 itens". */
    aside: String? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = state,
        containerColor = l.surface,
        contentColor = l.text,
        shape = RoundedCornerShape(topStart = Radii.sheet, topEnd = Radii.sheet),
        dragHandle = {
            Box(Modifier.padding(top = 10.dp, bottom = 4.dp).size(40.dp, 4.dp).background(l.borderInput.copy(alpha = 0.6f), CircleShape))
        },
        modifier = Modifier.semantics { paneTitle = title },
    ) {
        // The title stays while what is under it scrolls, so Fechar is always there.
        if (item == null) Row(
            Modifier.fillMaxWidth().padding(start = 20.dp, end = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                title,
                style = if (named) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            aside?.let { Text(it, color = l.muted, style = MaterialTheme.typography.bodyMedium) }
            Box(
                Modifier.size(48.dp).clip(CircleShape)
                    .clickable(role = Role.Button) { scope.launch { state.hide() }.invokeOnCompletion { onClose() } }
                    .semantics { contentDescription = "Fechar" },
                contentAlignment = Alignment.Center,
            ) {
                Box(Modifier.size(40.dp).background(l.surface2, CircleShape), contentAlignment = Alignment.Center) {
                    Icon(painterResource(R.drawable.ic_close), contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp))
                }
            }
        }
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().navigationBarsPadding()
                .padding(start = 20.dp, end = 20.dp, top = if (item == null) 12.dp else 0.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item?.invoke()
            content()
        }
    }
}

/** What a sheet is about, in its head (the site's ItemHead): icon, name and value, a line under the name. */
@Composable
internal fun ItemHead(description: String, name: String, meta: String, amount: Long, fallback: Int? = null) =
    ItemHead(name, meta, money(amount)) { Tile(description, name, fallback, size = 40) }

@Composable
internal fun ItemHead(name: String, meta: String, value: String, tile: @Composable () -> Unit) {
    val l = LocalLedger.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        tile()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            val style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            TwoEnds(
                first = { Text(name, style = style, modifier = Modifier.semantics { heading() }) },
                second = { Text(value, style = style) },
            )
            Text(meta, color = l.muted, style = MaterialTheme.typography.labelMedium)
        }
    }
}

/**
 * A page's name, read first when the page opens, as a new screen's would be (the site moves the
 * focus to its heading).
 */
@Composable
internal fun PageTitle(text: String, modifier: Modifier = Modifier, style: TextStyle = MaterialTheme.typography.headlineSmall) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        // Laid out on the next frame; a page that is gone by then lets it go.
        withFrameNanos { }
        runCatching { focus.requestFocus() }
    }
    Text(
        text,
        style = style,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier.focusRequester(focus).focusable().semantics { heading() },
    )
}

/**
 * What opened a page takes the focus back when the page closes, so TalkBack and the keyboard go on
 * from there, as on the site. Touch gives a row no focus of its own, so for this once it gets one.
 */
@Composable
internal fun Modifier.takesFocus(now: Boolean): Modifier {
    if (!now) return this
    val focus = remember { FocusRequester() }
    val touch = LocalInputModeManager.current.inputMode == InputMode.Touch
    LaunchedEffect(Unit) {
        withFrameNanos { }
        runCatching { focus.requestFocus() }
    }
    return focusRequester(focus).then(if (touch) Modifier.focusable() else Modifier)
}

/**
 * A wash from the top left corner to the bottom right, as the site's `linear-gradient(135deg)`: the
 * two ends sit where the corners meet it at a right angle, whatever the shape of the box.
 */
internal fun diagonal(colors: List<Color>, stops: List<Float>? = null) = object : ShaderBrush() {
    override fun createShader(size: Size): androidx.compose.ui.graphics.Shader {
        val reach = (size.width + size.height) / 4
        val half = Offset(reach, reach)
        val middle = Offset(size.width / 2, size.height / 2)
        return LinearGradientShader(middle - half, middle + half, colors, stops)
    }
}

/** What a purchase is about, on its tile: the kind's icon, else [fallback], else the store's first letter. */
@Composable
internal fun Tile(description: String, name: String, fallback: Int? = null, size: Int = 36) {
    val l = LocalLedger.current
    val icon = categoryIcon(description)
    val glyph = Modifier.size((size / 2).dp)
    Box(
        Modifier.size(size.dp).background(l.surface2, RoundedCornerShape(Radii.icon)).clearAndSetSemantics {},
        contentAlignment = Alignment.Center,
    ) {
        when {
            icon != null -> Icon(icon, contentDescription = null, tint = l.text, modifier = glyph)
            fallback != null -> Icon(painterResource(fallback), contentDescription = null, tint = l.text, modifier = glyph)
            else -> Text(initialOf(name), color = l.text, style = MaterialTheme.typography.labelMedium)
        }
    }
}

/** A page's row icon on its circle; [warn] asks for a look, with the colour on the icon only. */
@Composable
internal fun RoundIcon(icon: Int, warn: Boolean = false) = RoundIcon(painterResource(icon), warn)

@Composable
internal fun RoundIcon(icon: Painter, warn: Boolean = false, size: Int = 36) {
    val l = LocalLedger.current
    Box(Modifier.size(size.dp).background(if (warn) l.surface3 else l.surface2, CircleShape), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = if (warn) l.warn else l.text, modifier = Modifier.size((size / 2).dp))
    }
}

@Composable
internal fun Onward() {
    Icon(painterResource(R.drawable.ic_chevron_right), contentDescription = null, tint = LocalLedger.current.faint, modifier = Modifier.size(18.dp))
}

/** A row that opens a page or a sheet (the site's `.nav-row`): an icon, what it is, a line about it. */
@Composable
internal fun NavRow(
    title: String,
    sub: String,
    onClick: () -> Unit,
    chevron: Boolean = true,
    /** The room of a card of its own around it ([NavNotice]), so the press fills the card. */
    padding: PaddingValues = PaddingValues(vertical = 12.dp),
    modifier: Modifier = Modifier,
    /** Something waits for an answer in there: one word, with the amber dot; with no room it goes under. */
    ask: String? = null,
    icon: @Composable () -> Unit,
) {
    val l = LocalLedger.current
    Row(
        modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 64.dp).padding(padding),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        icon()
        WordsAndEnd(Modifier.weight(1f), ask?.let { { AskChip(it) } }) {
            Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
            Text(sub, color = l.muted, style = MaterialTheme.typography.labelMedium)
        }
        if (chevron) Onward()
    }
}

/** What asks for a look, under the figure it is about: a neutral card, the colour on its icon only. */
@Composable
internal fun NavNotice(title: String, sub: String, icon: Int = R.drawable.ic_alert, chevron: Boolean = true, onClick: () -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.panel)
    Box(Modifier.fillMaxWidth().clip(shape).background(l.surface).border(1.dp, l.border, shape)) {
        NavRow(title, sub, onClick, chevron, PaddingValues(horizontal = 18.dp, vertical = 14.dp)) { RoundIcon(icon, warn = true) }
    }
}

/** Rows on one card, a hairline between two from the text's column on (the site's `.rows.lead`, `.nav-rows`). */
@Composable
internal fun <T> RowsPanel(
    items: List<T>,
    id: (Int, T) -> Any,
    modifier: Modifier = Modifier,
    /** Where the hairline starts: after the row's icon. */
    lead: Dp = 48.dp,
    row: @Composable (T) -> Unit,
) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.panel)
    Column(modifier.fillMaxWidth().background(l.surface, shape).border(1.dp, l.border, shape).padding(horizontal = 18.dp, vertical = 4.dp)) {
        Rows(items, id, lead, row)
    }
}

/** The rows alone, for a sheet, whose own ground they sit on. */
@Composable
internal fun <T> Rows(items: List<T>, id: (Int, T) -> Any, lead: Dp = 48.dp, row: @Composable (T) -> Unit) {
    val l = LocalLedger.current
    Column {
        items.forEachIndexed { i, x ->
            key(id(i, x)) {
                if (i > 0) HorizontalDivider(Modifier.padding(start = lead), color = l.border)
                row(x)
            }
        }
    }
}

/**
 * What a row of Faturas holds, the same on every page (the site's RowBody): a tile, the name with
 * its value, and a quieter line under both. Each line breaks on its own, so a long note under the
 * value never takes the name's room. The chevron says the row opens something.
 */
@Composable
internal fun BuyRow(
    name: String,
    value: String,
    meta: String,
    onClick: (() -> Unit)? = null,
    /** What a tap does, for TalkBack: `de quem é`. */
    label: String? = null,
    /** Under the value: the owner's part, the last parcel, how much it went up. */
    valueMeta: (@Composable () -> Unit)? = null,
    /** The value in muted ink: it is someone else's. */
    quiet: Boolean = false,
    chevron: Boolean = onClick != null,
    /** No arrow, but its room: other rows of the list have one, and the values line up. */
    chevronRoom: Boolean = false,
    iconOnTop: Boolean = false,
    below: (@Composable () -> Unit)? = null,
    icon: @Composable () -> Unit,
) {
    val l = LocalLedger.current
    Row(
        Modifier.fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClickLabel = label, role = Role.Button, onClick = onClick) else Modifier.semantics(mergeDescendants = true) {})
            .heightIn(min = 64.dp).padding(vertical = 12.dp),
        verticalAlignment = if (iconOnTop) Alignment.Top else Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        icon()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            val strong = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold)
            TwoEnds(
                first = { Text(name, style = strong) },
                second = if (value.isEmpty()) null else ({ Text(value, color = if (quiet) l.muted else l.text, style = strong) }),
            )
            TwoEnds(
                first = { Text(meta, color = l.muted, style = MaterialTheme.typography.labelMedium) },
                second = valueMeta,
            )
            below?.invoke()
        }
        if (chevron) Onward() else if (chevronRoom) Spacer(Modifier.width(18.dp))
    }
}

/** A note under a row's value: `Sua parte R$ 40,00`, `Até fev/27`. */
@Composable
internal fun ValueNote(text: String) {
    Text(text, color = LocalLedger.current.muted, style = MaterialTheme.typography.labelMedium)
}

/**
 * Two things at the ends of one line, on the same baseline; where the first would get too little
 * room (large text), the second goes under it instead of squeezing it (the site's `.row-line`).
 */
@Composable
internal fun TwoEnds(
    modifier: Modifier = Modifier,
    /** The least room for the first, before the second goes under it. */
    room: TextUnit = 72.sp,
    first: @Composable () -> Unit,
    second: (@Composable () -> Unit)?,
) {
    val least = with(LocalDensity.current) { room.roundToPx() }
    Layout(contents = listOf(first, second ?: {}), modifier = modifier.fillMaxWidth()) { (a, b), c ->
        val loose = c.copy(minWidth = 0, minHeight = 0)
        val end = b.firstOrNull()?.measure(loose)
        val gap = 12.dp.roundToPx()
        val start = a.first()
        if (end == null) {
            val p = start.measure(loose)
            return@Layout layout(c.maxWidth, p.height) { p.place(0, 0) }
        }
        val left = c.maxWidth - end.width - gap
        val any = androidx.compose.ui.unit.Constraints.Infinity
        // Nor a word (an amount is one) cut in two: its longest is the least it takes.
        val under = left < maxOf(minOf(least, start.maxIntrinsicWidth(any)), start.minIntrinsicWidth(any))
        val p = start.measure(if (under) loose else loose.copy(maxWidth = left))
        if (under) return@Layout layout(c.maxWidth, p.height + end.height) {
            p.place(0, 0)
            end.place(0, p.height)
        }
        fun line(at: Int) = if (at == AlignmentLine.Unspecified) 0 else at
        val drop = line(p[FirstBaseline]) - line(end[FirstBaseline])
        val top = maxOf(0, -drop)
        val side = maxOf(0, drop)
        layout(c.maxWidth, maxOf(top + p.height, side + end.height)) {
            p.place(0, top)
            end.place(c.maxWidth - end.width, side)
        }
    }
}

/** What a page answers first (the site's `.page-figure`): its question in muted words, the figure under it. */
@Composable
internal fun PageFigure(question: String, cents: Long, secondary: Boolean = true) {
    Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(question, color = LocalLedger.current.muted, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.semantics { heading() })
        BigMoney(cents, secondary = secondary)
    }
}

/** A list's name over it, on the page itself (the site's `.section-head`). */
@Composable
internal fun SectionHead(title: String, note: String? = null) {
    FlowRow(
        Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        itemVerticalAlignment = Alignment.Bottom,
    ) {
        Text(
            title,
            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
            modifier = Modifier.padding(end = 12.dp).semantics { heading() },
        )
        note?.let { Text(it, color = LocalLedger.current.muted, style = MaterialTheme.typography.labelMedium) }
    }
}

/** Whose part, and how much. */
internal data class Part(val label: String, val amount: Long)

/**
 * The owner's part and each other person's, as one bar with its key under it (the site's SplitBar):
 * his in ink, theirs in the person's teal. The key says the amounts, so the bar is only for the eye.
 */
@Composable
internal fun SplitBar(mine: Part, theirs: List<Part>) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().height(8.dp).clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            val bar = RoundedCornerShape(4.dp)
            if (mine.amount > 0) Box(Modifier.weight(mine.amount.toFloat()).widthIn(min = 4.dp).height(8.dp).background(l.text, bar))
            theirs.filter { it.amount > 0 }.forEach { t ->
                Box(Modifier.weight(t.amount.toFloat()).widthIn(min = 4.dp).height(8.dp).background(l.person, bar))
            }
        }
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            KeyDot(l.text, "${mine.label}: ${money(mine.amount)}", Modifier.padding(end = 16.dp))
            theirs.forEachIndexed { i, t ->
                KeyDot(l.person, "${t.label}: ${money(t.amount)}", if (i < theirs.lastIndex) Modifier.padding(end = 16.dp) else Modifier)
            }
        }
    }
}

/** A sample of what a colour means, beside its words (the site's `.split-key`). */
@Composable
private fun KeyDot(color: Color, text: String, modifier: Modifier) {
    val l = LocalLedger.current
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(8.dp).background(color, CircleShape))
        Text(text, color = l.text, style = MaterialTheme.typography.labelMedium)
    }
}

internal data class Segment<K>(val key: K, val label: String, val icon: (@Composable () -> Unit)? = null)

/**
 * One of two or three answers side by side on a track, the picked one filled in ink (the site's
 * Segments): whose the parcels are, whose a purchase is, when a person's part enters. What has no
 * room on the line goes to the next one, whole.
 */
@Composable
internal fun <K> Segments(
    legend: String,
    options: List<Segment<K>>,
    value: K,
    onChange: (K) -> Unit,
    /** The legend is the heading on screen, not only for TalkBack. */
    headed: Boolean = false,
    /** On a sheet's own ground, where the quiet track shows on both pages. */
    onSheet: Boolean = false,
) {
    val l = LocalLedger.current
    val haptics = LocalHapticFeedback.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (headed) Text(
            legend,
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = if (onSheet) 0.dp else 4.dp).semantics { heading() },
        )
        // On the light page a quiet grey fades into it: there the track is a card's white with its hairline.
        val shape = RoundedCornerShape(26.dp)
        val track = if (!onSheet && l.bg.luminance() > 0.5f) Modifier.background(l.surface, shape).border(1.dp, l.border, shape)
        else Modifier.background(l.surface2, shape)
        BoxWithConstraints(Modifier.fillMaxWidth().then(track).padding(4.dp)) {
            val measure = rememberTextMeasurer()
            val style = MaterialTheme.typography.labelLarge
            // As wide as its words at least: what has no room goes to the next line, never cut.
            val least = options.map { o ->
                val words = with(LocalDensity.current) { measure.measure(o.label, style, softWrap = false, maxLines = 1).size.width.toDp() }
                words + (if (o.icon != null) 52 else 24).dp + 1.dp
            }
            // Alike while the longest fits an equal share; past that, each by its words.
            val room = maxWidth - 4.dp * (options.size - 1)
            val alike = least.max() * options.size <= room || least.fold(0.dp, Dp::plus) > room
            FlowRow(
                Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = legend },
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                options.forEachIndexed { i, o ->
                    val on = o.key == value
                    val ease = tween<Color>(160, easing = LinearOutSlowInEasing)
                    val ground by animateColorAsState(if (on) l.text else l.text.copy(alpha = 0f), ease, label = "segment")
                    val ink by animateColorAsState(if (on) l.bg else l.muted, ease, label = "ink")
                    Row(
                        Modifier.weight(if (alike) 1f else least[i].value).widthIn(min = least[i]).clip(RoundedCornerShape(22.dp)).background(ground)
                            .selectable(on, role = Role.RadioButton) {
                                if (!on) {
                                    haptics.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
                                    onChange(o.key)
                                }
                            }
                            .heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    ) {
                        o.icon?.invoke()
                        Text(
                            o.label,
                            color = ink,
                            style = style,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            softWrap = false,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

/** A save that failed, with the way to send it again beside the words (the site's "Tentar de novo"). */
@Composable
internal fun FailedRetry(text: String, onRetry: () -> Unit) {
    val l = LocalLedger.current
    FlowRow(
        verticalArrangement = Arrangement.Center,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Failed(text)
        TextAction("Tentar de novo", onRetry, color = l.text)
    }
}
