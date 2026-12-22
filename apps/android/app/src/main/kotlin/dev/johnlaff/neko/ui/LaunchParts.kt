package dev.johnlaff.neko.ui

import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.FlowRowScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.QueueLine
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.signed

/* The pieces every card of Para lançar is made of (specs/005-lancamentos, as web/lancar/parts.tsx). */

/** The sizes of a card of Para lançar, each on its line height with the leading kept, as the site draws them. */
internal object LaunchType {
    private fun style(size: Float, line: Float, weight: FontWeight = FontWeight.Normal) = TextStyle(
        fontFamily = Geist, fontWeight = weight, fontSize = size.sp, lineHeight = line.sp, fontFeatureSettings = "tnum",
        lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None),
    )

    /** The card's own name, over [sub]. */
    val title = style(16f, 21f, FontWeight.SemiBold)
    /** A row's name and its value. */
    val name = style(15f, 19.5f, FontWeight.SemiBold)
    val sub = style(13f, 18f)
    val note = style(14f, 21f)
    val action = style(14f, 21f, FontWeight.SemiBold)
    val answer = style(15f, 20f, FontWeight.SemiBold)
    val amount = style(19f, 25f, FontWeight.SemiBold).copy(letterSpacing = (-0.01).em)
}

/**
 * A row's words and, at its right edge, its value or its action. That one goes under the words with
 * text at 150% or more, and whenever it would leave a word of theirs broken in two.
 */
@Composable
internal fun WordsAndEnd(
    modifier: Modifier,
    end: (@Composable () -> Unit)?,
    /** Under the words it stays at the row's end, as a switch or a choice does in Ajustes. */
    atEnd: Boolean = false,
    words: @Composable ColumnScope.() -> Unit,
) {
    val large = LocalDensity.current.fontScale >= 1.5f
    Layout(
        {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp), content = words)
            if (end != null) Box { end() }
        },
        modifier,
    ) { parts, c ->
        val free = c.copy(minWidth = 0, minHeight = 0)
        val edge = parts.getOrNull(1)?.measure(free)
        val room = c.maxWidth - if (edge != null) edge.width + 12.dp.roundToPx() else 0
        val beside = edge == null || (!large && parts[0].minIntrinsicWidth(c.maxHeight) <= room)
        val text = parts[0].measure(free.copy(maxWidth = if (beside) room.coerceAtLeast(0) else c.maxWidth))
        val under = if (beside) 0 else text.height + 2.dp.roundToPx()
        val height = maxOf(text.height, under + (edge?.height ?: 0))
        layout(c.maxWidth, height) {
            text.place(0, if (beside) (height - text.height) / 2 else 0)
            edge?.place(if (beside || atEnd) c.maxWidth - edge.width else 0, if (beside) (height - edge.height) / 2 else under)
        }
    }
}

/** A hairline between two rows of a card. */
@Composable
internal fun Hairline(modifier: Modifier = Modifier) =
    Box(modifier.fillMaxWidth().height(1.dp).background(LocalLedger.current.border))

@Composable
internal fun Tile(size: Dp, ground: Color, shape: Shape, content: @Composable BoxScope.() -> Unit) =
    Box(Modifier.size(size).background(ground, shape), contentAlignment = Alignment.Center, content = content)

/** A tile's corners: 14 on a card's head, 11 on a row's smaller one. */
private fun corners(big: Boolean) = RoundedCornerShape(if (big) Radii.icon else 11.dp)

/** An icon on the neutral tile: 44 on a card's head, 32 on a row. */
@Composable
internal fun IconTile(icon: Painter, big: Boolean) {
    val l = LocalLedger.current
    Tile(if (big) 44.dp else 32.dp, l.surface2, corners(big)) {
        Icon(icon, contentDescription = null, tint = if (big) l.muted else l.text, modifier = Modifier.size(if (big) 20.dp else 16.dp))
    }
}

/** A bank's or a card's logo; two letters for one Neko does not know. */
@Composable
internal fun BankTile(name: String, big: Boolean) {
    val l = LocalLedger.current
    val bank = institutionOf(name)
    val size = if (big) 44.dp else 32.dp
    if (bank != null) Tile(size, Color(bank.bg), corners(big)) {
        Icon(painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(if (big) 26.dp else 20.dp))
    } else Tile(size, l.surface2, corners(big)) {
        Text(monogram(name), Modifier.clearAndSetSemantics {}, color = l.muted, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold))
    }
}

/** A row's mark: the bank's logo when Neko knows it, otherwise what the row is about. */
@Composable
internal fun RowTile(brand: String?, title: String, fallback: Painter, big: Boolean = false) {
    if (brand != null && institutionOf(brand) != null) BankTile(brand, big)
    else IconTile(categoryIcon(title)?.let { rememberVectorPainter(it) } ?: fallback, big)
}

/**
 * Whose the item is: Mia's round mark, the bank's logo, two letters for a card of a bank Neko does
 * not know, and otherwise the icon of what it is about.
 */
@Composable
internal fun ItemMark(item: QueueItem, big: Boolean) {
    val icon = when (item.kind) {
        "diario" -> rememberVectorPainter(PixIcon)
        "previsto" -> rememberVectorPainter(TodayIcon)
        "entrada", "resgate" -> painterResource(R.drawable.ic_income)
        "conta-propria", "guardar" -> painterResource(R.drawable.ic_repeat)
        else -> painterResource(R.drawable.ic_receipt)
    }
    when {
        item.key.startsWith("mia:") -> Tile(if (big) 44.dp else 32.dp, LocalLedger.current.surface3, CircleShape) { MiaMark(if (big) 28.dp else 20.dp) }
        item.kind == "cartao" -> BankTile(item.brand ?: item.title, big)
        item.kind == "previsto" -> IconTile(icon, big)
        else -> RowTile(item.brand, item.title, icon, big)
    }
}

/** The card's head: the mark, the name over what it is and when, and at the right edge the value or the menu. */
@Composable
internal fun ItemHead(
    mark: @Composable () -> Unit,
    title: String,
    sub: String,
    modifier: Modifier = Modifier,
    amount: (@Composable () -> Unit)? = null,
    menu: (@Composable () -> Unit)? = null,
) {
    val l = LocalLedger.current
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        mark()
        WordsAndEnd(Modifier.weight(1f), amount) {
            Text(title, color = l.text, style = LaunchType.title)
            if (sub.isNotEmpty()) Text(sub, color = l.muted, style = LaunchType.sub)
        }
        menu?.invoke()
    }
}

/** A row of a list: the mark, the name over what it is, and at the right edge its value or its action. */
@Composable
internal fun ListLine(
    mark: @Composable () -> Unit,
    title: String,
    sub: String,
    modifier: Modifier = Modifier,
    /** Under the row, from the name on. */
    note: String? = null,
    end: (@Composable () -> Unit)? = null,
) {
    val l = LocalLedger.current
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            mark()
            WordsAndEnd(Modifier.weight(1f), end) {
                Text(title, color = l.text, style = LaunchType.name)
                if (sub.isNotEmpty()) Text(sub, color = l.muted, style = LaunchType.sub)
            }
        }
        if (note != null) Text(note, Modifier.padding(start = NAME_START), color = l.muted, style = LaunchType.sub)
    }
}

/** Where the names of a list start, past its 32 marks: what sums the list up starts there too. */
internal val NAME_START = 44.dp

/** "+R$ 150,00" in green for money that comes in, the value alone for the rest (web ItemAmount). */
@Composable
internal fun ItemAmount(item: QueueItem) {
    val l = LocalLedger.current
    val amount = item.amount?.takeIf { it != 0L } ?: return
    val into = item.kind == "entrada" || item.kind == "resgate"
    Text(if (into) signed(amount, '+') else money(amount), color = if (into) l.pos else l.text, style = LaunchType.amount, maxLines = 1)
}

/**
 * A name and its value on one line, the value at the right edge. With no room for both, the value
 * goes under the name, whole (web .q-box). Said as one sentence.
 */
@Composable
internal fun ValueRow(name: String, said: String, nameColor: Color, style: TextStyle, modifier: Modifier = Modifier, value: @Composable () -> Unit) {
    Layout(
        {
            Text(name, color = nameColor, style = style)
            value()
        },
        modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "$name, $said" },
    ) { (label, figure), c ->
        val gap = 8.dp.roundToPx()
        val v = figure.measure(c.copy(minWidth = 0, minHeight = 0))
        val beside = label.maxIntrinsicWidth(c.maxHeight) + gap + v.width <= c.maxWidth
        val n = label.measure(c.copy(minWidth = 0, minHeight = 0))
        if (beside) {
            val base = maxOf(n[FirstBaseline], v[FirstBaseline])
            val nameAt = base - n[FirstBaseline]
            val valueAt = base - v[FirstBaseline]
            layout(c.maxWidth, maxOf(nameAt + n.height, valueAt + v.height)) {
                n.place(0, nameAt)
                v.place(c.maxWidth - v.width, valueAt)
            }
        } else layout(c.maxWidth, n.height + 2.dp.roundToPx() + v.height) {
            n.place(0, 0)
            v.place(c.maxWidth - v.width, n.height + 2.dp.roundToPx())
        }
    }
}

/** A small phone: the box takes a size down, so a bill of thousands still fits on one line. */
@Composable
internal fun boxStyle(): TextStyle = if (narrow()) LaunchType.sub else LaunchType.note

@Composable
private fun narrow() = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() } <= 376.dp

/** The quiet box inside a card: what goes to the sheet, or the two balances. */
@Composable
internal fun QuietBox(modifier: Modifier = Modifier, vertical: Dp = 12.dp, spacing: Dp = 8.dp, content: @Composable () -> Unit) = Column(
    modifier.fillMaxWidth().background(LocalLedger.current.surface2, RoundedCornerShape(Radii.inner))
        .padding(horizontal = if (narrow()) 12.dp else 14.dp, vertical = vertical),
    verticalArrangement = Arrangement.spacedBy(spacing),
) { content() }

/** Before → after, with "—" where there is no value yet and why (`gap`); "vai para" for a screen reader. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Change(line: QueueLine, name: String, nameColor: Color, gap: String?) {
    val l = LocalLedger.current
    val style = boxStyle()
    val before = line.before?.let(::money)
    val after = when {
        gap != null -> "—"
        line.before == null -> signed(line.after, if (line.after < 0) '−' else '+')
        else -> money(line.after)
    }
    val end = gap ?: after
    ValueRow(name, if (before == null) end else "$before vai para $end", nameColor, style) {
        // The pair keeps to one line; only text past its whole width breaks it at the arrow.
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(if (narrow()) 4.dp else 6.dp, Alignment.End),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            if (before != null) {
                Text(before, color = l.muted, style = style, maxLines = 1)
                Icon(ArrowIcon, contentDescription = null, tint = l.faint, modifier = Modifier.size(14.dp))
            }
            Text(after, color = l.text, style = style.copy(fontWeight = FontWeight.SemiBold), maxLines = 1)
        }
    }
}

/** Lines in sight in the box; past them, behind a tap (a purchase in many parcels). */
private const val LINES_SHOWN = 3

/**
 * What Lançar writes: "Saída de 12 nov  R$ 2.838,07 → R$ 3.259,11". One line is the whole box; more
 * than one of the same day share its heading, and lines of several days each say their own.
 */
@Composable
internal fun ChangeBox(
    lines: List<QueueLine>,
    modifier: Modifier = Modifier,
    /** No value to show yet, said aloud ("falta o valor"): the lines tell where it goes, and what is there now. */
    gap: String? = null,
) {
    val l = LocalLedger.current
    val first = lines.firstOrNull() ?: return
    if (lines.size == 1) {
        QuietBox(modifier) { Change(first, first.label, l.muted, gap) }
        return
    }
    // The Economia and many days in one line have no day to share.
    val oneDay = first.day != null && lines.all { it.day == first.day }
    val rest = if (lines.size > LINES_SHOWN + 1) lines.drop(LINES_SHOWN) else emptyList()
    var open by rememberSaveable { mutableStateOf(false) }
    val row = @Composable { line: QueueLine -> Change(line, if (oneDay) line.what else line.label, l.text, gap) }
    QuietBox(modifier) {
        Text(if (oneDay) "Na planilha, em ${first.day}" else "Na planilha", color = l.muted, style = boxStyle())
        lines.dropLast(rest.size).forEach { row(it) }
        if (rest.isNotEmpty()) Column {
            Box(Modifier.trim(top = 10.dp, bottom = 10.dp)) {
                TextAction("Mais ${rest.size} linhas", { open = !open }, open = open, style = boxStyle().copy(fontWeight = FontWeight.SemiBold))
            }
            Reveal(open) { Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { rest.forEach { row(it) } } }
        }
    }
}

/**
 * The answers of a card: side by side while each keeps its words whole, and what does not fit goes
 * to a row of its own (web .q-actions).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Answers(modifier: Modifier = Modifier, content: @Composable FlowRowScope.() -> Unit) = FlowRow(
    modifier.fillMaxWidth(),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp),
    itemVerticalAlignment = Alignment.CenterVertically,
    content = content,
)

/**
 * One answer: a 48 pill, filled in ink for the one the card leads to, quiet for the rest (web
 * button, .soft). Busy, it says so with its words and takes no tap, but keeps the focus.
 */
@Composable
internal fun Answer(
    text: String,
    modifier: Modifier = Modifier,
    filled: Boolean = false,
    enabled: Boolean = true,
    busy: Boolean = false,
    /** A step above the quiet ones, on a card where they would be the only thing (web .q-stalled). */
    raised: Boolean = false,
    icon: ImageVector? = null,
    /** What it answers, read after its words: "Lançar R$ 42,50, Feira do Bairro". */
    about: String? = null,
    onClick: () -> Unit,
) {
    val l = LocalLedger.current
    val ground = if (filled) l.text else if (raised) l.surface3 else l.surface2
    val ink = if (filled) l.bg else l.text
    // Two of these stay on one line on a small phone too.
    val tight = raised && narrow()
    Button(
        onClick = { if (!busy) onClick() },
        modifier = modifier.heightIn(min = 48.dp).semantics {
            if (about != null) contentDescription = "$text, $about"
            if (busy) disabled()
        },
        enabled = enabled,
        shape = CircleShape,
        contentPadding = PaddingValues(horizontal = if (tight) 10.dp else 14.dp, vertical = 6.dp),
        // Dimmed when off, as the site's disabled buttons.
        colors = ButtonDefaults.buttonColors(ground, ink, ground.copy(alpha = 0.5f), ink.copy(alpha = if (filled) 1f else 0.5f)),
    ) {
        if (busy) Spinner(ink, Modifier.padding(end = 8.dp))
        else if (icon != null) Icon(icon, contentDescription = null, modifier = Modifier.padding(end = 8.dp).size(18.dp))
        Text(text, color = if (enabled || filled) ink else ink.copy(alpha = 0.5f), style = if (tight) LaunchType.action else LaunchType.answer, textAlign = TextAlign.Center)
    }
}

/** The turning mark inside a button while its answer is on the way. */
@Composable
internal fun Spinner(color: Color, modifier: Modifier = Modifier) =
    CircularProgressIndicator(modifier.size(14.dp), color = color, strokeWidth = 2.dp)

/** "···": what else can be done with the item, in a small list. */
@Composable
internal fun MoreMenu(about: String, enabled: Boolean, content: @Composable (close: () -> Unit) -> Unit) =
    IconMenu(MoreIcon, "Mais opções, $about", enabled, content = content)

/** A round button that opens a small list; [onPage], outside a card, it stands on the page's quiet tile. */
@Composable
internal fun IconMenu(
    icon: ImageVector,
    label: String,
    enabled: Boolean,
    size: Dp = 48.dp,
    onPage: Boolean = false,
    content: @Composable (close: () -> Unit) -> Unit,
) {
    val l = LocalLedger.current
    var open by remember { mutableStateOf(false) }
    Box {
        Box(
            Modifier.size(size).graphicsLayer { alpha = if (enabled) 1f else 0.5f }.clip(CircleShape)
                .then(if (onPage) Modifier.quietTile(CircleShape) else Modifier.background(l.surface2))
                .clickable(enabled = enabled, role = Role.Button) { open = !open }
                .semantics {
                    contentDescription = label
                    stateDescription = if (open) "Aberto" else "Fechado"
                },
            contentAlignment = Alignment.Center,
        ) { Icon(icon, contentDescription = null, tint = l.text, modifier = Modifier.size(if (onPage) 22.dp else 20.dp)) }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            modifier = Modifier.widthIn(min = 176.dp),
            shape = RoundedCornerShape(Radii.inner),
            containerColor = l.surface2,
            tonalElevation = 0.dp,
            shadowElevation = 8.dp,
            border = BorderStroke(1.dp, l.surface3),
        ) { content { open = false } }
    }
}

/** Ignorar and the day in the sheet, behind "···". */
@Composable
internal fun More(about: String, url: String?, enabled: Boolean, onIgnore: () -> Unit) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val style = LaunchType.answer.copy(fontWeight = FontWeight.Medium)
    MoreMenu(about, enabled) { close ->
        if (url != null) DropdownMenuItem(
            text = { Text("Ver o dia na planilha", color = l.text, style = style) },
            trailingIcon = { Icon(ExternalIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(16.dp)) },
            onClick = { close(); context.open(url) },
        )
        DropdownMenuItem(text = { Text("Ignorar", color = l.text, style = style) }, onClick = { close(); onIgnore() })
    }
}

/** One pick of a few, 36 drawn in a finger's 48: an outline, and the picked one filled in ink (web .q-chips). */
@Composable
internal fun LaunchChip(
    text: String,
    on: Boolean,
    icon: (@Composable (Color) -> Unit)? = null,
    /** Before the icon: a card's logo sits closer to the edge. */
    start: Dp = 14.dp,
    onClick: () -> Unit,
) {
    val l = LocalLedger.current
    val haptics = LocalHapticFeedback.current
    val ease = tween<Color>(160, easing = LinearOutSlowInEasing)
    val ink by animateColorAsState(if (on) l.bg else l.text, ease, label = "ink")
    val ground by animateColorAsState(if (on) l.text else l.text.copy(alpha = 0f), ease, label = "ground")
    Row(
        Modifier.minimumInteractiveComponentSize()
            .clip(CircleShape)
            .background(ground)
            .border(1.dp, if (on) l.text else l.borderInput, CircleShape)
            .selectable(on, role = Role.RadioButton) {
                if (!on) haptics.performHapticFeedback(HapticFeedbackType.SegmentFrequentTick)
                onClick()
            }
            .heightIn(min = 36.dp)
            .padding(start = start, end = 14.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        icon?.invoke(ink)
        Text(text, color = ink, style = LaunchType.action)
    }
}

/** A line of chips, one pick in it: read as one group named by `name`. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Chips(name: String, content: @Composable FlowRowScope.() -> Unit) = FlowRow(
    // Each chip's 48 already leaves the rows apart: the group gives back what it adds at its edges.
    Modifier.fillMaxWidth().trim(top = 6.dp, bottom = 6.dp).selectableGroup().semantics { contentDescription = name },
    horizontalArrangement = Arrangement.spacedBy(8.dp),
    content = content,
)
