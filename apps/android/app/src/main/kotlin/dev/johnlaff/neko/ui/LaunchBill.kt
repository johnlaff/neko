package dev.johnlaff.neko.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.BillPurchases
import dev.johnlaff.neko.data.QueueAdjust
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.QueueLine
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.toCents
import kotlin.math.abs
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

/** `15 out · 1/3`: when, and which parcel when it is one (web purchaseWhen). */
private fun purchaseWhen(p: BankLine): String = listOfNotNull(
    p.date?.let(::shortDate),
    if (p.installment != null && p.installments != null) "${p.installment}/${p.installments}" else null,
).joinToString(" · ")

@Composable
private fun Purchases(rows: List<BankLine>) {
    val l = LocalLedger.current
    Column {
        rows.forEachIndexed { i, p ->
            if (i > 0) Hairline()
            ListLine(
                mark = { RowTile(null, p.description, painterResource(R.drawable.ic_receipt)) },
                title = bankLineName(p),
                sub = purchaseWhen(p),
                modifier = Modifier.padding(vertical = 12.dp).semantics(mergeDescendants = true) {},
            ) { Text(money(p.amount), color = if (p.amount < 0) l.pos else l.text, style = LaunchType.name, maxLines = 1) }
        }
    }
}

/** The bill's rows no purchase of its own explains, so everything in sight still adds up. */
@Composable
private fun Fixes(g: BillPurchases) = Column {
    val l = LocalLedger.current
    listOf("Parcelas das compras acima" to g.repeated, "Arredondamento do banco" to g.rounding).forEach { (name, amount) ->
        if (amount == 0L) return@forEach
        Hairline()
        ValueRow(name, money(amount), l.muted, LaunchType.note, Modifier.padding(start = NAME_START, top = 12.dp, bottom = 12.dp)) {
            Text(money(amount), color = l.muted, style = LaunchType.note.copy(fontWeight = FontWeight.Medium), maxLines = 1)
        }
    }
}

/** A row that stands for others, with all they are worth; a tap opens them when there are any. */
@Composable
private fun ColumnScope.Rest(text: String, amount: String, key: String, names: Boolean, content: (@Composable () -> Unit)?) {
    val l = LocalLedger.current
    var open by rememberSaveable(key) { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth()
            .then(
                if (content == null) Modifier.semantics(mergeDescendants = true) {}
                else Modifier.clickable(role = Role.Button) { open = !open }.semantics { stateDescription = if (open) "Aberto" else "Fechado" },
            )
            .heightIn(min = 48.dp)
            .padding(start = if (names) NAME_START else 0.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(text, Modifier.weight(1f, fill = false), color = l.muted, style = if (content == null) LaunchType.note else LaunchType.action)
            if (content != null) Disclosure(open, l.muted)
        }
        // Open, the row leaves its sum to what is under it, so what shows still adds up.
        if (!open) Text(amount, color = l.muted, style = LaunchType.action, maxLines = 1)
    }
    if (content != null) Reveal(open) { Column { content() } }
}

/** A few words beside an amber arrow: the bill went up, or down. */
@Composable
internal fun TrendNote(text: String, down: Boolean? = null) {
    val l = LocalLedger.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        if (down != null) Icon(if (down) TrendDownIcon else TrendUpIcon, contentDescription = null, tint = l.warn, modifier = Modifier.size(16.dp))
        Text(text, color = l.muted, style = LaunchType.note)
    }
}

/**
 * How a bill moves and why (specs/005-lancamentos, as web BillBody). When the bank's purchases
 * explain it, what is new and by how much, then the biggest purchases and one row with the rest, so
 * what is in sight always adds up to the figure. When they do not, the bank's total and how far it
 * is from the sheet.
 */
@Composable
internal fun BillBody(item: QueueItem) {
    val own = item.purchases.firstOrNull { it.due == item.date }
    val others = item.purchases.filter { it !== own }
    val exact = own?.exact == true
    val listed = own != null && exact && own.shown > 0
    Column(Modifier.fillMaxWidth()) {
        if (own != null && exact) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                TrendNote(own.head ?: if (own.change < 0) "A fatura caiu" else "A fatura subiu", down = own.change < 0)
                BigMoney(own.change, card = true)
            }
            if (listed) Column(Modifier.padding(top = 8.dp)) { Purchases(own.lines.take(own.shown)) }
            own.rest?.let { rest ->
                if (listed) Hairline()
                Rest(rest.text, money(rest.amount), "${item.key}|${own.due}", names = listed) {
                    Purchases(own.lines.drop(own.shown))
                    Fixes(own)
                }
            }
        } else if (own != null) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            BigMoney(own.bill, card = true)
            TrendNote(Format.billGap(own.change), down = own.change < 0)
        }
        others.forEachIndexed { i, g ->
            if (listed || own?.rest != null || i > 0) Hairline()
            Rest(
                "Fatura de ${shortDate(g.due)}", "${if (g.change < 0) "−" else "+"}${money(abs(g.change))}", "${item.key}|${g.due}", names = listed,
                content = if (!g.exact || g.lines.isEmpty()) null else ({
                    Purchases(g.lines)
                    Fixes(g)
                }),
            )
        }
    }
}

/**
 * Outro valor (specs/005-lancamentos, as web OtherValue): the bill's value as the bank's app shows
 * it, typed in when the bank's purchases do not explain the change. The box shows, while it is
 * typed, what goes to the sheet; the Worker builds what it writes from its own read. The payback,
 * when the option has one, follows the value typed.
 */
@Composable
internal fun OtherValue(
    item: QueueItem,
    adjust: QueueAdjust,
    draft: JsonObject,
    /** What the bank's own total would write: where the value goes, before one is typed. */
    lines: List<QueueLine>,
    launcher: Launcher,
    /** The launch on its way, and why the last one failed. */
    launch: Action,
    onClose: () -> Unit,
    onLaunch: (Long) -> Unit,
) {
    val l = LocalLedger.current
    var typed by rememberSaveable(item.key) { mutableStateOf("") }
    val amount = toCents(typed)?.takeIf { it > 0 }
    val payback = (draft["also"] as? JsonArray).orEmpty().any {
        ((it as? JsonObject)?.get("line") as? JsonObject)?.get("date")?.jsonPrimitive?.content == adjust.due
    }
    val field = remember { FocusRequester() }
    val go = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) { runCatching { field.requestFocus() } }
    // Back is Cancelar, as Esc is on the site; while it writes, it waits instead of leaving Hoje.
    BackHandler { if (!launch.busy) onClose() }
    val preview = rememberPreview(launcher, draft.takeIf { amount != null }, item.key, amount?.let { adjust.due to it }, seed = lines)
    val bad = typed.isNotBlank() && amount == null
    val name = "Outro valor da fatura de ${shortDate(adjust.due)}"
    Column(Modifier.fillMaxWidth().semantics { contentDescription = name }, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        PlainField(
            value = typed,
            onValueChange = { typed = it },
            style = LaunchType.amount.copy(fontSize = 26.sp, lineHeight = 32.sp, letterSpacing = (-0.02).em),
            placeholder = "0,00",
            covers = true,
            readOnly = launch.busy,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
            // Done puts the keyboard away and moves to Lançar, which says the value read: a money
            // write is that button's tap, never the keyboard's.
            actions = KeyboardActions(onDone = {
                keyboard?.hide()
                if (amount != null) runCatching { go.requestFocus() }
            }),
            modifier = Modifier.focusRequester(field).semantics { if (bad) error("Escreva o valor como 42,50") },
        ) { focused, input ->
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Quanto está no ${item.ask?.app ?: "app do banco"}?", color = l.text, style = LaunchType.name)
                FieldBox(focused) { Priced(LaunchType.note.copy(fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.Medium), input) }
            }
        }
        val hint = if (bad) "Escreva o valor como 42,50" else if (payback) Format.paybackFollows(adjust.ahead) else null
        if (hint != null) Text(hint, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = l.muted, style = LaunchType.sub)
        ChangeBox(preview.lines, gap = preview.gap)
        preview.why?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = l.faint, style = LaunchType.sub) }
        launch.error?.let { Failed(it) }
        Answers {
            // The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen (web).
            Answer(
                if (launch.busy) "Lançando…" else Format.goText("Lançar", amount), Modifier.weight(1f).focusRequester(go),
                filled = true, enabled = amount != null || launch.busy, busy = launch.busy, about = item.title,
            ) { amount?.let(onLaunch) }
            Answer("Cancelar", enabled = !launch.busy, about = item.title, onClick = onClose)
        }
    }
}
