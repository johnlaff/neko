package dev.johnlaff.neko.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.ScenarioChangeEffect
import dev.johnlaff.neko.data.ScenarioView

/** How Brazilian stores usually split a card purchase. */
private val PARCELS = listOf(1, 2, 3, 6, 10, 12)
/** Money in or out once, or on the same day for months (a freela, a loan's parcels). */
private val REPEATS = listOf(1, 3, 12, 24)

/**
 * The what-ifs, stacked in one sheet (web ChangeSheet): the one just added first, its amount ready
 * to type, and right under each what it does. Closing keeps them on the screen; nothing is saved.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ChangeSheet(
    /** The change the sheet opened for. */
    open: Int?,
    rows: List<SimRow>,
    v: ScenarioView,
    effectOf: (Int) -> ScenarioChangeEffect?,
    /** The answer on screen is for other changes than these: a new one is on its way, or did not come. */
    stale: Boolean = false,
    failed: Boolean = false,
    retrying: Boolean = false,
    onRetry: () -> Unit = {},
    /** There is room for one more. */
    room: Boolean,
    onAdd: (String) -> Unit,
    /** The change as it is now, and whether it was typed (typing waits for a pause). */
    onEdit: (SimRow, Boolean) -> Unit,
    onRemove: (Int) -> Unit,
    onClose: () -> Unit,
) {
    val l = LocalLedger.current
    val one = rows.singleOrNull()
    Sheet(one?.let { SimText.KIND_ASK.getValue(it.kind) } ?: "E se…", onClose) {
        rows.forEachIndexed { i, row ->
            key(row.key) {
                if (i > 0) HorizontalDivider(color = l.border)
                ChangeBlock(row, v, effectOf(row.key).takeUnless { stale && failed }, waiting = stale, headed = one == null, open = row.key == open, onEdit) { onRemove(row.key) }
            }
        }
        if (stale && failed) NoAnswer("Sem conexão: a simulação não mudou.", retrying, onRetry)
        if (room) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("E mais", color = l.muted, style = MaterialTheme.typography.bodyMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SimText.KINDS.forEach { k ->
                        OutlinedButton(
                            { onAdd(k) },
                            Modifier.heightIn(min = 48.dp),
                            shape = CircleShape,
                            contentPadding = PaddingValues(horizontal = 14.dp),
                            colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
                            border = BorderStroke(1.dp, l.borderInput),
                        ) {
                            Icon(painterResource(R.drawable.ic_add), null, Modifier.padding(end = 6.dp).size(16.dp))
                            Text(SimText.KIND_LABEL.getValue(k), style = MaterialTheme.typography.labelLarge, maxLines = 1, softWrap = false)
                        }
                    }
                }
            }
        }
        Button(
            onClose,
            Modifier.fillMaxWidth().heightIn(min = 52.dp),
            shape = CircleShape,
            colors = ButtonDefaults.buttonColors(containerColor = l.text, contentColor = l.bg),
        ) { Text("Ver a simulação", color = l.bg, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold) }
    }
}

/** One change: how much, how, and right under it what it does. */
@Composable
private fun ChangeBlock(
    row: SimRow,
    v: ScenarioView,
    /** This change on its own; null while it says too little to count. */
    effect: ScenarioChangeEffect?,
    /** The effect is the one before this edit, for the moment a new one takes. */
    waiting: Boolean,
    /** Others are in the sheet too: it says which one it is. */
    headed: Boolean,
    /** The one the sheet opened for. */
    open: Boolean,
    onEdit: (SimRow, Boolean) -> Unit,
    onRemove: () -> Unit,
) {
    val l = LocalLedger.current
    val hint = MaterialTheme.typography.bodyMedium
    val compra = row.kind == "compra"
    val name = SimText.KIND_LABEL.getValue(row.kind).lowercase()
    val typo = typoOf(row.typed)
    val iso = isoDate(row.date, v.today.take(4))
    val outOfRange = !compra && (iso == null || iso < v.today || iso > v.end)
    val pix = compra && row.pay == SimText.PIX
    // Parcels picked for a card wait there while the purchase is on Pix, which has none.
    val count = if (pix) 1 else row.count
    val due = if (pix) null else v.cards.firstOrNull { it.name == row.pay }?.due
    // A day outside the sheet says only that: no effect next to the error.
    val found = if (outOfRange || effect == null) emptyList() else SimText.outcomes(v.today, v.canSpend, v.cycle, row.kind, count, effect)
    val until = "Escolha um dia de hoje até ${SimText.dayOf(v.end, v.today)}."
    val whenSaid = if (outOfRange) until else SimText.whenText(row.kind, count, iso ?: v.today, due, v.today)
    val cut = if (effect != null && !outOfRange) SimText.cutText(row.kind, effect, v.end, v.today) else ""
    Column(
        Modifier.fillMaxWidth().animateContentSize(tween(220, easing = Motion.Settle)),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (headed) Text(
            SimText.KIND_ASK.getValue(row.kind),
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
            modifier = Modifier.semantics { heading() },
        )
        AmountLine("Valor da $name", row.typed, typo, open) { onEdit(row.copy(typed = it), true) }
        if (compra) {
            Chips("Pago com", v.cards.map { it.name } + SimText.PIX, row.pay, { it }, icon = { PayIcon(it, it == row.pay) }) {
                onEdit(row.copy(pay = it), false)
            }
            if (!pix) Chips("Parcelas", PARCELS, row.count, SimText::parcelLabel) { onEdit(row.copy(count = it), false) }
        } else {
            DayField(
                iso, v.today, from = v.today, to = v.end, isError = outOfRange,
                colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput),
                modifier = Modifier.widthIn(max = 200.dp),
            ) { onEdit(row.copy(date = typedDate(it)), false) }
            Chips("Repetir", REPEATS, row.count, SimText::repeatLabel) { onEdit(row.copy(count = it), false) }
        }
        if (found.isNotEmpty()) Outcomes(found, waiting)
        if (whenSaid.isNotEmpty()) Text(whenSaid, color = if (outOfRange) l.neg else l.muted, style = hint)
        if (cut.isNotEmpty()) Text(cut, color = l.muted, style = hint)
        TextAction("Tirar $name", onRemove, color = l.text)
    }
}

/** The amount as the figure it is: R$, the digits at 40, and a line under them for its edge. */
@Composable
private fun AmountLine(label: String, typed: String, typo: String?, open: Boolean, onType: (String) -> Unit) {
    val l = LocalLedger.current
    val field = remember { FocusRequester() }
    var inside by remember { mutableStateOf(false) }
    // A new change's amount is ready to type; one already there waits for a tap, so opening it to
    // read brings no keyboard and never shows a hidden value.
    LaunchedEffect(open) {
        if (open && typed.isBlank()) {
            withFrameNanos { }
            runCatching { field.requestFocus() }
        }
    }
    val cover = amountCover()
    val width = LocalWindowInfo.current.containerSize.width
    val size = with(LocalDensity.current) { minOf(40.sp.toDp(), width.toDp() * 0.11f).toSp() }
    val figure = MaterialTheme.typography.bodyLarge.copy(
        fontFamily = Geist, fontSize = size, lineHeight = size * 1.2f, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.03).em, color = l.text,
    )
    val edge = if (typo != null) l.neg else if (inside) l.text else l.borderInput
    val thick = if (typo != null || inside) 2.dp else 1.dp
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        BasicTextField(
            value = typed,
            onValueChange = { if (it.length <= 16) onType(it) },
            singleLine = true,
            textStyle = figure,
            cursorBrush = SolidColor(l.text),
            visualTransformation = cover.shown,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
            modifier = Modifier.fillMaxWidth().focusRequester(field).then(cover.watch).onFocusChanged { inside = it.isFocused }
                .semantics {
                    contentDescription = label
                    if (typo != null) error(typo)
                },
            decorationBox = { inner ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).drawBehind {
                        val h = thick.toPx()
                        drawLine(edge, Offset(0f, this.size.height - h / 2), Offset(this.size.width, this.size.height - h / 2), h)
                    },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text("R$", Modifier.alignByBaseline().clearAndSetSemantics {}, color = l.muted, fontSize = 20.sp)
                    Box(Modifier.weight(1f).alignByBaseline()) {
                        if (typed.isEmpty()) Text("0,00", Modifier.clearAndSetSemantics {}, style = figure.copy(color = l.faint))
                        inner()
                    }
                }
            },
        )
        if (typo != null) Text(
            typo,
            color = l.neg,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

/** Chips that pick one, on the sheet's own ground: only their edge until picked. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun <T> Chips(label: String, options: List<T>, value: T, name: (T) -> String, icon: (@Composable (T) -> Unit)? = null, onPick: (T) -> Unit) {
    FlowRow(
        Modifier.selectableGroup().semantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEach { o ->
            Choice(name(o), o == value, outlined = true, icon = icon?.let { { it(o) } }) { onPick(o) }
        }
    }
}

/** What a purchase is paid with: the bank's own mark, a plain card, or Pix. */
@Composable
private fun PayIcon(name: String, on: Boolean) {
    val l = LocalLedger.current
    val bank = if (name == SimText.PIX) null else institutionOf(name)
    if (bank != null) {
        Box(Modifier.size(24.dp).background(Color(bank.bg), RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
            Icon(painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(15.dp))
        }
    } else {
        Icon(if (name == SimText.PIX) PixIcon else CardIcon, contentDescription = null, tint = if (on) l.bg else l.text, modifier = Modifier.size(16.dp))
    }
}

/** What the change does, a fact a row, its figure over what it is about. */
@Composable
private fun Outcomes(found: List<SimText.Outcome>, waiting: Boolean) {
    val l = LocalLedger.current
    Column(
        Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(horizontal = 14.dp, vertical = 4.dp)
            // Last edit's words are dimmed and silent until this one's come.
            .then(
                if (waiting) Modifier.alpha(0.4f).clearAndSetSemantics {}
                else Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
            ),
    ) {
        found.forEachIndexed { i, o ->
            if (i > 0) HorizontalDivider(color = l.border)
            Row(
                Modifier.padding(vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Icon(
                    when {
                        o.kind == "plan" -> MonthIcon
                        o.kind == "pace" -> CardIcon
                        o.bad -> TrendDownIcon
                        else -> TrendUpIcon
                    },
                    contentDescription = null,
                    tint = if (o.below) l.neg else if (o.bad) l.warn else l.muted,
                    modifier = Modifier.size(20.dp),
                )
                Column {
                    Text(o.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                    Text(o.detail, color = l.muted, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}
