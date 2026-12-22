package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchColors
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.ui.Format.fromCents
import dev.johnlaff.neko.ui.Format.toCents
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/* What Ajustes' pages are made of (web/ajustes/parts.tsx, AmountSheet.tsx). */

internal const val NOT_SAVED = "Não salvou. Tente de novo"

/** Sends one change and says how it went: null once saved, else why not. */
internal typealias Send<T> = (T, (Throwable?) -> Unit) -> Unit

/** A change on its way: its control shows what was asked, and a failure is said in its place. */
@Stable
internal class Change<T : Any>(private val send: Send<T>) {
    /** What was asked, while it is on its way. */
    var asked by mutableStateOf<T?>(null)
        private set
    var failed by mutableStateOf<Throwable?>(null)
        private set
    val busy get() = asked != null

    /** The page is gone: the change goes on, and what would follow it on screen does not. */
    internal var left = false

    fun run(value: T, done: () -> Unit = {}) {
        if (busy) return
        failed = null
        asked = value
        send(value) { e ->
            asked = null
            failed = e
            if (e == null && !left) done()
        }
    }
}

@Composable
internal fun <T : Any> rememberChange(send: Send<T>): Change<T> {
    val now by rememberUpdatedState(send)
    val change = remember { Change<T> { v, after -> now(v, after) } }
    DisposableEffect(change) { onDispose { change.left = true } }
    return change
}

/** One field of a settings change: `patch("moments", true)`; null takes the owner's own value off. */
internal fun patch(field: String, value: Any?) = JsonObject(mapOf(field to jsonOf(value)))

private fun jsonOf(value: Any?): JsonElement = when (value) {
    null -> JsonNull
    is JsonElement -> value
    is Boolean -> JsonPrimitive(value)
    is Number -> JsonPrimitive(value)
    else -> JsonPrimitive(value.toString())
}

/** What each part of Ajustes wears on its icon, so the list is found by colour as well as by name. */
internal enum class Tint { Jade, Amber, Purple, Blue, Neutral }

@Composable
internal fun SetTile(icon: ImageVector, tint: Tint) {
    val l = LocalLedger.current
    val ink = when (tint) {
        Tint.Jade -> l.accent
        Tint.Amber -> l.warn
        Tint.Purple -> l.tintPurple
        Tint.Blue -> l.tintBlue
        Tint.Neutral -> l.muted
    }
    Box(Modifier.size(38.dp).background(ink.copy(alpha = 0.18f), RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = ink, modifier = Modifier.size(20.dp))
    }
}

/** A thing in a list (a device, an account), not a part of Ajustes: its icon on the quiet tile. */
@Composable
internal fun PlainTile(icon: ImageVector) {
    val l = LocalLedger.current
    Box(Modifier.size(32.dp).background(l.surface2, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = l.text, modifier = Modifier.size(17.dp))
    }
}

/** The widest a page of settings gets: where a line still reads in one glance. */
private val PAGE_WIDTH = 544.dp

/** A page's one column, on any window. */
internal fun Panels.page(content: @Composable ColumnScope.() -> Unit) = item {
    Column(Modifier.widthIn(max = PAGE_WIDTH).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
}

/** Rows under a small title, and a line under them. */
@Composable
internal fun SetGroup(title: String, note: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        GroupTitle(title)
        content()
        note?.let { Footnote(it) }
    }
}

@Composable
internal fun GroupTitle(title: String) = Text(
    title,
    color = LocalLedger.current.muted,
    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
    modifier = Modifier.padding(horizontal = 4.dp).semantics { heading() },
)

@Composable
internal fun Footnote(text: String) =
    Text(text, color = LocalLedger.current.muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 4.dp))

/** Under a control: what it means, or what is wrong with it, said when it changes. */
@Composable
internal fun Hint(text: String, bad: Boolean = false, modifier: Modifier = Modifier.padding(horizontal = 4.dp)) = Text(
    text,
    color = if (bad) LocalLedger.current.neg else LocalLedger.current.muted,
    style = MaterialTheme.typography.bodySmall,
    modifier = modifier.semantics { liveRegion = if (bad) LiveRegionMode.Assertive else LiveRegionMode.Polite },
)

/** A card of rows, a hairline between two. A null row is one that does not show now. */
@Composable
internal fun SetRows(vararg rows: (@Composable () -> Unit)?) {
    val l = LocalLedger.current
    Panel(padding = PaddingValues(horizontal = 18.dp, vertical = 4.dp), gap = 0.dp) {
        rows.filterNotNull().forEachIndexed { i, row ->
            if (i > 0) HorizontalDivider(color = l.border)
            row()
        }
    }
}

internal fun rowIf(shows: Boolean, row: @Composable () -> Unit): (@Composable () -> Unit)? = row.takeIf { shows }

/**
 * On its way: said as off, but still enabled, so the keyboard stays on it. What it does ignores a
 * press meanwhile ([Change.run]).
 */
private fun Modifier.waiting(busy: Boolean) = if (busy) semantics { disabled() } else this

/** A row with its control at the end. A failure takes the place of the line about it. */
@Composable
internal fun SetLine(
    title: String,
    sub: String?,
    modifier: Modifier = Modifier,
    error: String? = null,
    lead: (@Composable () -> Unit)? = null,
    /** The line changes with what was just pressed: said when it does. */
    spoken: Boolean = false,
    /** Its title names what the rows under it are about. */
    heads: Boolean = false,
    end: (@Composable () -> Unit)?,
) {
    val l = LocalLedger.current
    Row(
        modifier.fillMaxWidth().heightIn(min = 64.dp).padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        lead?.invoke()
        WordsAndEnd(Modifier.weight(1f), end, atEnd = true) {
            Text(
                title, if (heads) Modifier.semantics { heading() } else Modifier,
                style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold,
            )
            (error ?: sub)?.let {
                Text(
                    it,
                    color = if (error != null) l.neg else l.muted,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = if (error != null) Modifier.semantics { liveRegion = LiveRegionMode.Assertive }
                    else if (spoken) Modifier.semantics { liveRegion = LiveRegionMode.Polite } else Modifier,
                )
            }
        }
    }
}

/** On or off, saved as it is pressed. The whole row presses it, and TalkBack reads its words with the state. */
@Composable
internal fun SwitchLine(
    title: String,
    sub: String?,
    on: Boolean,
    onChange: (Boolean) -> Unit,
    enabled: Boolean = true,
    busy: Boolean = false,
    error: String? = null,
    lead: (@Composable () -> Unit)? = null,
) {
    val change = toggled(onChange)
    SetLine(
        title, sub,
        Modifier.waiting(busy).toggleable(on, enabled = enabled, role = Role.Switch) { if (!busy) change(it) },
        error, lead,
    ) { Switch(checked = on, onCheckedChange = null, enabled = enabled && !busy, colors = switchColors()) }
}

/** A switch's change with the system's on/off tick, as Android's own settings do. */
@Composable
internal fun toggled(onChange: (Boolean) -> Unit): (Boolean) -> Unit {
    val haptics = LocalHapticFeedback.current
    return { on ->
        haptics.performHapticFeedback(if (on) HapticFeedbackType.ToggleOn else HapticFeedbackType.ToggleOff)
        onChange(on)
    }
}

/** One switch look on every row, as the site's: on is jade, off a small muted thumb on a soft track. */
@Composable
internal fun switchColors(): SwitchColors {
    val l = LocalLedger.current
    return SwitchDefaults.colors(
        checkedTrackColor = l.accent,
        checkedThumbColor = Color.White,
        uncheckedTrackColor = l.surface2,
        uncheckedThumbColor = l.muted,
        uncheckedBorderColor = l.borderInput,
        // Waiting for its answer it keeps the look of what was asked, only quieter.
        disabledCheckedTrackColor = l.accent.copy(alpha = 0.5f),
        disabledCheckedThumbColor = Color.White,
        disabledUncheckedTrackColor = l.surface2,
        disabledUncheckedThumbColor = l.faint,
        disabledUncheckedBorderColor = l.border,
    )
}

/** What a row does at its end: "Trocar", "Sair". [about] says of what, for TalkBack. */
@Composable
internal fun SetAction(text: String, about: String = text, enabled: Boolean = true, busy: Boolean = false, onClick: () -> Unit) {
    val l = LocalLedger.current
    TextAction(
        text, { if (!busy) onClick() }, color = if (enabled && !busy) l.text else l.muted, enabled = enabled,
        modifier = Modifier.waiting(busy).semantics { contentDescription = about },
    )
}

/** A choice at the end of its row: its value and a small arrow, the list in a menu behind. */
@Composable
internal fun <T> SelectMenu(
    value: T,
    options: List<Pair<T, String>>,
    /** What is chosen, for TalkBack, which reads the value after it. */
    about: String,
    busy: Boolean = false,
    /** The value's words when it is none of the options: "Escolher". */
    empty: String = "",
    onPick: (T) -> Unit,
) {
    val l = LocalLedger.current
    var open by remember { mutableStateOf(false) }
    val shown = options.firstOrNull { it.first == value }?.second ?: empty
    Box {
        Row(
            Modifier.waiting(busy).clip(RoundedCornerShape(8.dp)).clickable { open = !busy }
                .semantics {
                    role = Role.DropdownList
                    contentDescription = "$about: $shown"
                }
                .heightIn(min = 48.dp).padding(start = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                shown, Modifier.widthIn(max = 172.dp), color = if (busy) l.muted else l.text, style = MaterialTheme.typography.labelLarge,
                textAlign = TextAlign.End, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
            Icon(painterResource(R.drawable.ic_chevron_down), contentDescription = null, tint = l.text, modifier = Modifier.size(16.dp))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }, containerColor = l.surface2) {
            options.forEach { (k, words) ->
                DropdownMenuItem(
                    text = { Text(words, fontWeight = if (k == value) FontWeight.SemiBold else null) },
                    trailingIcon = if (k == value) ({ Icon(CheckIcon, contentDescription = "Escolhido", tint = l.text, modifier = Modifier.size(18.dp)) }) else null,
                    onClick = {
                        open = false
                        if (k != value) onPick(k)
                    },
                )
            }
        }
    }
}

/** A word that waits for an answer, with its amber dot. */
@Composable
internal fun AskChip(text: String) {
    val l = LocalLedger.current
    Row(
        Modifier.background(l.surface2, CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(7.dp).background(l.warn, CircleShape))
        Text(text, color = l.text, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Medium), maxLines = 1, softWrap = false)
    }
}

/** A fact about the choices around it, with the way to what it speaks of. */
@Composable
internal fun SetNote(text: String, link: String, onLink: () -> Unit) {
    val l = LocalLedger.current
    val open by rememberUpdatedState(onLink)
    Row(
        Modifier.fillMaxWidth().background(l.surface, RoundedCornerShape(18.dp)).padding(horizontal = 14.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(InfoIcon, contentDescription = null, tint = l.muted, modifier = Modifier.padding(top = 1.dp).size(18.dp))
        val ink = TextLinkStyles(SpanStyle(color = l.text, fontWeight = FontWeight.SemiBold, textDecoration = TextDecoration.Underline))
        Text(
            remember(text, link, ink) {
                buildAnnotatedString {
                    append("$text ")
                    withLink(LinkAnnotation.Clickable("open", ink) { open() }) { append(link) }
                }
            },
            color = l.muted,
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

/** What is hard to get back asks once more, in its place; coral, since it takes something away. */
@Composable
internal fun DangerAction(
    action: String,
    question: String,
    detail: String,
    confirm: String,
    icon: ImageVector? = null,
    busy: Boolean = false,
    centred: Boolean = false,
    onConfirm: () -> Unit,
) {
    val l = LocalLedger.current
    var asking by rememberSaveable { mutableStateOf(false) }
    // Changed their mind: the focus is back on what asked.
    var back by remember { mutableStateOf(false) }
    if (!asking) return Box(Modifier.fillMaxWidth(), contentAlignment = if (centred) Alignment.Center else Alignment.CenterStart) {
        Row(
            Modifier.takesFocus(back).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button) { asking = true }
                .heightIn(min = 48.dp).padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            icon?.let { Icon(it, contentDescription = null, tint = l.neg, modifier = Modifier.size(18.dp)) }
            Text(action, color = l.neg, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        }
    }
    Column(
        Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(question, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
            Text(detail, color = l.muted, style = MaterialTheme.typography.bodySmall)
        }
        Answers {
            Ghost("Cancelar", l.text, Modifier.takesFocus(true)) {
                back = true
                asking = false
            }
            Ghost(confirm, l.neg) { if (!busy) onConfirm() }
        }
    }
}

/** An outlined answer, its words in [ink]: coral for the one that takes something away. */
@Composable
internal fun Ghost(text: String, ink: Color, modifier: Modifier = Modifier, onClick: () -> Unit) = Box(
    modifier.clip(CircleShape).border(1.dp, LocalLedger.current.borderInput, CircleShape).clickable(role = Role.Button, onClick = onClick)
        .heightIn(min = 48.dp).padding(horizontal = 18.dp, vertical = 6.dp),
    contentAlignment = Alignment.Center,
) { Text(text, color = ink, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center) }

/** The one answer of a form, across it. Busy, it says so and keeps its place. */
@Composable
internal fun SaveButton(text: String, busy: Boolean, enabled: Boolean = true, saving: String = "Salvando…", modifier: Modifier = Modifier.fillMaxWidth(), onClick: () -> Unit) =
    Answer(if (busy) saving else text, modifier, filled = true, enabled = enabled, busy = busy, onClick = onClick)

/** An amount asked for: the figure large, what it is per beside it. */
@Composable
internal fun AmountBox(label: String, unit: String, typed: String, bad: Boolean, onType: (String) -> Unit, onLeave: () -> Unit, onDone: () -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.inner)
    var inside by remember { mutableStateOf(false) }
    PlainField(
        typed, onType,
        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.02).em),
        placeholder = "0,00",
        modifier = Modifier
            .onFocusChanged {
                if (inside && !it.isFocused) onLeave()
                inside = it.isFocused
            }
            .semantics { contentDescription = label },
        covers = true,
        keyboard = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
        actions = KeyboardActions(onDone = { onDone() }),
    ) { focused, input ->
        Row(
            Modifier.fillMaxWidth().background(l.surface2, shape)
                .border(1.5.dp, if (bad) l.neg else if (focused) l.text else l.borderInput, shape)
                .heightIn(min = 60.dp).padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text("R$", Modifier.clearAndSetSemantics {}, color = l.muted, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Normal))
            Box(Modifier.weight(1f)) { input() }
            Text(unit, color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/** A field with its name inside the box, over what is typed. */
@Composable
internal fun BoxField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    max: Int = 40,
    bad: String? = null,
    readOnly: Boolean = false,
    /** On a box of its own already on the quiet ground. */
    raised: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    onLeave: () -> Unit = {},
    onDone: () -> Unit = {},
) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(18.dp)
    var inside by remember { mutableStateOf(false) }
    PlainField(
        value, { onChange(it.take(max)) },
        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 17.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold),
        placeholder = placeholder,
        modifier = modifier
            .onFocusChanged {
                if (inside && !it.isFocused) onLeave()
                inside = it.isFocused
            }
            .semantics { bad?.let { error(it) } },
        readOnly = readOnly,
        keyboard = keyboard,
        actions = KeyboardActions(onDone = {
            onDone()
            defaultKeyboardAction(ImeAction.Done)
        }),
    ) { focused, input ->
        val edge = if (bad != null) l.neg else if (focused) l.text else if (readOnly) Color.Transparent else l.borderInput
        Column(
            Modifier.fillMaxWidth().background(if (raised) l.surface3 else l.surface2, shape)
                .border(if (focused) 2.dp else 1.dp, edge, shape).padding(horizontal = 15.dp, vertical = 9.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(label, color = l.muted, style = MaterialTheme.typography.bodySmall)
            input()
        }
    }
}

/**
 * The amount of one setting, in a sheet: nothing changes before Salvar, and a wrong value is
 * pointed out once the field is left, not while typing.
 */
@Composable
internal fun AmountSheet(
    title: String,
    hint: String,
    /** What a wrong value should have looked like. */
    example: String,
    unit: String,
    /** Already in the field when it opens. */
    initial: Long?,
    send: Send<JsonObject>,
    change: (Long?) -> JsonObject,
    /** The way back to no amount of the owner's own, when there is one to take off. */
    clear: String? = null,
    onClose: () -> Unit,
) = Sheet(title, onClose) {
    var typed by rememberSaveable { mutableStateOf(if (initial == null || initial == 0L) "" else fromCents(initial)) }
    var left by rememberSaveable { mutableStateOf(false) }
    val save = rememberChange(send)
    val cents = toCents(typed)?.takeIf { it > 0 }
    val bad = left && typed.isNotBlank() && cents == null
    val submit = {
        left = true
        if (cents != null) save.run(change(cents), onClose)
    }
    Text(hint, color = LocalLedger.current.muted)
    AmountBox(title, unit, typed, bad, { typed = it }, { left = true }, submit)
    if (bad) Hint("Use um valor como $example", bad = true)
    if (save.failed != null) Hint(NOT_SAVED, bad = true)
    SaveButton("Salvar", save.busy, enabled = cents != null, onClick = submit)
    clear?.let { Small(it, filled = false, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), answer = true) { save.run(change(null), onClose) } }
}
