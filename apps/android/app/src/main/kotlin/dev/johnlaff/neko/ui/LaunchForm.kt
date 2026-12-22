package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.MiaEntry
import dev.johnlaff.neko.data.QueueLine
import dev.johnlaff.neko.ui.Format.fromCents
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.toCents
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/* An entry before it is written, by hand or adjusted (specs/005-lancamentos, as web/lancar/EntryForm.tsx). */

/**
 * A field with no frame of its own: `decoration` draws around the text, and says its name inside,
 * so a screen reader hears both as one. `covers`: it holds an amount, dots while values are hidden.
 */
@Composable
internal fun PlainField(
    value: String,
    onValueChange: (String) -> Unit,
    style: TextStyle,
    placeholder: String,
    modifier: Modifier = Modifier,
    covers: Boolean = false,
    readOnly: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
    actions: KeyboardActions = KeyboardActions.Default,
    decoration: @Composable (focused: Boolean, input: @Composable () -> Unit) -> Unit,
) {
    val l = LocalLedger.current
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val cover = if (covers) amountCover() else null
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth().then(cover?.watch ?: Modifier),
        readOnly = readOnly,
        textStyle = style.copy(color = l.text),
        keyboardOptions = keyboard,
        keyboardActions = actions,
        singleLine = true,
        visualTransformation = cover?.shown ?: VisualTransformation.None,
        interactionSource = source,
        cursorBrush = SolidColor(l.text),
    ) { input ->
        decoration(focused) {
            Box {
                if (value.isEmpty()) Text(placeholder, color = l.faint, style = style, maxLines = 1)
                input()
            }
        }
    }
}

/** The quiet box of a field on a card or a sheet; it takes the ink border while it is typed in. */
@Composable
internal fun FieldBox(focused: Boolean, modifier: Modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp), content: @Composable () -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.inner)
    Box(
        Modifier.fillMaxWidth().background(l.surface2, shape)
            .border(1.5.dp, if (focused) l.text else Color.Transparent, shape).then(modifier),
        contentAlignment = Alignment.CenterStart,
    ) { content() }
}

/** "R$" before the value typed, on its baseline. */
@Composable
internal fun Priced(sign: TextStyle, input: @Composable () -> Unit) = Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
    Text("R$", Modifier.alignByBaseline().clearAndSetSemantics {}, color = LocalLedger.current.muted, style = sign)
    Box(Modifier.weight(1f).alignByBaseline()) { input() }
}

/**
 * What a draft still being typed would write. `gap`: why the lines have no value yet, for a screen
 * reader. `why`: no answer came, or the Worker said no (`refused`: the sheet has no such day), and
 * then there is nothing to launch.
 */
internal class Preview(val lines: List<QueueLine>, val gap: String? = null, val why: String? = null, val refused: Boolean = false)

/** The value is typed, and the Worker is working the lines out. */
private const val ASKING = "calculando"

/** The Worker's answer to a draft: its lines, or why there are none. */
private class Previewed(val draft: JsonObject, val adjust: Pair<String, Long>?, val lines: List<QueueLine>?, val why: String? = null, val refused: Boolean = false)

/** How long the typing rests before the Worker is asked. */
private const val PREVIEW_MS = 250L

/**
 * Before → after for what is typed so far (POST /api/entries/lines: the site works it out on its
 * own, the app asks). A figure on its way is "—", never the one before it. The name changes no
 * figure, so the box does not wait for it.
 */
@Composable
internal fun rememberPreview(
    launcher: Launcher,
    draft: JsonObject?,
    key: String?,
    adjust: Pair<String, Long>? = null,
    /** The lines to show with "—" before there is an answer. */
    seed: List<QueueLine> = emptyList(),
): Preview {
    fun named(d: JsonObject): JsonObject =
        if (d["description"]?.jsonPrimitive?.content.isNullOrBlank() && "description" in d) JsonObject(d + ("description" to JsonPrimitive("Sem nome"))) else d
    fun JsonObject.without(vararg names: String) = filterKeys { it !in names }
    var last by remember { mutableStateOf<Previewed?>(null) }
    fun Previewed.answers(d: JsonObject) = adjust == this.adjust && this.draft.without("description") == d.without("description")
    LaunchedEffect(draft, adjust) {
        if (draft == null || last?.answers(draft) == true) return@LaunchedEffect
        delay(PREVIEW_MS)
        last = try {
            Previewed(draft, adjust, launcher.lines(named(draft), key, adjust))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            val refused = e is ApiException && e.code == "write"
            Previewed(draft, adjust, null, if (refused) reasonOf(e) else Learn.Launch.UNSEEN, refused)
        }
    }
    val answer = last
    fun Previewed.sameDay(d: JsonObject) = this.draft.without("description", "amount") == d.without("description", "amount")
    // Another day or way of paying: not even what is there now holds.
    fun held(d: JsonObject) =
        if (answer?.lines == null) seed
        else if (answer.sameDay(d)) answer.lines
        else answer.lines.map { it.copy(before = null) }
    return when {
        draft == null -> Preview(seed, gap = "falta o valor")
        // Another value for a day the sheet does not have: still no, while the Worker is asked.
        answer == null || !answer.answers(draft) && !(answer.refused && answer.sameDay(draft)) -> Preview(held(draft), gap = ASKING)
        answer.lines != null -> Preview(answer.lines)
        else -> Preview(if (answer.refused) emptyList() else seed, gap = "sem prévia", why = answer.why, refused = answer.refused)
    }
}

/** What the sheet of an entry is for: the title it wears, and what it lets change (web EntryUse). */
internal sealed interface EntryUse {
    /** By hand: how it was paid, the parcels, the sentence for Mia. */
    data object Hand : EntryUse
    /** An item of Para lançar (Ajustar): its value, day and name. `lines`: what it writes as it came. */
    data class Adjust(val draft: JsonObject, val key: String, val lines: List<QueueLine>) : EntryUse
    /** The Saldo's difference, as an entry by hand already filled in. */
    data class Saldo(val draft: JsonObject) : EntryUse
    /** The payday's tip, which opens it inside itself: a value for the reserve, ready to confirm. */
    data class Save(val draft: JsonObject) : EntryUse
}

/** How it was paid: each kind of the method with its own icon, always the same one. */
private val HOW = listOf("diario" to "Pix ou débito", "cartao" to "Cartão", "entrada" to "Entrada", "conta" to "Conta fixa")

private val PARCELS = listOf(1, 2, 3, 6, 10, 12)

@Composable
private fun HowIcon(kind: String, ink: Color) {
    val size = Modifier.size(16.dp)
    if (kind == "diario") Icon(PixIcon, contentDescription = null, tint = ink, modifier = size)
    else Icon(
        painterResource(when (kind) { "cartao" -> R.drawable.ic_card; "entrada" -> R.drawable.ic_income; else -> R.drawable.ic_repeat }),
        contentDescription = null, tint = ink, modifier = size,
    )
}

/** A card's logo on its chip: small, on its own colours. */
@Composable
private fun ChipCard(name: String) {
    val l = LocalLedger.current
    val bank = institutionOf(name)
    Tile(20.dp, if (bank != null) Color(bank.bg) else l.surface3, RoundedCornerShape(6.dp)) {
        if (bank != null) Icon(painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(14.dp))
        else Text(monogram(name), Modifier.clearAndSetSemantics {}, color = l.muted, style = MaterialTheme.typography.labelSmall.copy(fontSize = 9.sp))
    }
}

/**
 * The entry over the screen it came from. The launch belongs to whoever opened it (`launch`), so
 * closing the sheet while it writes loses nothing: the answer still arrives there.
 */
@Composable
internal fun EntrySheet(
    use: EntryUse,
    launcher: Launcher,
    today: String,
    cards: List<String>,
    launch: Action,
    onClose: () -> Unit,
    /** The draft as it is on screen, to be written by whoever opened the sheet. */
    onLaunch: (JsonObject) -> Unit,
) = Sheet(if (use is EntryUse.Adjust) "Ajustar" else "Lançar à mão", onClose, named = true) {
    EntryForm(use, launcher, today, cards, launch, onLaunch = onLaunch)
}

/**
 * The value big, as on a calculator, how it was paid, the name and the day, and what goes to the
 * sheet, before → after, while it is filled in.
 */
@Composable
internal fun EntryForm(
    use: EntryUse,
    launcher: Launcher,
    today: String,
    cards: List<String>,
    launch: Action,
    /** Told the amount as it is typed, null while the field has none. */
    onAmount: (Long?) -> Unit = {},
    /** Outside a sheet, which has its Fechar: the way out, next to Lançar. */
    onCancel: (() -> Unit)? = null,
    onLaunch: (JsonObject) -> Unit,
) {
    val l = LocalLedger.current
    val draft = when (use) {
        EntryUse.Hand -> null
        is EntryUse.Adjust -> use.draft
        is EntryUse.Saldo -> use.draft
        is EntryUse.Save -> use.draft
    }
    // The entry is known, and only its value, day and name can change.
    val adjusting = use is EntryUse.Adjust || use is EntryUse.Save
    fun held(name: String) = draft?.get(name)?.jsonPrimitive
    val drafted = draft != null && held("type")?.content == "new"
    var typed by rememberSaveable { mutableStateOf(fromCents(held("amount")?.longOrNull)) }
    // Empty: a sentence that left it open asks the owner to pick one.
    var how by rememberSaveable { mutableStateOf(if (drafted) held("kind")?.content ?: "diario" else "diario") }
    var card by rememberSaveable { mutableStateOf((if (drafted) held("card")?.content else null) ?: cards.firstOrNull()) }
    var count by rememberSaveable { mutableIntStateOf((if (drafted) held("installments")?.intOrNull else null) ?: 1) }
    var date by rememberSaveable { mutableStateOf(held("date")?.content ?: today) }
    var name by rememberSaveable { mutableStateOf(held("description")?.content ?: "") }
    val amount = toCents(typed)?.takeIf { it > 0 }
    val first = remember { FocusRequester() }
    // With values hidden, a value brought from the item stays under its dots until the owner goes
    // into the field: opening the sheet does not do it for them. The tip's value comes to be
    // confirmed, so its keyboard waits too.
    LaunchedEffect(Unit) { if (use == EntryUse.Hand || (use !is EntryUse.Save && !Format.hidden)) runCatching { first.requestFocus() } }

    val built = if (amount == null || (!adjusting && how.isEmpty()) || (how == "cartao" && card == null)) null
    else if (adjusting && draft != null) JsonObject(
        draft + mapOf("amount" to JsonPrimitive(amount), "date" to JsonPrimitive(date), "description" to JsonPrimitive(name.trim())),
    ) else buildJsonObject {
        put("type", "new")
        put("kind", how)
        if (how == "cartao") {
            put("card", card)
            put("installments", count)
        }
        put("amount", amount)
        put("date", date)
        put("description", name.trim())
    }
    val adjusted = use as? EntryUse.Adjust
    val preview = rememberPreview(launcher, built, adjusted?.key, seed = adjusted?.lines.orEmpty())
    // What still keeps Lançar off, said over it; and a day outside this month, said before it goes.
    val missing = when {
        amount == null -> if (typed.isBlank()) "Falta o valor" else "Escreva o valor como 42,50"
        !adjusting && how.isEmpty() -> "Escolha o tipo"
        name.isBlank() -> "Falta o nome"
        else -> null
    }
    // The Worker said no: there is no day in the sheet to write on.
    val ready = missing == null && !preview.refused
    val note = when {
        missing != null -> missing.takeIf { typed.isNotEmpty() || name.isNotEmpty() }
        preview.why != null -> preview.why
        date > today -> "Vai para ${shortDate(date)}, um dia que ainda não chegou"
        date.take(7) != today.take(7) -> "Vai para ${shortDate(date)}, fora deste mês"
        else -> null
    }
    val fill = launcher.fill.takeIf { use == EntryUse.Hand }

    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        // A new sentence replaces every field, so nothing from the last one stays behind.
        if (fill != null) SaySentence(first, cards, fill) { e ->
            typed = fromCents(e.amount)
            how = e.kind ?: ""
            if (e.kind == "cartao" && e.card != null) card = e.card
            count = if (e.kind == "cartao") e.installments ?: 1 else 1
            date = e.date ?: today
            name = e.description?.take(80) ?: ""
        }
        val width = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() }
        val big = minOf(44f, width.value * 0.12f)
        PlainField(
            value = typed,
            onValueChange = {
                typed = it
                onAmount(toCents(it))
            },
            style = LaunchType.amount.copy(fontSize = big.sp, lineHeight = (big * 1.1f).sp, letterSpacing = (-0.045).em),
            placeholder = "0,00",
            covers = true,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next),
            modifier = if (fill == null) Modifier.focusRequester(first) else Modifier,
        ) { focused, input ->
            Box(
                Modifier.fillMaxWidth().semantics { contentDescription = "Valor" }
                    .drawBehind { if (focused) drawRect(l.text, Offset(0f, size.height - 1.5.dp.toPx())) }
                    .padding(vertical = 4.dp),
            ) { Priced(LaunchType.note.copy(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Medium), input) }
        }
        if (!adjusting) {
            Chips("Tipo") {
                HOW.forEach { (kind, label) ->
                    // A card takes purchases once its closing day is set: before that the bill would be a guess.
                    if (kind != "cartao" || cards.isNotEmpty()) LaunchChip(label, how == kind, { HowIcon(kind, it) }) { how = kind }
                }
            }
            if (how == "cartao") {
                Chips("Cartão") { cards.forEach { c -> LaunchChip(c, card == c, { ChipCard(c) }, start = 10.dp) { card = c } } }
                Chips("Parcelas") {
                    (PARCELS + count).distinct().sorted().forEach { n -> LaunchChip(if (n == 1) "À vista" else "$n×", count == n) { count = n } }
                }
            }
        }
        PlainField(
            value = name,
            onValueChange = { if (it.length <= 80) name = it },
            style = LaunchType.name.copy(fontSize = 17.sp, lineHeight = 24.sp),
            placeholder = "Padaria",
            keyboard = KeyboardOptions(imeAction = ImeAction.Done),
        ) { focused, input ->
            FieldBox(focused) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("Nome", color = l.muted, style = LaunchType.sub)
                    input()
                }
            }
        }
        DayPicks(date, today) { date = it }
        if (preview.lines.isEmpty() && preview.gap == ASKING) QuietBox { Text("Vendo como fica na planilha…", color = l.muted, style = boxStyle()) }
        ChangeBox(preview.lines, gap = preview.gap)
        launch.error?.let { Failed(it) }
        Column {
            // Always there, so a screen reader hears each new line; with nothing to say it takes no room.
            Box(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
                note?.let { Text(it, Modifier.padding(bottom = 16.dp), color = l.faint, style = LaunchType.sub) }
            }
            // The figure as read, so "1950.00" can't go in as R$ 195.000,00 unseen.
            Answers {
                Answer(
                    if (launch.busy) "Lançando…" else Format.goText("Lançar", amount.takeIf { missing == null }), Modifier.weight(1f),
                    filled = true, enabled = ready || launch.busy, busy = launch.busy,
                ) { if (built != null && ready) onLaunch(built) }
                if (onCancel != null) Answer("Cancelar", enabled = !launch.busy, onClick = onCancel)
            }
        }
    }
}

/** Hoje and Ontem a tap each, where nearly every line falls; any other day in the phone's picker. */
@Composable
private fun DayPicks(iso: String, today: String, onPick: (String) -> Unit) {
    val yesterday = LocalDate.parse(today).minusDays(1).toString()
    var picking by rememberSaveable { mutableStateOf(false) }
    val other = iso != today && iso != yesterday
    Chips("Dia") {
        LaunchChip("Hoje", iso == today) { onPick(today) }
        LaunchChip("Ontem", iso == yesterday) { onPick(yesterday) }
        LaunchChip(
            if (other) Format.dayLabel(iso, today) else "Outro dia", other,
            { Icon(TodayIcon, contentDescription = null, tint = it, modifier = Modifier.size(16.dp)) },
        ) { picking = true }
    }
    if (picking) PickDay(iso, onDismiss = { picking = false }, onPick = onPick)
}

/**
 * Lançar com a Mia (Fase 4): one sentence fills the fields below; the owner checks them and taps
 * Lançar as always. Shown only while Mia is on and not resting for the month.
 */
@Composable
private fun SaySentence(field: FocusRequester, cards: List<String>, fill: suspend (String, List<String>) -> MiaEntry?, onFill: (MiaEntry) -> Unit) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    var frase by rememberSaveable { mutableStateOf("") }
    // The sentence the fields hold now: "Preenchido" stays until another one is written.
    var filled by rememberSaveable { mutableStateOf<String?>(null) }
    var said by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val text = frase.trim()

    fun send() {
        if (text.isEmpty() || busy) return
        busy = true
        said = null
        scope.launch {
            try {
                val e = fill(text, cards)
                if (e == null) said = Learn.Launch.NOT_UNDERSTOOD
                else {
                    onFill(e)
                    filled = text
                    // The keyboard closes, so the filled fields and Lançar show.
                    focus.clearFocus()
                }
            } catch (c: CancellationException) {
                throw c
            } catch (t: Throwable) {
                said = if ((t as? ApiException)?.status == 429) Learn.Launch.RESTING else Learn.Launch.SILENT
            } finally {
                busy = false
            }
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        PlainField(
            value = frase,
            onValueChange = { if (it.length <= 300) frase = it },
            style = LaunchType.note.copy(fontSize = 16.sp, lineHeight = 24.sp),
            placeholder = "Padaria 12,50 no Pix",
            covers = true,
            // Go here fills the form; it must not launch it.
            keyboard = KeyboardOptions(imeAction = ImeAction.Go),
            actions = KeyboardActions(onGo = { send() }),
            modifier = Modifier.focusRequester(field),
        ) { focused, input ->
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(Learn.Launch.SAY, color = l.muted, style = LaunchType.note)
                FieldBox(focused, Modifier.heightIn(min = 48.dp).padding(horizontal = 14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        MiaMark(24.dp)
                        Box(Modifier.weight(1f)) { input() }
                        if (text.isNotEmpty() && text == filled) Row(
                            // The same words the site says, with what comes next.
                            Modifier.clearAndSetSemantics {
                                contentDescription = "Preenchido. Confira e lance."
                                liveRegion = LiveRegionMode.Polite
                            },
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(CheckIcon, contentDescription = null, tint = l.pos, modifier = Modifier.size(14.dp))
                            Text("Preenchido", color = l.muted, style = LaunchType.sub)
                        } else if (text.isNotEmpty()) TextAction(if (busy) "Preenchendo…" else "Preencher", ::send, l.text, style = LaunchType.action)
                    }
                }
            }
        }
        said?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = l.faint, style = LaunchType.sub) }
    }
}
