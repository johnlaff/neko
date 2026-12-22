package dev.johnlaff.neko.ui

import android.provider.Settings
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.ui.platform.LocalContext
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.ui.draw.drawBehind
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.layout
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.unit.sp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import dev.johnlaff.neko.R
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.draw.clip
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.BillPurchases
import dev.johnlaff.neko.data.MiaEntry
import dev.johnlaff.neko.data.IgnoredItem
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.QueueLine
import dev.johnlaff.neko.data.SaldoView
import dev.johnlaff.neko.data.StalledBank
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.ui.Format.fromCents
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.toCents
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * Para lançar and Lançar à mão (specs/005-lancamentos, Fase 2), as on the site (web/Launch.tsx).
 * The app sends back drafts the Worker built; it never decides a cell.
 */
interface Launcher {
    /**
     * Writes in one request, refusing a line that changed; the launch's id, for Desfazer. `adjust`
     * is Outro valor: the bill due `first` takes `second` cents (web useLaunch adjust).
     */
    suspend fun launch(draft: JsonObject, key: String?, adjust: Pair<String, Long>? = null): String
    /** Atualizar: Meu Pluggy reads every bank now, and Neko reads them after. */
    suspend fun refreshBanks(): Banks = Banks.Failed
    /** Meu Pluggy's login page, for Entrar when Neko has no session there. */
    suspend fun meuPluggySignIn(): String? = null
    /** Hands Neko the cookies the sign-in ended with; true once Neko keeps them. */
    suspend fun meuPluggySession(cookie: String): Boolean = false
    suspend fun undo(id: String): Boolean
    suspend fun ignore(key: String)
    suspend fun account(account: String, use: String)
    /** The Diário previsto on the days ahead at `value` per day; 0 takes it away. Its id, for Desfazer. */
    suspend fun previsto(value: Long): String
    suspend fun keepPrevisto()
    /** Lançar com a Mia; null while Mia is off or resting for the month. */
    val fill: (suspend (String, List<String>) -> MiaEntry?)? get() = null
}

/**
 * What Atualizar did: every bank read, one did not answer, Neko itself did not answer (or there is
 * no internet), or Neko must sign in to Meu Pluggy first.
 */
enum class Banks { Done, Failed, NoAnswer, SignIn }

/** An undo id for Ignorar: Desfazer brings the item back instead of undoing a launch. */
const val IGNORED = "ignored:"

/** Not an undo id: the bar only says what happened (Manter on the Diário previsto). */
const val NOTICE = "notice"
const val KEPT_TEXT = "Mantido. O Neko pergunta de novo em 3 meses"

/** Under a bill's "O que lançar": what each pick writes (web BILL_CHOICE_HOW). */
private val BILL_CHOICE_HOW = listOf(
    "Fatura e reembolso: a fatura vai para Saída e o reembolso para Entrada, os dois no dia do vencimento. O reembolso é o total da fatura, menos o que já voltou antes desse dia.",
    "Só a fatura: só a Saída muda. O reembolso fica em Para lançar, para quando você decidir.",
)

/** How long Desfazer stays after a launch. */
internal const val UNDO_MS = 10_000L

/** Worker refusals whose message is written for the owner; any other text stays out of sight. */
private val SPOKEN = setOf("busy", "write", "writing-off", "sheet-structure")

/**
 * Why an action failed, in Portuguese the owner can act on: the Worker's own words when it
 * refused, and plain advice when the connection dropped (the same tap again writes once).
 */
internal fun reasonOf(e: Throwable): String = when {
    e is ApiException && e.code in SPOKEN && !e.message.isNullOrBlank() ->
        e.message!!.replaceFirstChar { it.uppercase() }
    e is ApiException -> "Algo falhou no Neko. Tente de novo daqui a pouco."
    else -> "A conexão caiu. Tente de novo: nada é gravado duas vezes."
}

/** `2026-10-03` ↔ `03/10/2026`, the way a date is typed here. */
internal fun typedDate(iso: String) = "${iso.substring(8, 10)}/${iso.substring(5, 7)}/${iso.take(4)}"

internal fun isoDate(typed: String, year: String): String? {
    val m = Regex("""^(\d{1,2})/(\d{1,2})(?:/(\d{4}))?$""").find(typed.trim()) ?: return null
    val (d, mo, y) = m.destructured
    return runCatching {
        java.time.LocalDate.of((y.ifEmpty { year }).toInt(), mo.toInt(), d.toInt()).toString()
    }.getOrNull()
}

/**
 * One change, read like a ledger line (web Change): where and the new value on top, what it was
 * and by how much it moves under them.
 */
@Composable
private fun Change(line: QueueLine, allNew: Boolean) {
    val l = LocalLedger.current
    val sign = { c: Long -> Format.signed(c, if (c < 0) '−' else '+') }
    val before = line.before
    val where = Format.bankText(line.label)
    val value = if (line.change == "economia") sign(line.after) else money(line.after)
    // When every line is new the box's head says so once; each line then needs no "Linha nova" (as on the site).
    val was = when {
        line.change == "economia" -> "Na aba Economia"
        before == null -> if (allNew) null else "Linha nova"
        else -> "Era ${money(before)}"
    }
    val diff = line.diff?.takeIf { it != 0L }?.let(sign)
    // The site's lines: 14px on 21, 13px on 19.5, a pixel apart, the leading kept.
    val row = untrimmed(MaterialTheme.typography.bodyMedium, 14, 21f)
    val sub = untrimmed(MaterialTheme.typography.bodySmall, 13, 19.5f)
    // With large text the value goes under the place instead of squeezing it (web @container).
    if (LocalDensity.current.fontScale >= 1.5f) {
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(where, color = l.text, style = row)
            Text(value, color = l.text, fontWeight = FontWeight.SemiBold, style = row)
            if (was != null || diff != null) Text(listOfNotNull(was, diff).joinToString(" · "), color = l.muted, style = sub)
            line.note?.let { Text(it, color = l.muted, style = sub) }
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(where, Modifier.weight(1f), color = l.text, style = row)
            Text(value, color = l.text, fontWeight = FontWeight.SemiBold, style = row, maxLines = 1)
        }
        if (was != null || diff != null) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(was.orEmpty(), Modifier.weight(1f), color = l.muted, style = sub)
            diff?.let { Text(it, color = l.muted, style = sub, maxLines = 1) }
        }
        // Why the line moves, on a line of its own across the row (web .q-note).
        line.note?.let { Text(it, color = l.muted, style = sub) }
    }
}

/** A size on a line height with its leading kept, as the site draws it (Compose trims it by default). */
private fun untrimmed(style: androidx.compose.ui.text.TextStyle, size: Int, line: Float) = style.copy(
    fontSize = size.sp,
    lineHeight = line.sp,
    lineHeightStyle = androidx.compose.ui.text.style.LineHeightStyle(
        androidx.compose.ui.text.style.LineHeightStyle.Alignment.Center,
        androidx.compose.ui.text.style.LineHeightStyle.Trim.None,
    ),
)

/** `15 out · 1/3`: when, and which parcel when it is one (web purchaseWhen). */
private fun purchaseWhen(p: BankLine): String = listOfNotNull(
    p.date?.let(::shortDate),
    if (p.installment != null && p.installments != null) "${p.installment}/${p.installments}" else null,
).joinToString(" · ")

@Composable
private fun Purchase(p: BankLine) {
    val l = LocalLedger.current
    // Rows at the text's own height, 10dp apart as on the site (web .q-bill .bank-lines).
    Row(Modifier.fillMaxWidth().heightIn(min = 21.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        // One line a purchase: the name, its day beside it in a quieter tone (web .q-buys).
        val name = bankLineName(p)
        val day = purchaseWhen(p)
        Text(
            androidx.compose.ui.text.buildAnnotatedString {
                append(name)
                if (day.isNotEmpty()) {
                    append("  ")
                    withStyle(androidx.compose.ui.text.SpanStyle(color = l.faint, fontSize = MaterialTheme.typography.labelMedium.fontSize)) { append(day.replace(' ', '\u00a0')) }
                }
            },
            Modifier.weight(1f), color = l.text, style = MaterialTheme.typography.bodyMedium,
        )
        Text(money(p.amount), color = if (p.amount < 0) l.pos else l.text, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
    }
}

/** `5 out ·` held together, so a wrapped line never starts with the dot or splits the day (web lead). */
private fun lead(day: String): String = "${shortDate(day)} ·".replace(' ', '\u00a0')

/** A row of the receipt that is no purchase: the bank's rounding, a parcel already shown. */
@Composable
private fun Adjust(text: String, amount: Long) {
    val l = LocalLedger.current
    Row(Modifier.fillMaxWidth().heightIn(min = 21.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f), color = l.muted, style = MaterialTheme.typography.bodyMedium)
        Text(money(amount), color = l.muted, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
    }
}

/**
 * How one bill moves and why, like a receipt (web BillGroup, specs/005-lancamentos): the change on
 * top, then the purchases behind it, the biggest first. The rows in sight always add up to the
 * change: the rest folds into one row with its sum, and the bank's rounding has a row of its own.
 * When nothing adds up, the newest purchases wait behind a tap, so nobody tries to add them.
 */
@Composable
private fun BillGroup(g: BillPurchases, own: Boolean, key: String, other: Boolean) {
    val l = LocalLedger.current
    var open by rememberSaveable("$key|${g.due}") { mutableStateOf(false) }
    val moved = money(kotlin.math.abs(g.change))
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // The change and, close under it, how many purchases make it (web .q-delta, .q-delta-sub).
        Column(Modifier.padding(bottom = 2.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (own) Text(
                androidx.compose.ui.text.buildAnnotatedString {
                    append("${Format.billMove(g.change)} ")
                    withStyle(androidx.compose.ui.text.SpanStyle(color = l.text, fontWeight = FontWeight.SemiBold)) { append(moved) }
                },
                color = l.muted, style = MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp, lineHeight = 25.sp, fontWeight = FontWeight.Normal),
            )
            else Text("Fatura de ${lead(g.due)} ${Format.billMove(g.change)} $moved", color = l.muted, style = MaterialTheme.typography.labelMedium)
            val made = if (g.exact && g.lines.size > 1) Format.purchasesText(g.buys, g.refunds, g.from, g.to) else ""
            if (own && made.isNotEmpty()) Text(made, color = l.muted, style = untrimmed(MaterialTheme.typography.bodySmall, 13, 19.5f))
            // The one line of the receipt that asks for a look first: the triangle in the warning tone
            // (web .q-warn), the words at full strength.
            if (!g.exact && g.lines.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val style = untrimmed(MaterialTheme.typography.bodySmall, 13, 19.5f)
                val size = with(LocalDensity.current) { 14.6.sp.toDp() }
                Icon(AlertIcon, contentDescription = null, tint = l.warn, modifier = Modifier.padding(top = with(LocalDensity.current) { 1.3.sp.toDp() }).size(size))
                // The figure to check in bold, as the headline's (web strong()).
                val text = Format.unmatchedText(g.due, g.bill, other)
                val figure = money(g.bill)
                val at = text.indexOf(figure)
                Text(
                    androidx.compose.ui.text.buildAnnotatedString {
                        append(text)
                        if (at >= 0) addStyle(androidx.compose.ui.text.SpanStyle(fontWeight = FontWeight.SemiBold), at, at + figure.length)
                    },
                    Modifier.weight(1f), color = l.text, style = style,
                )
            }
        }
        if (g.exact) {
            g.lines.take(g.shown).forEach { Purchase(it) }
            val hidden = g.lines.drop(g.shown)
            if (hidden.isNotEmpty()) Column {
                // The rest in one row that still counts in the sum: its words open it, its amount adds
                // up. A row as tall as the others; Compose stretches its touch area to 48dp.
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 21.dp)
                        .clickable(role = Role.Button) { open = !open }
                        .semantics { stateDescription = if (open) "Aberto" else "Fechado" },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(Format.morePurchases(hidden.size, g.shown), color = l.muted, style = MaterialTheme.typography.bodyMedium)
                    Disclosure(open, l.muted)
                    Spacer(Modifier.weight(1f))
                    // Open, it leaves its sum to the purchases under it, so what shows still adds up.
                    Text(money(g.more), Modifier.graphicsLayer { alpha = if (open) 0f else 1f }.then(if (open) Modifier.clearAndSetSemantics {} else Modifier), color = l.text, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
                }
                Reveal(open) {
                    Column(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 2.dp)) {
                        Column(
                            Modifier.fillMaxWidth()
                                .drawBehind { drawRect(l.border, size = androidx.compose.ui.geometry.Size(2.dp.toPx(), size.height)) }
                                // The site's 2px rule and 12px after it.
                                .padding(start = 14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) { hidden.forEach { Purchase(it) } }
                    }
                }
            }
            if (g.repeated != 0L) Adjust("Parcelas das compras acima", g.repeated)
            if (g.rounding != 0L) Adjust("Arredondamento do banco", g.rounding)
        } else if (g.lines.isNotEmpty()) {
            // A finger-sized target that sits as close as the site's (its negative margins).
            // Regular weight, like Mais N compras and the site's summary.
            Box(Modifier.trim(top = 14.dp, bottom = 14.dp)) { TextAction(Format.latestPurchases(g.lines.size, g.to), { open = !open }, open = open, style = MaterialTheme.typography.bodyMedium) }
            Reveal(open) { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { g.lines.forEach { Purchase(it) } } }
        }
    }
}

@Composable
private fun BillChange(groups: List<BillPurchases>, due: String, key: String, other: String?) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        groups.forEach { BillGroup(it, own = it.due == due, key = key, other = it.due == other) }
    }
}

/** What Lançar writes in the sheet, line by line; past the first three, behind a tap. */
@Composable
private fun Impact(lines: List<QueueLine>, key: String) {
    val l = LocalLedger.current
    var all by rememberSaveable(key) { mutableStateOf(false) }
    Column(
        Modifier.fillMaxWidth().background(l.pill, RoundedCornerShape(Radii.inner)).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val allNew = lines.all { it.before == null && it.change != "economia" }
        // The site's .q-impact-head: 12px on an 18px line, 6 above the first line.
        Text(
            when {
                !allNew -> "Na planilha"
                lines.size == 1 -> "Linha nova na planilha"
                else -> "${lines.size} linhas novas na planilha"
            },
            Modifier.trim(bottom = 2.dp),
            color = l.muted, style = untrimmed(MaterialTheme.typography.labelMedium, 12, 18f),
        )
        lines.take(3).forEach { Change(it, allNew) }
        val rest = lines.drop(3)
        if (rest.isNotEmpty()) {
            TextAction(if (rest.size == 1) "Mais 1 mudança" else "Mais ${rest.size} mudanças", { all = !all }, open = all)
            Reveal(all) { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { rest.forEach { Change(it, allNew) } } }
        }
    }
}

@Composable
internal fun Small(
    text: String,
    filled: Boolean,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    spinning: Boolean = false,
    /** A whole answer under a queue item (web .q-actions), in the site's 15px instead of .small's 14. */
    answer: Boolean = false,
    onClick: () -> Unit,
) {
    val l = LocalLedger.current
    val label = if (answer) MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp) else MaterialTheme.typography.labelLarge
    val shape = androidx.compose.foundation.shape.CircleShape
    // Room above and below, and centred, when large text wraps a label (as the site's small buttons).
    val padding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp, vertical = 6.dp)
    if (filled) Button(
        onClick, modifier.heightIn(min = 44.dp), enabled = enabled, shape = shape, contentPadding = padding,
        // Dimmed when off, as the site's disabled buttons.
        colors = ButtonDefaults.buttonColors(
            containerColor = l.text,
            contentColor = l.bg,
            disabledContainerColor = l.text.copy(alpha = 0.5f),
            disabledContentColor = l.bg,
        ),
    ) {
        if (spinning) CircularProgressIndicator(Modifier.padding(end = 8.dp).size(14.dp), color = l.bg, strokeWidth = 2.dp)
        Text(text, color = l.bg, fontWeight = FontWeight.SemiBold, style = label, textAlign = TextAlign.Center)
    }
    else OutlinedButton(
        onClick, modifier.heightIn(min = 44.dp), enabled = enabled, shape = shape, contentPadding = padding,
        colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = BorderStroke(1.dp, if (enabled) l.borderInput else l.borderInput.copy(alpha = 0.5f)),
    ) {
        if (spinning) CircularProgressIndicator(Modifier.padding(end = 8.dp).size(14.dp), color = l.text, strokeWidth = 2.dp)
        Text(text, color = if (enabled) l.text else l.text.copy(alpha = 0.5f), fontWeight = FontWeight.SemiBold, style = label, textAlign = TextAlign.Center)
    }
}

@Composable
internal fun Failed(text: String) {
    Text(
        text,
        color = LocalLedger.current.neg,
        style = MaterialTheme.typography.bodyMedium,
        // Said at once, as the site's role="alert".
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
    )
}

/**
 * Valor, tipo and Lançar. With a draft (Ajustar, or the Saldo's difference) only value, day
 * and name change; by hand the owner also says how it was paid, and the parcels on a card.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EntryForm(
    launcher: Launcher,
    today: String,
    onClose: () -> Unit,
    onLaunched: (String) -> Unit,
    draft: JsonObject? = null,
    cards: List<String> = emptyList(),
    key: String? = null,
    startTyped: String = "",
    /** Told the amount as it is typed, null while the field has none. */
    onAmount: (Long?) -> Unit = {},
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    fun field(name: String) = draft?.get(name)?.jsonPrimitive
    var typed by rememberSaveable { mutableStateOf(field("amount")?.longOrNull?.let(::fromCents) ?: startTyped) }
    var how by rememberSaveable { mutableStateOf("diario") }
    var count by rememberSaveable { mutableStateOf(1) }
    var name by rememberSaveable { mutableStateOf(field("description")?.content ?: "") }
    val start = field("date")?.content ?: today
    var date by rememberSaveable { mutableStateOf(start) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val amount = toCents(typed)?.takeIf { it > 0 }
    val iso = date
    // A sentence that left the way of paying open asks the owner to pick one.
    val ok = amount != null && name.isNotBlank() && (draft != null || how.isNotEmpty())
    // What still keeps Lançar off, said beside it; and a day outside this month, said before it goes (as on the site).
    val missing = when {
        amount == null -> if (typed.isBlank()) "Falta o valor" else "Escreva o valor como 42,50"
        name.isBlank() -> "Falta o nome"
        draft == null && how.isEmpty() -> "Escolha o tipo"
        else -> null
    }
    val away = when {
        missing != null -> null
        iso > today -> "Vai para ${shortDate(iso)}, um dia que ainda não chegou"
        iso.take(7) != today.take(7) -> "Vai para ${shortDate(iso)}, fora deste mês"
        else -> null
    }

    fun build(): JsonObject? {
        if (amount == null || name.isBlank()) return null
        if (draft != null) return JsonObject(draft + mapOf(
            "amount" to JsonPrimitive(amount),
            "date" to JsonPrimitive(iso),
            "description" to JsonPrimitive(name.trim()),
        ))
        return buildJsonObject {
            put("type", "new")
            put("amount", amount)
            put("date", iso)
            put("description", name.trim())
            if (how.startsWith("card:")) {
                put("kind", "cartao")
                put("card", how.removePrefix("card:"))
                put("installments", count)
            } else put("kind", how)
        }
    }

    val colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val fill = launcher.fill
        // A new sentence replaces every field, so nothing from the last one stays behind.
        if (draft == null && fill != null) SaySentence(cards, fill) { e ->
            typed = e.amount?.let(::fromCents) ?: ""
            how = if (e.kind == "cartao" && e.card != null) "card:${e.card}" else e.kind ?: ""
            count = if (e.kind == "cartao") e.installments ?: 1 else 1
            date = e.date ?: today
            name = e.description?.take(80) ?: ""
        }
        val cover = amountCover()
        OutlinedTextField(
            visualTransformation = cover.shown,
            value = typed,
            onValueChange = {
                typed = it
                onAmount(toCents(it))
            },
            label = { Text("Valor") },
            singleLine = true,
            prefix = { Text("R$ ", color = l.faint) },
            placeholder = { Text("0,00", color = l.faint) },
            textStyle = AMOUNT_FIELD,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
            colors = colors,
            modifier = Modifier.fillMaxWidth().then(cover.watch),
        )
        if (draft == null) {
            Text("Tipo", color = l.muted, style = MaterialTheme.typography.labelLarge)
            val ways = listOf("diario" to "Pix ou débito", "entrada" to "Entrada", "conta" to "Conta") +
                cards.map { "card:$it" to it }
            FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ways.forEach { (k, label) -> Choice(label, how == k) { how = k } }
            }
            if (how.startsWith("card:")) {
                FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    (listOf(1, 2, 3, 6, 10, 12) + count).distinct().sorted().forEach { n -> Choice(if (n == 1) "À vista" else "$n×", count == n) { count = n } }
                }
            }
        }
        OutlinedTextField(
            value = name,
            onValueChange = { if (it.length <= 80) name = it },
            label = { Text("Nome") },
            placeholder = { Text("Padaria", color = l.faint) },
            singleLine = true,
            colors = colors,
            modifier = Modifier.fillMaxWidth(),
        )
        // Picked, not typed: Hoje and Ontem a tap each, any other day in the picker.
        DayChips(date, today) { date = it }
        error?.let { Failed(it) }
        (missing ?: away)?.let {
            Text(it, color = l.muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Small(if (busy) "Lançando…" else "Lançar", filled = true, enabled = ok && !busy) {
                val d = build() ?: return@Small
                busy = true
                error = null
                scope.launch {
                    runCatching { launcher.launch(d, key) }
                        .onSuccess { id ->
                            onLaunched(id)
                            onClose()
                        }
                        .onFailure { error = reasonOf(it) }
                    busy = false
                }
            }
            Small("Cancelar", filled = false, onClick = onClose)
        }
    }
}

/**
 * Lançar com a Mia (Fase 4), as on the site: one sentence fills the fields below; the owner checks
 * them and taps Lançar as always.
 */
@Composable
private fun SaySentence(cards: List<String>, fill: suspend (String, List<String>) -> MiaEntry?, onFill: (MiaEntry) -> Unit) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var frase by rememberSaveable { mutableStateOf("") }
    val focus = LocalFocusManager.current
    val sentence = remember { FocusRequester() }
    var said by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    // With Mia on, the sentence is what the form opens for.
    LaunchedEffect(Unit) { runCatching { sentence.requestFocus() } }

    fun send() {
        if (frase.isBlank() || busy) return
        busy = true
        said = ""
        scope.launch {
            said = try {
                val e = fill(frase.trim(), cards)
                if (e == null) "A Mia não entendeu. Diga o valor e o tipo."
                else {
                    onFill(e)
                    // The keyboard closes, so the filled fields and Lançar show.
                    focus.clearFocus()
                    // The line names what is still missing, so Lançar off is never a puzzle.
                    when {
                        e.amount == null -> "A Mia preencheu. Diga o valor e lance."
                        e.kind == null -> "A Mia preencheu. Escolha o tipo e lance."
                        e.description == null -> "A Mia preencheu. Dê um nome e lance."
                        else -> "A Mia preencheu. Confira e lance."
                    }
                }
            } catch (c: CancellationException) {
                throw c
            } catch (t: Throwable) {
                if ((t as? ApiException)?.status == 429) "A Mia descansa até o mês que vem. Preencha abaixo."
                else "A Mia não respondeu. Preencha abaixo."
            } finally {
                busy = false
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val cover = amountCover()
            OutlinedTextField(
                visualTransformation = cover.shown,
                value = frase,
                onValueChange = { if (it.length <= 300) frase = it },
                label = { Text("Numa frase") },
                placeholder = { Text("Padaria 12,50 no Pix", color = l.faint) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go),
                keyboardActions = KeyboardActions(onGo = { send() }),
                colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput),
                modifier = Modifier.weight(1f).focusRequester(sentence).then(cover.watch),
            )
            // A fixed width, so the sentence field does not jump while Mia works.
            Small(if (busy) "Preenchendo…" else "Preencher", filled = false, enabled = frase.isNotBlank() && !busy, modifier = Modifier.widthIn(min = 136.dp)) { send() }
        }
        // Always there, so the screen reader hears each new line.
        Box(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
            if (said.isNotEmpty()) Text(said, color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
    }
}
/** A stroke icon from an SVG path on a 24px grid, drawn like the site's icons (web/icons.tsx). */
internal fun stroke(name: String, path: String): ImageVector =
    ImageVector.Builder(name = name, defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(
            pathData = PathParser().parsePathString(path).toNodes(),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.75f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .build()

/** The same, filled: the play mark. */
internal fun filled(name: String, path: String): ImageVector =
    ImageVector.Builder(name = name, defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(pathData = PathParser().parsePathString(path).toNodes(), fill = SolidColor(Color.Black))
        .build()

internal val TodayIcon = stroke("today", "M6.5 5h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4M12 14.25a0.75 0.75 0 1 1 0 1.5a0.75 0.75 0 1 1 0-1.5")
internal val CheckIcon = stroke("check", "m5 12.5 4.5 4.5L19 7.5")
private val RefreshIcon = stroke("refresh", "M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5")
private val ExternalIcon = stroke("external", "M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10")
private val PrevIcon = stroke("prev", "m15 6-6 6 6 6")
private val NextIcon = stroke("next", "m9 6 6 6-6 6")

/** The item's mark: what it is about when the name says it, else what kind of line it makes (web Mark). */
@Composable
private fun Mark(item: QueueItem) {
    val l = LocalLedger.current
    val tint = l.muted
    Box(Modifier.size(32.dp).background(l.surface2, RoundedCornerShape(Radii.icon)), contentAlignment = Alignment.Center) {
        val vector = when (item.kind) {
            "previsto" -> TodayIcon
            "cartao" -> null
            else -> categoryIcon(item.title)
        }
        if (vector != null) Icon(vector, contentDescription = null, tint = tint, modifier = Modifier.size(16.dp))
        else Icon(
            painterResource(
                when (item.kind) {
                    "cartao" -> R.drawable.ic_card
                    "entrada", "resgate" -> R.drawable.ic_income
                    "conta-propria", "guardar" -> R.drawable.ic_repeat
                    else -> R.drawable.ic_receipt
                },
            ),
            contentDescription = null, tint = tint, modifier = Modifier.size(16.dp),
        )
    }
}

/** A choice between whole launches: one track, the picked one raised, never the Lançar fill (web fieldset.q-choice). */
@Composable
private fun Segments(labels: List<String>, picked: Int, enabled: Boolean, onPick: (Int) -> Unit) {
    val l = LocalLedger.current
    Row(
        // A light outline, not a fill: the grey "Na planilha" box below stays the only box (web .q-choice).
        Modifier.fillMaxWidth().border(1.dp, l.border, RoundedCornerShape(Radii.panel)).padding(2.dp).selectableGroup(),
    ) {
        labels.forEachIndexed { i, label ->
            val on = i == picked
            val bg by animateColorAsState(if (on) l.segOn else Color.Transparent, tween(160), label = "segment")
            val edge by animateColorAsState(if (on) l.segEdge else Color.Transparent, tween(160), label = "segment edge")
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 40.dp)
                    .shadow(if (on) 1.dp else 0.dp, RoundedCornerShape(21.dp))
                    .background(bg, RoundedCornerShape(21.dp))
                    .border(1.dp, edge, RoundedCornerShape(21.dp))
                    .selectable(on, enabled = enabled, role = Role.RadioButton) { onPick(i) }
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    color = if (on) l.text else l.muted,
                    fontWeight = if (on) FontWeight.SemiBold else FontWeight.Medium,
                    style = MaterialTheme.typography.labelLarge,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}

/** An answer read with its item's name, as the site's aria-describedby: "Lançar, Fatura Cartão Azul". */
private fun Modifier.named(label: String, name: String) = semantics { contentDescription = "$label, $name" }

/** The amount being typed, as the site's .affix.big input: Geist Medium, tabular figures. */
private val AMOUNT_FIELD = androidx.compose.ui.text.TextStyle(fontFamily = Geist, fontWeight = FontWeight.Medium, fontSize = 26.sp, lineHeight = 32.sp, fontFeatureSettings = "tnum")

/**
 * Outro valor (web OtherValue, specs/005-lancamentos): the bill's value as the bank's app shows it,
 * typed in when the bank's purchases don't explain the change. The Worker builds what it writes;
 * the payback, when the option has one, follows the value typed.
 */
@Composable
private fun OtherValue(
    launcher: Launcher,
    adjust: dev.johnlaff.neko.data.QueueAdjust,
    draft: JsonObject,
    key: String,
    /** The item's name, read with each answer ("Lançar R$ 1.950,00, Fatura Cartão Azul"). */
    name: String,
    onClose: () -> Unit,
    /** While it writes, the item's other answers (Ignorar, the choice) wait (web onPending). */
    onBusy: (Boolean) -> Unit,
    onLaunched: (String, Long) -> Unit,
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var typed by rememberSaveable(key) { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(busy) { onBusy(busy) }
    var error by remember { mutableStateOf<String?>(null) }
    val amount = toCents(typed)?.takeIf { it > 0 }
    val payback = (draft["also"] as? kotlinx.serialization.json.JsonArray).orEmpty().any {
        ((it as? JsonObject)?.get("line") as? JsonObject)?.get("date")?.jsonPrimitive?.content == adjust.due
    }
    val field = remember { FocusRequester() }
    val go = remember { FocusRequester() }
    val keyboard = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) { runCatching { field.requestFocus() } }
    // Back is Cancelar, as Esc is on the site.
    androidx.activity.compose.BackHandler(enabled = !busy, onBack = onClose)
    val colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput)
    val bad = typed.isNotBlank() && amount == null
    fun submit() {
        val value = amount ?: return
        if (busy) return
        busy = true
        error = null
        scope.launch {
            runCatching { launcher.launch(draft, key, adjust.due to value) }
                .onSuccess { id -> onLaunched(id, value) }
                .onFailure { error = reasonOf(it); busy = false }
        }
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val cover = amountCover()
        OutlinedTextField(
            visualTransformation = cover.shown,
            value = typed,
            onValueChange = { if (!busy) typed = it },
            label = { Text("Valor da fatura no app do banco") },
            singleLine = true,
            prefix = { Text("R$ ", color = l.faint) },
            placeholder = { Text("0,00", color = l.faint) },
            supportingText = {
                // A value it can't read says so first, on the field itself (TalkBack hears the error).
                Text(
                    (if (bad) "Escreva o valor como 42,50. " else "") +
                        Format.bankSaid(adjust.bank) + "." + if (payback) " ${Format.paybackFollows(adjust.ahead)}" else "",
                    color = l.muted,
                )
            },
            isError = bad,
            textStyle = AMOUNT_FIELD,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
            // Done puts the keyboard away and moves to Lançar, which says the value read: a money
            // write is that button's tap, never the keyboard's.
            keyboardActions = KeyboardActions(onDone = {
                keyboard?.hide()
                if (amount != null) runCatching { go.requestFocus() }
            }),
            colors = colors,
            modifier = Modifier.fillMaxWidth().focusRequester(field).then(cover.watch),
        )
        error?.let { Failed(it) }
        // The same row as the item's own answers: Lançar two thirds, Cancelar the rest (web .q-actions).
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen (web).
            val label = when {
                busy -> "Lançando…"
                amount != null -> "Lançar ${money(amount)}"
                else -> "Lançar"
            }
            Small(
                label, filled = true, enabled = amount != null || busy, spinning = busy,
                modifier = Modifier.weight(2f).heightIn(min = 48.dp).named(label, name).focusRequester(go), answer = true,
            ) { submit() }
            val wide = if (LocalDensity.current.fontScale >= 1.3f) Modifier else Modifier.weight(1f)
            Small("Cancelar", filled = false, enabled = !busy, modifier = wide.heightIn(min = 48.dp).named("Cancelar", name), answer = true, onClick = onClose)
        }
    }
}

@Composable
private fun QueueRow(
    item: QueueItem,
    v: TodayView,
    launcher: Launcher?,
    /** The launch's id, and the amount the toast names ("Lançado: Fatura Cartão Azul, R$ 3.259,11"). */
    onLaunched: (String, Long?) -> Unit,
    /** The picked option, kept by the deck so paging away and back never resets it (web Row). */
    choice: Int,
    onChoice: (Int) -> Unit,
    /**
     * Set after the item before it was answered: the first answer takes the focus, or, when it
     * can't be tapped (writing off), `onNoAnswer` parks it on the deck's title (web onGone).
     */
    focusFirst: Boolean,
    onFocused: () -> Unit,
    onNoAnswer: () -> Unit,
    /** Outro valor open: the deck holds still, so a page never drops what is being typed (web onTyping). */
    onTyping: (Boolean) -> Unit,
    onGone: () -> Unit,
) {
    val first = remember { FocusRequester() }
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var adjusting by rememberSaveable(item.key) { mutableStateOf(false) }
    var details by rememberSaveable(item.key) { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var launching by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val option = item.options.getOrNull(choice) ?: item.options.firstOrNull()
    val draft = option?.draft
    val lines = option?.lines.orEmpty()
    val question = item.options.all { it.draft == null }
    val canWrite = v.writing && launcher != null
    val isCard = draft?.get("type")?.jsonPrimitive?.content == "card"
    // A bill whose purchases don't add up to the change: Lançar says the bank's figure it writes (web unsure).
    val unsureBill = item.purchases.firstOrNull { !it.exact && it.lines.isNotEmpty() }
    val unsure = unsureBill != null
    // A total to check is never launched blind: with values hidden, the button shows them first.
    val blind = unsure && Format.hidden
    val context = LocalContext.current
    val oneBill = (draft?.get("bills") as? kotlinx.serialization.json.JsonArray)?.size == 1
    val name = Format.bankText(item.title)
    // Cancelar on Outro valor gives the focus back to the button that opened it (web).
    val otherFocus = remember { FocusRequester() }
    var refocus by remember { mutableStateOf(false) }
    LaunchedEffect(refocus) {
        if (refocus) {
            runCatching { otherFocus.requestFocus() }
            refocus = false
        }
    }
    LaunchedEffect(item.key, focusFirst) {
        if (focusFirst) {
            // A phone in touch mode keeps buttons out of focus: then the title takes it as well, and
            // so it does before a bank total to check, so a run of Enter never writes it (web data-check).
            val took = (question || (canWrite && draft != null && !unsure)) &&
                runCatching { first.requestFocus(FocusDirection.Enter) }.getOrDefault(false)
            if (!took) onNoAnswer()
            onFocused()
        }
    }

    // Done: the item slides off the deck (ParaLancar animates it) while Hoje reads again behind it.
    fun run(block: suspend (Launcher) -> Unit) {
        val go = launcher ?: return
        busy = true
        error = null
        scope.launch {
            runCatching { block(go) }
                .onSuccess { onGone() }
                .onFailure { error = reasonOf(it); busy = false; launching = false }
        }
    }

    // While writing, the item dims and locks; the button saying "Lançando…" stays readable.
    val dim = Modifier.graphicsLayer { alpha = if (busy) 0.6f else 1f }
    Column(
        Modifier.fillMaxWidth().semantics { if (busy) stateDescription = "Gravando" },
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(Modifier.fillMaxWidth().then(dim), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Mark(item)
            Text(Format.bankText(item.title), Modifier.weight(1f), color = l.text, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.titleMedium)
            Text(if (item.kind == "cartao") "Vence ${shortDate(item.date)}" else shortDate(item.date), color = l.faint, style = MaterialTheme.typography.labelMedium)
        }
        // Outro valor open: the form says what the bank showed; the receipt, Ignorar and the bank's
        // lines wait under it, so nothing on screen argues with the value being typed (web typing).
        val typing = adjusting && draft != null && launcher != null && isCard && item.adjust != null
        LaunchedEffect(typing) { onTyping(typing) }
        DisposableEffect(Unit) { onDispose { onTyping(false) } }
        if (item.purchases.isNotEmpty() && !typing) Box(dim) { BillChange(item.purchases, item.date, item.key, item.adjust?.due) }
        item.note?.takeIf { it.isNotBlank() }?.let { Text(it, dim, color = l.muted, style = MaterialTheme.typography.bodyMedium) }
        if (item.options.size > 1 && !question) Column(dim, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            // Its name above the track, as "Na planilha" names the box under it (web .q-choice-head);
            // read aloud before the options, as the site's legend.
            Text("O que lançar", color = l.muted, style = untrimmed(MaterialTheme.typography.labelMedium, 12, 18f))
            Segments(item.options.map { it.label }, choice, enabled = !busy, onPick = onChoice)
            // What each pick writes, one tap away, as every figure's "Como é calculado" (web .q-choice-how).
            if (item.kind == "cartao") {
                var how by remember(item.key) { mutableStateOf(false) }
                Box(Modifier.trim(top = 14.dp, bottom = 14.dp)) {
                    TextAction("Como é calculado", { how = !how }, l.faint, open = how, style = MaterialTheme.typography.bodySmall)
                }
                Reveal(how) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        BILL_CHOICE_HOW.forEach { Text(it, color = l.muted, style = MaterialTheme.typography.bodyMedium) }
                    }
                }
            }
        }
        val adjust = item.adjust
        // Outro valor writes its own figure: the bank's lines would contradict what is typed (web).
        if (lines.isNotEmpty() && !typing) Box(dim) { Impact(lines, "${item.key}|$choice") }
        if (typing && draft != null && launcher != null && adjust != null) {
            OtherValue(launcher, adjust, draft, item.key, name, { adjusting = false; refocus = true }, { busy = it }) { id, amount ->
                onLaunched(id, amount)
                onGone()
            }
        } else if (adjusting && draft != null && launcher != null && !isCard) {
            EntryForm(launcher, v.today, { adjusting = false }, { id -> onLaunched(id, null); onGone() }, draft = draft, key = item.key)
        } else if (launcher != null) {
            // Lançar fills the row; Ajustar stays beside it, and a question's two answers share it.
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (question) {
                    item.options.forEachIndexed { i, o ->
                        o.answer?.let { use ->
                            Small(o.label, filled = false, enabled = !busy, modifier = Modifier.weight(1f).heightIn(min = 48.dp).named(o.label, name).then(if (i == 0) Modifier.focusRequester(first) else Modifier), answer = true) {
                                run { it.account(item.key.removePrefix("conta:"), use) }
                            }
                        }
                    }
                } else {
                    val go = when {
                        launching -> "Lançando…"
                        blind -> "Mostrar valores para conferir"
                        unsureBill == null -> "Lançar"
                        oneBill -> "Lançar ${money(unsureBill.bill)}"
                        else -> "Lançar o total do banco"
                    }
                    // A total to check first is not the default answer: outlined beside Outro valor,
                    // so neither reads as the safe tap, as on the site.
                    Small(
                        go, filled = !unsure,
                        enabled = blind || (canWrite && draft != null && (!busy || launching)), spinning = launching,
                        modifier = Modifier.weight(2f).heightIn(min = 48.dp).named(go, name).focusRequester(first), answer = true,
                    ) {
                        if (blind) {
                            dev.johnlaff.neko.security.Privacy.toggle(context)
                            return@Small
                        }
                        if (busy) return@Small
                        val d = draft ?: return@Small
                        launching = true
                        run { onLaunched(it.launch(d, item.key), item.amount) }
                    }
                    // A third of the row; with large text, as wide as its word, so it never breaks.
                    val wide = if (LocalDensity.current.fontScale >= 1.3f) Modifier else Modifier.weight(1f)
                    if (item.adjustable && !isCard)
                        Small("Ajustar", filled = false, enabled = canWrite && !busy, modifier = wide.heightIn(min = 48.dp).named("Ajustar", name), answer = true) { adjusting = true }
                    if (isCard && item.adjust != null)
                        Small("Outro valor", filled = false, enabled = canWrite && !busy, modifier = wide.heightIn(min = 48.dp).named("Outro valor", name).focusRequester(otherFocus), answer = true) { adjusting = true }
                }
            }
        }
        error?.let { Failed(it) }
        // Detalhes to check, Ignorar to leave: both quiet, under the answer (web .q-foot).
        val cells = lines.mapNotNull { it.cell }
        val hasDetails = cells.isNotEmpty() || item.bank.isNotEmpty()
        if (!typing) Column(dim) {
            // Finger-sized targets that sit closer to the button above, like the site's negative margins.
            Row(Modifier.fillMaxWidth().trim(top = 8.dp, bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                if (hasDetails) TextAction(Format.detailsLabel(item.bank.size, cells.mapNotNull { it.date }.distinct()), { details = !details }, l.faint, open = details, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.weight(1f))
                if (launcher != null) TextAction("Ignorar", {
                    if (!busy) run {
                        it.ignore(item.key)
                        onLaunched("$IGNORED${item.key}", null)
                    }
                }, l.muted, enabled = !busy, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), modifier = Modifier.named("Ignorar", name))
            }
            if (hasDetails) Reveal(details) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    cells.forEach { c ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(c.label, Modifier.weight(1f), color = l.muted, style = MaterialTheme.typography.bodySmall)
                            Text("${money(c.before)} → ${money(c.after)}", color = l.muted, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    item.bank.forEach { m ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text("${lead(m.date)} ${Format.bankText(m.description)}", Modifier.weight(1f), color = l.muted, style = MaterialTheme.typography.bodySmall)
                            Text(
                                Format.signed(m.amount, if (m.amount > 0) '+' else '−'),
                                color = if (m.amount > 0) l.pos else l.muted,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
        }
    }
}

/** With nothing left to launch: yesterday's Saldo, the sheet's beside the bank's, and the gap (web Saldo). */
@Composable
private fun Saldo(s: SaldoView, v: TodayView, launcher: Launcher?, onLaunched: (String) -> Unit) {
    val l = LocalLedger.current
    var fixing by rememberSaveable { mutableStateOf(false) }
    val even = s.diff == 0L
    // Only the bank being late with planned lines: nothing to launch, so nothing to fix either.
    val settled = even || s.waiting.isNotEmpty()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (settled) Icon(CheckIcon, contentDescription = null, tint = l.pos, modifier = Modifier.size(22.dp))
            Text(
                if (settled) "Tudo lançado" else "${if (s.diff > 0) "Faltam" else "Sobram"} ${money(kotlin.math.abs(s.diff))} na planilha",
                color = if (settled) l.pos else l.warn,
                style = MaterialTheme.typography.headlineSmall,
            )
        }
        // Two figures side by side, split by a hairline: no box of their own inside the panel
        // (never a card in a card), as on the site.
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
            listOf("Planilha" to s.sheet, "Banco" to s.bank).forEachIndexed { i, (label, value) ->
                if (i > 0) Box(Modifier.width(1.dp).fillMaxHeight().background(l.border))
                Column(Modifier.weight(1f).padding(start = if (i == 0) 0.dp else 12.dp, end = 12.dp, top = 2.dp, bottom = 2.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(label, color = l.muted, style = MaterialTheme.typography.labelMedium)
                    Text(money(value), color = l.text, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyLarge)
                }
            }
        }
        Text("Conferido até o fim de ${shortDate(s.date)}${if (even) ": bate com o banco." else "."}", color = l.muted, style = MaterialTheme.typography.bodySmall)
        if (s.waiting.isNotEmpty())
            Text(Format.waitingText(s.waiting), color = l.muted, style = MaterialTheme.typography.bodyMedium)
        if (s.stale.isNotEmpty())
            Text("Sem atualizar hoje: ${s.stale.joinToString(", ")}. O saldo pode estar velho.", color = l.muted, style = MaterialTheme.typography.bodyMedium)
        // Banks Meu Pluggy stopped reading, said before the gap's button, as on the site; once per
        // screen: when Hoje's figure says it (there is a figure), not here again.
        if (v.stalled.isNotEmpty() && v.canSpend == null)
            Text(Format.stalledText(v.stalled), color = l.muted, style = MaterialTheme.typography.bodyMedium)
        val draft = s.draft
        if (draft != null && launcher != null && v.writing) {
            if (fixing) EntryForm(launcher, v.today, { fixing = false }, onLaunched, draft = draft)
            // The screen's one filled button; with a bank not read for days the gap may be stale,
            // so it is outlined, no default.
            else Small("Lançar a diferença", filled = v.stalled.isEmpty(), modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), answer = true) { fixing = true }
        }
    }
}

/**
 * How fresh the bank numbers are, and Atualizar: Meu Pluggy reads every bank now (about half a
 * minute) and the screen shows the news (web Refresh). With no session there, Entrar opens Meu
 * Pluggy's login in the app (MeuPluggyLogin), and the session it ends with goes to Neko.
 */
@Composable
private fun Refresh(syncedAt: String?, stalled: List<StalledBank>, launcher: Launcher?) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var reading by remember { mutableStateOf(false) }
    var answer by remember { mutableStateOf<Banks?>(null) }
    var opening by remember { mutableStateOf(false) }
    var openFailed by remember { mutableStateOf(false) }
    var signInUrl by remember { mutableStateOf<String?>(null) }
    var signedIn by remember { mutableStateOf<Boolean?>(null) }
    val needsSignIn = answer == Banks.SignIn && signedIn != true
    val url = signInUrl
    if (url != null && launcher != null) MeuPluggyLogin(url, keep = { launcher.meuPluggySession(it) }) { kept ->
        signInUrl = null
        if (kept != null) signedIn = kept
        if (kept == true) answer = null
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
            when {
                reading -> "Atualizando os bancos…"
                signedIn == true -> "Pronto, o Neko entrou no Meu Pluggy. Os bancos já estão sendo lidos."
                signedIn == false -> "O Meu Pluggy não confirmou a entrada. Tente Entrar de novo."
                openFailed -> "O Meu Pluggy não abriu. Tente mais tarde."
                needsSignIn -> "Para atualizar os bancos na hora, entre no Meu Pluggy."
                answer == Banks.NoAnswer -> "O Neko não conseguiu atualizar os bancos. O que foi lido antes continua aqui; tente mais tarde."
                answer == Banks.Failed -> "Algum banco não respondeu ao Meu Pluggy. O que foi lido antes continua aqui; tente mais tarde."
                // The read time is the oldest bank's: with a stalled one, that bank's own, so name it instead (web).
                stalled.isNotEmpty() -> Format.stalledShort(stalled)
                syncedAt != null -> "Bancos lidos ${readAtText(syncedAt).replace(' ', '\u00a0')}"
                else -> "Bancos ainda não lidos"
            },
            // One line sits in the button's 44 dp; a notice of three keeps its distance from the line above it.
            Modifier.weight(1f).padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
            color = l.faint, style = MaterialTheme.typography.bodySmall,
        )
        if (launcher == null) return@Row
        if (needsSignIn) Row(
            Modifier
                .clickable(enabled = !opening, onClickLabel = "abrir o Meu Pluggy", role = Role.Button) {
                    opening = true
                    scope.launch {
                        signInUrl = runCatching { launcher.meuPluggySignIn() }.getOrNull()
                        openFailed = signInUrl == null
                        signedIn = null
                        opening = false
                    }
                }
                .heightIn(min = 44.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            RuledText("Entrar", l.muted, MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium))
            Icon(ExternalIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(14.dp))
        }
        else Row(
            Modifier
                .clickable(enabled = !reading, role = Role.Button) {
                    reading = true
                    openFailed = false
                    scope.launch {
                        answer = runCatching { launcher.refreshBanks() }.getOrDefault(Banks.NoAnswer)
                        reading = false
                    }
                }
                .heightIn(min = 44.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (reading) Turning { Icon(RefreshIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(14.dp).graphicsLayer { rotationZ = it() }) }
            else Icon(RefreshIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(14.dp))
            RuledText("Atualizar", l.muted, MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium))
        }
    }
}

/** A turn every 800 ms while composed, as the site's spin; still when the phone asks for no animations. */
@Composable
private fun Turning(content: @Composable (angle: () -> Float) -> Unit) {
    val resolver = LocalContext.current.contentResolver
    val still = remember { Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val turn = rememberInfiniteTransition(label = "refresh").animateFloat(
        0f, 360f, infiniteRepeatable(tween(800, easing = LinearEasing)), label = "turn",
    )
    content { if (still) 0f else turn.value }
}

/** A line across the whole panel, through its padding (web .q-tail's border). */
private fun Modifier.bleed(by: androidx.compose.ui.unit.Dp) = layout { m, c ->
    val extra = by.roundToPx() * 2
    val p = m.measure(c.copy(minWidth = c.maxWidth + extra, maxWidth = c.maxWidth + extra))
    layout(c.maxWidth, p.height) { p.place(-extra / 2, 0) }
}

/**
 * Para lançar on Hoje: a deck, one item at a time (web ParaLancar). "4 de 6" between the arrows
 * says where in the whole queue, and the edges under the card say more are waiting.
 */
@Composable
fun ParaLancar(
    v: TodayView,
    launcher: Launcher?,
    /** Scroll Hoje to this panel once (the widget's "N para lançar"), then say so with `onBrought`. */
    bring: Boolean = false,
    onBrought: () -> Unit = {},
    /** The undo bar's words for what was just done: "Lançado: Fatura Cartão Azul" (web toast text). */
    onToast: (String) -> Unit = {},
    onLaunched: (String) -> Unit,
) {
    val l = LocalLedger.current
    val items = v.queue ?: return
    // Each item's picked option ("Só a fatura"), so a peek at the next item never undoes it (web choices).
    var choices by rememberSaveable { mutableStateOf(emptyMap<String, Int>()) }
    val requester = remember { BringIntoViewRequester() }
    LaunchedEffect(bring) {
        if (bring) {
            requester.bringIntoView()
            onBrought()
        }
    }
    val saldo = v.saldo
    // What was answered, by the reading of the sheet it was answered on (web answers). It stays out
    // until a newer reading says what became of it, after another tab or a turn of the phone too: a
    // read that fails never offers again what was already written. Answered items count as done, so
    // "5 de 6" never moves when Hoje is read again.
    var answered by rememberSaveable { mutableStateOf(emptyMap<String, String>()) }
    val gone = answered.filter { (k, on) -> v.readAt <= on || items.none { it.key == k } }.keys
    // Each item keeps the number it first showed up with, so skipping one and answering the next
    // never renumbers it; one that arrives later takes its place after the item before it (web seen).
    val seen = remember { mutableListOf<String>() }
    items.forEachIndexed { n, it ->
        if (it.key !in seen) seen.add(if (n == 0) 0 else seen.indexOf(items[n - 1].key) + 1, it.key)
    }
    // After a turn of the phone only the answered keys are left: they came before the rest.
    answered.keys.filter { it !in seen }.reversed().forEach { seen.add(0, it) }
    var focusNext by remember { mutableStateOf(false) }
    val left = items.filter { it.key !in gone }
    // The title takes the focus only when parked there, like the site's h2 with tabIndex -1: with
    // no answer to move to, it waits on the deck instead of dropping out of it.
    val head = remember { FocusRequester() }
    var parked by remember { mutableStateOf(false) }
    var headFocused by remember { mutableStateOf(false) }
    // A ring as the site's :focus-visible, only for a keyboard: a finger or TalkBack shows its own.
    val keyboard = LocalInputModeManager.current.inputMode == InputMode.Keyboard
    fun park() {
        parked = true
        runCatching { head.requestFocus() }
    }
    LaunchedEffect(left.isEmpty(), focusNext) {
        if (focusNext && left.isEmpty()) {
            park()
            focusNext = false
        }
    }
    // Today's launches keep it too, for Desfazer after the toast (web).
    if (items.isEmpty() && saldo == null && v.stalled.isEmpty() && !(v.writing && v.launched.isNotEmpty())) return
    var at by rememberSaveable { mutableStateOf(0) }
    var back by remember { mutableStateOf(false) }
    // An item's Outro valor is open: no paging until it is sent or Cancelar (web typing).
    var typing by remember { mutableStateOf(false) }
    val index = at.coerceIn(0, (left.size - 1).coerceAtLeast(0))
    val item = left.getOrNull(index)
    val numbered = seen.filter { k -> k in gone || left.any { it.key == k } }
    val total = numbered.size
    val under = (left.size - 1 - index).coerceIn(0, 2)
    fun go(to: Int) {
        back = to < index
        at = to
    }
    Box(Modifier.fillMaxWidth().padding(bottom = 12.dp).bringIntoViewRequester(requester)) {
        // The edges of the cards waiting, under the one in front.
        val shape = RoundedCornerShape(Radii.panel)
        listOf(2 to 22.dp, 1 to 10.dp).forEach { (n, inset) ->
            val shown by animateFloatAsState(if (under >= n) 1f else 0f, tween(200), label = "edge$n")
            Box(
                Modifier.matchParentSize()
                    .padding(horizontal = inset)
                    .graphicsLayer { translationY = (if (n == 2) 13.dp else 7.dp).toPx() * shown; alpha = shown }
                    .background(if (n == 2) l.surface.copy(alpha = 0.7f).compositeOver(l.bg) else l.surface, shape)
                    .border(1.dp, l.border, shape),
            )
        }
        Panel {
            PanelHead(
                "Para lançar",
                titleModifier = Modifier
                    .drawBehind {
                        if (headFocused && keyboard) {
                            val out = 3.dp.toPx()
                            drawRoundRect(
                                l.text, Offset(-out, -out), Size(size.width + 2 * out, size.height + 2 * out),
                                CornerRadius(10.dp.toPx()), style = Stroke(2.dp.toPx()),
                            )
                        }
                    }
                    .focusProperties { canFocus = parked }
                    .focusRequester(head)
                    .onFocusChanged {
                        headFocused = it.isFocused
                        if (!it.isFocused) parked = false
                    }
                    .focusable(),
            ) {
                // The arrows' 48dp targets reach past the title's line and the panel's edge, as the
                // site's .q-nav margins do, so the › lines up with the column and the head keeps its height.
                if (total > 1 && left.isNotEmpty() && !typing) Row(Modifier.trim(top = 12.dp, bottom = 12.dp, end = 21.dp), verticalAlignment = Alignment.CenterVertically) {
                    // At the ends an arrow stays focusable, faded and read as disabled (web aria-disabled),
                    // so a keyboard's focus never drops out of the deck there.
                    val first = index == 0
                    val last = index >= left.size - 1
                    IconButton(onClick = { if (!first) go(index - 1) }, Modifier.semantics { if (first) disabled() }) {
                        Icon(PrevIcon, contentDescription = "Anterior", tint = l.muted.copy(alpha = if (first) 0.35f else 1f), modifier = Modifier.size(18.dp))
                    }
                    val n = item?.let { numbered.indexOf(it.key) + 1 } ?: total
                    val count = "$n de $total"
                    // "5 de 6" opens the list of items, to go straight to one (web .q-jump).
                    var jumping by remember { mutableStateOf(false) }
                    Box {
                        Row(
                            Modifier.heightIn(min = 48.dp).widthIn(min = 44.dp)
                                .clip(CircleShape)
                                .clickable(role = Role.Button) { jumping = !jumping }
                                .semantics {
                                    contentDescription = Format.jumpLabel(n, total)
                                    stateDescription = if (jumping) "Aberto" else "Fechado"
                                }
                                .padding(horizontal = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(count, color = l.muted, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center)
                            Disclosure(jumping, l.muted, Modifier.size(14.dp))
                        }
                        // The site's popover: the panel's surface, its edge and a soft shadow, not Material's tint.
                        DropdownMenu(
                            expanded = jumping,
                            onDismissRequest = { jumping = false },
                            modifier = Modifier.widthIn(min = 260.dp, max = 320.dp),
                            shape = RoundedCornerShape(Radii.inner),
                            containerColor = l.surface,
                            tonalElevation = 0.dp,
                            shadowElevation = 8.dp,
                            border = androidx.compose.foundation.BorderStroke(1.dp, l.border),
                        ) {
                            left.forEachIndexed { k, it ->
                                val now = k == index
                                DropdownMenuItem(
                                    text = {
                                        // The name takes what the amount leaves, so two bills of one bank still read apart.
                                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                            // The number "5 de 6" gave it, so the list and the count agree (web .num).
                                            Text(
                                                "${numbered.indexOf(it.key) + 1}", Modifier.widthIn(min = 16.dp),
                                                color = l.faint, style = MaterialTheme.typography.bodyMedium, maxLines = 1, softWrap = false,
                                            )
                                            Text(
                                                Format.bankText(it.title), Modifier.weight(1f),
                                                color = l.text, fontWeight = if (now) FontWeight.SemiBold else FontWeight.Normal,
                                                style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                                            )
                                            it.amount?.let { a -> Text(money(a), color = l.muted, style = MaterialTheme.typography.bodyMedium, maxLines = 1, softWrap = false) }
                                        }
                                    },
                                    onClick = {
                                        go(k)
                                        jumping = false
                                    },
                                    // The item in front, marked as the choice already made (web aria-current).
                                    modifier = Modifier
                                        .padding(horizontal = 6.dp)
                                        // Concentric with the menu: its 16 less its 6 of padding.
                                        .clip(RoundedCornerShape(10.dp))
                                        .then(if (now) Modifier.background(l.pill) else Modifier)
                                        .semantics { selected = now },
                                )
                            }
                        }
                    }
                    // Where the deck is, said after each page or pick, as the site's hidden live line.
                    Box(Modifier.size(0.dp).semantics {
                        liveRegion = LiveRegionMode.Polite
                        item?.let { contentDescription = "$count, ${Format.bankText(it.title)}" }
                    })
                    IconButton(onClick = { if (!last) go(index + 1) }, Modifier.semantics { if (last) disabled() }) {
                        Icon(NextIcon, contentDescription = "Próximo", tint = l.muted.copy(alpha = if (last) 0.35f else 1f), modifier = Modifier.size(18.dp))
                    }
                }
            }
            if (item == null) {
                if (saldo != null) Saldo(saldo, v, launcher) { onToast("Lançado na planilha"); onLaunched(it) }
            } else AnimatedContent(
                // A swipe sideways goes to the next or the previous item, like the arrows.
                modifier = Modifier.pointerInput(index, left.size, typing) {
                    var dx = 0f
                    detectHorizontalDragGestures(
                        onDragStart = { dx = 0f },
                        onDragEnd = {
                            if (typing) return@detectHorizontalDragGestures
                            val far = 64.dp.toPx()
                            if (dx < -far && index < left.size - 1) go(index + 1)
                            else if (dx > far && index > 0) go(index - 1)
                        },
                    ) { _, amount -> dx += amount }
                },
                targetState = item,
                contentKey = { it.key },
                transitionSpec = {
                    val from = if (back) -1 else 1
                    (slideInHorizontally(tween(Motion.ENTER_MS, easing = Motion.Enter)) { from * it / 12 } + fadeIn(tween(Motion.ENTER_MS)))
                        .togetherWith(slideOutHorizontally(tween(Motion.EXIT_MS, easing = Motion.Exit)) { -from * it / 12 } + fadeOut(tween(Motion.EXIT_MS, easing = Motion.Exit)))
                        .using(SizeTransform(clip = false))
                },
                label = "deck",
            ) { shown ->
                val name = Format.bankText(shown.title)
                QueueRow(
                    shown, v, launcher,
                    { id, amount ->
                        onToast(if (id.startsWith(IGNORED)) "Ignorado: $name" else "Lançado: $name" + (amount?.let { ", ${money(it)}" } ?: ""))
                        onLaunched(id)
                    },
                    choices[shown.key] ?: 0, { choices = choices + (shown.key to it) },
                    // Only the item coming in: the one leaving still has its Lançar enabled.
                    focusFirst = focusNext && shown.key == item.key, onFocused = { focusNext = false }, onNoAnswer = ::park,
                    onTyping = { if (shown.key == item.key) typing = it },
                ) {
                    back = false
                    answered = answered + (shown.key to v.readAt)
                    // The next item's first answer takes the focus, so a run of items goes tap by tap.
                    focusNext = true
                }
            }
            if (!v.writing && left.isNotEmpty())
                Text("Para lançar daqui, ligue Lançar pelo Neko em Ajustes.", color = l.muted, style = MaterialTheme.typography.bodyMedium)
            // A quiet queue is not news when a bank stopped being read: Atualizar sits right below.
            // Over the Saldo the note sits in it, before its button. Said once per screen: with Hoje's
            // figure there, it says it.
            if (v.stalled.isNotEmpty() && v.canSpend == null && (item != null || saldo == null))
                Text(Format.stalledText(v.stalled), color = l.muted, style = MaterialTheme.typography.bodyMedium)
            Column {
                Box(Modifier.bleed(16.dp).height(1.dp).background(l.border))
                // Said above in this panel, the stall leaves the foot to the read time it explains (web).
                Refresh(v.bankSyncedAt, if (v.canSpend != null) v.stalled else emptyList(), launcher)
                if (launcher != null) History(if (v.writing) v.launched else emptyList(), v.ignored, launcher) { onToast(it); onLaunched(NOTICE) }
            }
        }
    }
}

/**
 * Today's launches and what Ignorar set aside, behind one quiet line at the foot (web History):
 * "2 lançados hoje · 1 ignorado", two histories, one tap. Atualizar stays out of it, in sight. With
 * both inside, each list carries its name.
 */
@Composable
private fun androidx.compose.foundation.layout.ColumnScope.History(
    launched: List<dev.johnlaff.neko.data.LaunchedItem>,
    ignored: List<IgnoredItem>,
    launcher: Launcher,
    onNotice: (String) -> Unit,
) {
    val label = Format.historyCount(launched.size, ignored.size)
    if (label.isEmpty()) return
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    val both = launched.isNotEmpty() && ignored.isNotEmpty()
    Box(Modifier.trim(top = 14.dp, bottom = 12.dp)) {
        TextAction(label, { open = !open }, l.faint, open = open, style = MaterialTheme.typography.bodySmall)
    }
    Reveal(open) {
        Column {
            // A step under the line before the first list's name, as on the site.
            if (both) Spacer(Modifier.height(8.dp))
            if (launched.isNotEmpty()) Launched(launched, launcher, both, onNotice)
            if (ignored.isNotEmpty()) {
                // Room between the two lists, as the site's margin over the second name (.q-group).
                if (both) Spacer(Modifier.height(12.dp))
                Ignored(ignored, launcher, both)
            }
        }
    }
}

/** A list's name inside History, when both lists are there (web .q-group). */
@Composable
private fun GroupName(text: String) =
    Text(text, color = LocalLedger.current.faint, style = MaterialTheme.typography.labelSmall)

/**
 * Today's launches (web Launched): each one undone after its toast is gone, while its cells still
 * hold what Neko wrote; otherwise the line says the sheet changed.
 */
@Composable
private fun Launched(
    items: List<dev.johnlaff.neko.data.LaunchedItem>,
    launcher: Launcher,
    titled: Boolean,
    onNotice: (String) -> Unit,
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    Column {
        if (titled) GroupName("Lançados hoje")
        items.forEach { i ->
            val title = Format.bankText(i.title)
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f)) {
                    Text("$title · ${money(i.amount)}", color = l.text, style = MaterialTheme.typography.bodySmall)
                    Text(i.where, color = l.faint, style = MaterialTheme.typography.labelSmall)
                    // Under the day, so a long name keeps the row's width at any text size (web).
                    if (i.changed) Text("Mudou na planilha · desfaça lá", color = l.faint, style = MaterialTheme.typography.labelSmall)
                }
                // Ink and underlined, as every text action (the site's text-link); its word on the
                // panel's right edge, as Ignorar and Atualizar above it.
                if (!i.changed) TextAction(
                    if (busy == i.entryId) "Desfazendo…" else "Desfazer",
                    {
                        if (busy == null) {
                            busy = i.entryId
                            error = null
                            scope.launch {
                                runCatching { launcher.undo(i.entryId) }
                                    .onSuccess { onNotice(if (it) "Desfeito: $title, ${money(i.amount)}" else "A planilha mudou depois. Desfaça direto na planilha.") }
                                    .onFailure { error = reasonOf(it) }
                                busy = null
                            }
                        }
                    },
                    color = l.text,
                    enabled = busy == null,
                    modifier = Modifier.semantics { contentDescription = "Desfazer $title" },
                )
            }
        }
        error?.let { Failed(it) }
    }
}

/** What Ignorar set aside: any of it comes back after Desfazer is gone (as on the site). */
@Composable
private fun Ignored(items: List<IgnoredItem>, launcher: Launcher, titled: Boolean) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Column {
        if (titled) GroupName("Ignorados")
        items.forEach { i ->
            val title = Format.bankText(i.title)
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("${lead(i.date)} $title", Modifier.weight(1f), color = l.muted, style = MaterialTheme.typography.bodySmall)
                TextAction(
                    "Trazer de volta",
                    {
                        if (!busy) {
                            busy = true
                            error = null
                            scope.launch {
                                runCatching { launcher.undo("$IGNORED${i.key}") }.onFailure { error = reasonOf(it) }
                                busy = false
                            }
                        }
                    },
                    color = l.text,
                    enabled = !busy,
                    modifier = Modifier.semantics { contentDescription = "Trazer de volta $title" },
                )
            }
        }
        // As on the site: a failed return says why, under the list.
        error?.let { Failed(it) }
    }
}

/**
 * Desfazer, over the dock, for a few seconds after each launch. Each step of `ask` presses it, as
 * the Z key does on the screen around it (web aria-keyshortcuts="Z").
 */
@Composable
fun UndoBar(
    entryId: String?,
    launcher: Launcher?,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
    done: String = "Lançado na planilha",
    ask: Int = 0,
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var text by remember(entryId) { mutableStateOf(if (entryId != null) done else null) }
    var busy by remember(entryId) { mutableStateOf(false) }
    var id by remember(entryId) { mutableStateOf(entryId) }
    // Longer when the system asks for it (TalkBack, a user's "time to take action" setting).
    val a11y = androidx.compose.ui.platform.LocalAccessibilityManager.current
    LaunchedEffect(entryId, text, busy) {
        if (text == null || busy) return@LaunchedEffect
        delay(a11y?.calculateRecommendedTimeoutMillis(UNDO_MS, containsIcons = false, containsText = true, containsControls = true) ?: UNDO_MS)
        onDone()
    }
    fun undoNow() {
        val undoing = id
        if (busy || undoing == null || undoing == NOTICE || launcher == null) return
        busy = true
        scope.launch {
            text = runCatching { launcher.undo(undoing) }.fold(
                { if (it) Format.undoneText(done) else "A planilha mudou depois. Desfaça direto na planilha." },
                ::reasonOf,
            )
            id = null
            busy = false
        }
    }
    // A key pressed before this launch is not an answer to it.
    val asked = remember(entryId) { ask }
    LaunchedEffect(ask) { if (ask > asked) undoNow() }
    val shown = text ?: return
    Row(
        modifier
            .fillMaxWidth()
            .background(l.text, RoundedCornerShape(Radii.inner))
            .padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(shown, Modifier.weight(1f), color = l.bg, style = MaterialTheme.typography.bodyMedium)
        val undoing = id
        if (undoing != null && undoing != NOTICE && launcher != null) {
            TextAction(if (busy) "Desfazendo…" else "Desfazer", ::undoNow, l.bg)
        }
    }
}
