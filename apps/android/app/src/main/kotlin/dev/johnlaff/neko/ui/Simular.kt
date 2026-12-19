package dev.johnlaff.neko.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.traversalIndex
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.ScenarioChange
import dev.johnlaff.neko.data.ScenarioChangeEffect
import dev.johnlaff.neko.data.ScenarioDay
import dev.johnlaff.neko.data.ScenarioEffect
import dev.johnlaff.neko.data.ScenarioPoint
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.dayLabel
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.roundMoney
import dev.johnlaff.neko.ui.Format.toCents
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.roundToLong
import kotlin.math.sign
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

/** Asks the Worker for every pace's answer, the one to open on first; throws when offline. */
typealias AskScenarios = suspend (List<ScenarioChange>) -> List<ScenarioView>

/** How Brazilian stores usually split a card purchase. */
private val PARCELS = listOf(1, 2, 3, 6, 10, 12)
/** Money in or out once, or on the same day for months (a freela, a loan's parcels). */
private val REPEATS = listOf(1, 3, 12, 24)
/** The engine's MAX_CHANGES. */
private const val MAX_CHANGES = 8
/** Past this a typo, not a plan: R$ 10 milhões. */
private const val MAX_AMOUNT = 1_000_000_000L
/** Waits for typing to pause before asking the Worker. */
private const val TYPING_PAUSE = 300L
/**
 * An amount as the owner writes it, also half typed: `250`, `1.500,50`, `1.500,`. A dot after the
 * comma, a sign or a letter is a typo, and it says so at once, as on the site.
 */
private val PT_MONEY = Regex("""^\d[\d.]*(,\d{0,2})?$""")

private val PACE_LABEL = mapOf("planilha" to "Só a planilha", "teto" to "Teto", "media" to "Média")

/** Which of the chips on screen add the day to day: only those, so the text never names a missing one. */
private fun adders(paces: List<String>): List<String> {
    val on = paces.filter { it != "planilha" }.map { PACE_LABEL[it] ?: it }
    if (on.isEmpty()) return emptyList()
    return listOf("${on.joinToString(" e ")} ${if (on.size > 1) "somam" else "soma"} esse gasto.")
}
/** How each answer starts, so the premise is never in another panel than the number. */
private val PACE_LEAD = mapOf("planilha" to "Só com a planilha", "teto" to "Gastando o teto", "media" to "Gastando a média")
private val KIND_LABEL = mapOf("compra" to "Compra", "entrada" to "Entrada", "saida" to "Saída")
/** One change on its own is the subject of the answer's sentence. */
private val KIND_NOUN = mapOf("compra" to "A compra", "entrada" to "A entrada", "saida" to "A saída")
/** Where a purchase's parcels go when the pace already fills the month. */
private val PACE_IN = mapOf("teto" to "no teto", "media" to "na média")
/** What the bills alone already take, in the months the day to day gets nothing. */
private val PACE_ALL = mapOf("teto" to "o teto todo", "media" to "a média toda")

/** One "E se…" line as typed; kept across a rotation, forgotten when the screen closes. */
@Serializable
data class SimRow(val key: Int, val kind: String, val typed: String = "", val count: Int = 1, val date: String = "")

private val RowsSaver = Saver<List<SimRow>, String>(
    save = { json.encodeToString(ListSerializer(SimRow.serializer()), it) },
    restore = { json.decodeFromString(ListSerializer(SimRow.serializer()), it) },
)

/**
 * "dez", or "dez 2027" when it is not this year: the same month in every place on the screen,
 * never broken across two lines.
 */
private fun monthLabel(year: Int, month: Int, today: String) =
    monthName(month).take(3) + if (year.toString() == today.take(4)) "" else "\u00a0$year"

/** "12 mai 2027" in one piece: a date never breaks across lines in a sentence. */
private fun dayOf(iso: String, today: String) = dayLabel(iso, today).replace(' ', '\u00a0')

private fun monthOf(yyyyMm: String, today: String) = monthLabel(yyyyMm.take(4).toInt(), yyyyMm.substring(5, 7).toInt(), today)

/** The typed amount in cents, or null while it is empty, malformed or past any plan. */
private fun amountOf(typed: String): Long? {
    val t = typed.trim()
    if (!PT_MONEY.matches(t)) return null
    return toCents(t)?.takeIf { it in 1..MAX_AMOUNT }
}

/** A line that says enough to simulate, with the line it came from. */
private data class Asked(val key: Int, val kind: String, val change: ScenarioChange)

/** The lines that say enough to simulate: an amount, and for money in or out a day from today on. */
private fun changesOf(rows: List<SimRow>, today: String?, card: Boolean): List<Asked> =
    rows.mapNotNull { r ->
        val amount = amountOf(r.typed) ?: return@mapNotNull null
        if (r.kind == "compra") {
            if (card) Asked(r.key, r.kind, ScenarioChange("compra", amount, count = r.count)) else null
        } else {
            val iso = isoDate(r.date, today?.take(4) ?: "") ?: return@mapNotNull null
            if (today == null || iso < today) null else Asked(r.key, r.kind, ScenarioChange(r.kind, amount, date = iso, months = r.count))
        }
    }

/** Nothing moved: say it does not move it, never "tira R$ 0". Under a real the cents show. */
private fun none(d: Long) = d == 0L

/** The amount as roundMoney writes it, in cents: two effects that read the same are said once. */
private fun asWritten(d: Long): Long = if (d != 0L && abs(d) < 100) d else d.sign * Math.round(abs(d) / 100.0) * 100

/**
 * "As mudanças tiram R$ 300 do menor saldo e R$ 1.800 do saldo final", with no period, so the
 * caller goes on. With one change it is that change, in the singular ("A compra tira…"), and
 * "Sozinha, tira…" in its own line. The same amount on both reads once: "…do menor saldo e do
 * saldo final"; nothing at all is "não mexe no saldo".
 */
internal fun deltaSentence(lowest: Long, end: Long, who: String = "As mudanças", plural: Boolean = true): String {
    fun verb(pl: String, sg: String) = if (plural) pl else sg
    if (none(lowest) && none(end)) return "$who ${verb("não mexem", "não mexe")} no saldo"
    if (!none(lowest) && !none(end) && asWritten(lowest) == asWritten(end)) {
        return if (lowest < 0) "$who ${verb("tiram", "tira")} ${roundMoney(-lowest)} do menor saldo e do saldo final"
        else "$who ${verb("somam", "soma")} ${roundMoney(lowest)} ao menor saldo e ao saldo final"
    }
    fun part(d: Long, what: String, withVerb: Boolean) = when {
        none(d) -> "${verb("não mexem", "não mexe")} no $what"
        d < 0 -> "${if (withVerb) "${verb("tiram", "tira")} " else ""}${roundMoney(-d)} do $what"
        else -> "${if (withVerb) "${verb("somam", "soma")} " else ""}${roundMoney(d)} ao $what"
    }
    val sameWay = lowest.sign == end.sign && !none(lowest) && !none(end)
    return "$who ${part(lowest, "menor saldo", true)} e ${part(end, "saldo final", !sameWay)}"
}

/**
 * One quiet line under the answer: what the changes did to it. Parcels the pace holds leave the
 * balance as it was, and the line says why; each line says what they take from the day to day.
 */
internal fun headOf(v: ScenarioView, single: String?): String {
    val e = v.effect ?: return ""
    if (v.months.isEmpty()) return ""
    val delta = deltaSentence(e.lowest, e.end, single?.let { KIND_NOUN.getValue(it) } ?: "As mudanças", single == null)
    val held = v.effects.any { (it.inPace?.amount ?: 0L) > 0 }
    return if (none(e.lowest) && none(e.end) && held) "$delta: as parcelas cabem ${PACE_IN[v.pace] ?: ""}." else "$delta."
}

/**
 * The answer's sentence: the premise first, then the lowest balance and its day, or in the red
 * when it goes negative and how deep. A lowest day in the sheet's last month may not be the
 * bottom, and it says so.
 */
internal fun verdictOf(v: ScenarioView): String {
    val lead = PACE_LEAD[v.pace] ?: ""
    // Months whose bills take the whole pace leave the day to day out: the answer says so.
    val best = v.full.isNotEmpty()
    val lo = v.lowest ?: return v.firstNegative?.let { "$lead, fica negativo em ${dayOf(it.date, v.today)}." } ?: ""
    val edge = if (lo.date.take(7) == v.end.take(7)) ", no último mês da planilha" else ""
    v.firstNegative?.let {
        return "$lead, ${if (best) "mesmo sem o dia a dia de alguns meses, " else ""}fica negativo em ${dayOf(it.date, v.today)} " +
            "e chega a ${roundMoney(lo.balance)}${if (best) "" else edge}."
    }
    return "$lead, o menor saldo é ${roundMoney(lo.balance)}, em ${dayOf(lo.date, v.today)}$edge."
}

/**
 * "em nov", "em nov e jan 2027" or "em 7 meses até jul 2027": the months a premise leaves bare,
 * short enough to read at a glance and never a count that reads as wrong arithmetic.
 */
private fun monthsSpan(months: List<String>, today: String): String {
    val first = months.firstOrNull() ?: return ""
    val last = months.last()
    return when (months.size) {
        1 -> "em ${monthOf(first, today)}"
        2 -> "em ${monthOf(first, today)} e ${monthOf(last, today)}"
        else -> "em ${months.size} meses até ${monthOf(last, today)}"
    }
}

/** Where the bills alone already take the pace, the answer counts nothing else that month. */
internal fun bareOf(v: ScenarioView): String =
    if (v.monthly == null || v.full.isEmpty()) ""
    else "${capitalize(monthsSpan(v.full, v.today))}, só as faturas já usam ${PACE_ALL[v.pace] ?: ""}. O dia a dia desses meses fica fora da conta, então o real tende a ser pior."

/**
 * What a purchase leaves of the plan it lands on, said as Simular says it: "Ainda cabem R$ 900 no
 * diário de novembro", "Passa R$ 300 do teto das faturas de dezembro".
 */
private fun fitText(mode: String, due: String, today: String, amount: Long, over: Boolean): String {
    val plan = when {
        mode == "month" || due.length < 7 -> "diário de ${monthName(today.substring(5, 7).toInt())}"
        mode == "cards" -> "teto das faturas de ${monthName(due.substring(5, 7).toInt())}"
        else -> "plano da fatura de ${monthName(due.substring(5, 7).toInt())}"
    }
    return if (over) "Passa ${roundMoney(amount)} do $plan." else "Ainda cabem ${roundMoney(amount)} no $plan."
}

/**
 * Simular, the site's /simular: how the months ahead would look from today, on demand. The sheet
 * keeps only what is certain; here the day-to-day spending and a few what-ifs shift copies of its
 * balances, as the method's own Ctrl+Z. The Worker answers; nothing is saved, and closing the
 * screen forgets it all.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SimularScreen(
    ask: AskScenarios,
    onBack: () -> Unit,
    onAjustes: () -> Unit = {},
    /** For the prints: an answer drawn at once, and the lines it answers. */
    start: ScenarioView? = null,
    startRows: List<SimRow> = emptyList(),
) {
    val l = LocalLedger.current
    var rows by rememberSaveable(stateSaver = RowsSaver) { mutableStateOf(startRows) }
    var pace by rememberSaveable { mutableStateOf<String?>(start?.pace) }
    var next by rememberSaveable { mutableStateOf((startRows.maxOfOrNull { it.key } ?: -1) + 1) }
    var focusKey by remember { mutableStateOf<Int?>(null) }
    // The line just taken out, and where it was, until the next change: one tap puts it back.
    var removed by remember { mutableStateOf<Pair<SimRow, Int>?>(null) }
    // The lines the answer on screen was asked for: its effects follow them, in order.
    var answered by remember { mutableStateOf<List<Asked>?>(null) }
    // Where a confirmed leave goes: back, or Ajustes. Null while nothing asks.
    var leaving by remember { mutableStateOf<(() -> Unit)?>(null) }
    var failed by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }
    // Only typing waits for a pause; a line added or taken out asks at once.
    var typing by remember { mutableStateOf(false) }
    // A first answer handed in (the prints) is drawn as it is; the next change asks.
    var first by remember { mutableStateOf(start != null) }
    // Every pace's answer for the lines on screen, asked at once: a tap on a chip only picks among
    // them, so it draws in the same frame and never waits on the Worker.
    var answers by remember { mutableStateOf(listOfNotNull(start)) }
    val v = answers.firstOrNull { it.pace == pace } ?: answers.firstOrNull()
    val asked = changesOf(rows, v?.today, v?.card != null)
    val changes = asked.map { it.change }
    LaunchedEffect(changes, attempt) {
        if (first) {
            first = false
            answered = asked
            return@LaunchedEffect
        }
        if (typing) delay(TYPING_PAUSE)
        try {
            answers = ask(changes)
            answered = asked
            failed = false
        } catch (c: CancellationException) {
            throw c
        } catch (_: Throwable) {
            // Offline keeps the last answer on screen rather than flashing it away.
            failed = true
        }
    }
    val add = { kind: String ->
        val key = next++
        focusKey = key
        typing = false
        removed = null
        rows = rows + SimRow(key, kind, date = v?.today?.let(::typedDate) ?: "")
    }
    // What the answer on screen used, line by line; the engine's refusals are left out of it.
    val used = (answered ?: emptyList()).filterIndexed { i, _ -> v == null || i !in v.refused }
    val refused = (answered ?: emptyList()).filterIndexed { i, _ -> v != null && i in v.refused }
    val effectOf = { key: Int -> used.indexOfFirst { it.key == key }.takeIf { it >= 0 }?.let { v?.effects?.getOrNull(it) } }
    // Leaving with lines typed asks first, wherever it goes (back, Voltar or Ajustes): a stray
    // gesture or link never wipes them. The answer remembers where the person was going.
    // Only what was typed counts: a line added and left empty loses nothing.
    val typedRows = rows.count { it.typed.isNotBlank() }
    val leave = { to: () -> Unit -> if (typedRows == 0) to() else leaving = to }
    val back = { leave(onBack) }
    val toAjustes = { leave(onAjustes) }
    BackHandler(enabled = typedRows > 0) { leaving = onBack }
    leaving?.let { go ->
        AlertDialog(
            onDismissRequest = { leaving = null },
            title = { Text("Sair e apagar as mudanças?", style = MaterialTheme.typography.headlineSmall) },
            text = {
                Text(
                    "Nada foi salvo. Ao sair, ${if (typedRows == 1) "a mudança some" else "as $typedRows mudanças somem"}.",
                    color = l.muted,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    leaving = null
                    go()
                }) { Text("Sair e apagar", color = l.neg) }
            },
            dismissButton = { TextButton(onClick = { leaving = null }) { Text("Continuar aqui", color = l.text) } },
            containerColor = l.surface,
        )
    }
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    // The bar holds a one-line answer once the answer's sentence has scrolled away under it.
    val headPx = with(LocalDensity.current) { 110.dp.toPx() }
    val headSeen by remember {
        derivedStateOf {
            list.layoutInfo.visibleItemsInfo.firstOrNull { it.key == "answer" }?.let { it.offset > -headPx } ?: false
        }
    }

    Column(
        Modifier.fillMaxSize().background(l.bg).safeDrawingPadding().semantics { paneTitle = "Simular" },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().weight(1f)) {
            Row(
                Modifier.fillMaxWidth().padding(start = 4.dp, end = 16.dp, top = 4.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                IconButton(onClick = back) {
                    Icon(painterResource(R.drawable.ic_chevron_left), "Voltar", tint = l.text)
                }
                Text("Simular", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f).semantics { heading() })
            }
            AnimatedVisibility(
                visible = v != null && rows.isNotEmpty() && !headSeen,
                enter = fadeIn(tween(180)) + expandVertically(tween(180, easing = Motion.Settle)),
                exit = fadeOut(tween(120)) + shrinkVertically(tween(160, easing = Motion.Settle)),
            ) {
                if (v != null) Peek(v) { scope.launch { list.animateScrollToItem(1) } }
            }
            HorizontalDivider(color = l.border)
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                state = list,
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                item(key = "lead") {
                    Text(
                        (v?.readAt?.let(::readAtText)?.takeIf { it.isNotEmpty() }?.let { "Planilha lida $it. " } ?: "") +
                            "Nada aqui é salvo.",
                        color = l.faint,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
                if (v == null) {
                    item(key = "wait") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                if (failed) "A simulação não abriu. A planilha não foi alterada." else "Simulando…",
                                color = l.muted,
                                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                            )
                            if (failed) TextAction("Tentar de novo", { attempt++ }, color = l.text)
                        }
                    }
                    return@LazyColumn
                }
                if (v.days.size < 2) {
                    item(key = "short") {
                        Text(
                            "Não há meses à frente na planilha. Crie a aba do próximo ano e volte aqui.",
                            color = l.muted,
                        )
                    }
                    return@LazyColumn
                }
                item(key = "answer") {
                    Answer(v, failed, single = used.singleOrNull()?.kind, onAjustes = toAjustes) { pace = it }
                }
                item(key = "changes") {
                    Panel(Modifier.animateContentSize(tween(220, easing = Motion.Settle))) {
                        PanelHead("E se…")
                        if (rows.isEmpty()) {
                            Text(
                                "Teste antes de decidir: uma compra parcelada, um freela, um empréstimo.",
                                color = l.muted,
                                style = MaterialTheme.typography.bodyMedium,
                            )
                        }
                        rows.forEachIndexed { i, row ->
                            if (i > 0) HorizontalDivider(color = l.border)
                            ChangeRow(
                                row, v,
                                effect = effectOf(row.key),
                                alone = used.size > 1,
                                focus = focusKey == row.key,
                                onFocused = { focusKey = null },
                                onChange = { patch, typed ->
                                    typing = typed
                                    removed = null
                                    rows = rows.map { if (it.key == row.key) patch else it }
                                },
                                onRemove = {
                                    typing = false
                                    // The focus goes to the line next to it.
                                    focusKey = (rows.getOrNull(i - 1) ?: rows.getOrNull(i + 1))?.key
                                    removed = row to i
                                    rows = rows.filterNot { it.key == row.key }
                                },
                            )
                        }
                        removed?.let { (row, at) ->
                            Row(
                                Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text("${KIND_LABEL.getValue(row.kind)} removida.", color = l.muted, style = MaterialTheme.typography.bodyMedium)
                                TextAction("Desfazer", {
                                    typing = false
                                    focusKey = row.key
                                    removed = null
                                    rows = rows.take(at) + row + rows.drop(at)
                                }, color = l.text)
                            }
                        }
                        if (refused.isNotEmpty()) {
                            Text(
                                capitalize(refused.map { KIND_NOUN.getValue(it.kind).lowercase() }.distinct().joinToString(" e ")) +
                                    " ${if (refused.size > 1) "ficaram" else "ficou"} de fora da conta. Confira o valor e o dia.",
                                color = l.neg,
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                            )
                        }
                        AddButtons(listOf("compra", "entrada", "saida").filter { it != "compra" || v.card != null }, rows.size < MAX_CHANGES, add)
                        when {
                            rows.size >= MAX_CHANGES ->
                                Text("Até $MAX_CHANGES mudanças de cada vez.", color = l.faint, style = MaterialTheme.typography.bodyMedium)
                            v.card == null ->
                                TextAction("Para simular uma compra, escolha o cartão principal em Ajustes ›", toAjustes, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
            }
        }
    }
}

/**
 * A line that comes and goes with the answer: it opens and closes by height, keeping its last
 * words while it closes, so what is under it glides instead of jumping. [top] is its gap above.
 */
@Composable
private fun Line(text: String, top: Dp, content: @Composable (String) -> Unit) {
    val last = remember { arrayOf(text) }
    if (text.isNotEmpty()) last[0] = text
    AnimatedVisibility(
        text.isNotEmpty(),
        enter = expandVertically(tween(MORPH_MS, easing = Motion.Settle)) + fadeIn(tween(200, 80)),
        exit = shrinkVertically(tween(MORPH_MS, easing = Motion.Settle)) + fadeOut(tween(120)),
    ) {
        Box(Modifier.padding(top = top)) { content(last[0]) }
    }
}

/** The answer in one line, under the bar, while the real one is scrolled away; a tap goes back to it. */
@Composable
private fun Peek(v: ScenarioView, onClick: () -> Unit) {
    val l = LocalLedger.current
    val red = v.firstNegative
    val lowest = v.effect?.lowest
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClickLabel = "ver a resposta", onClick = onClick)
            .heightIn(min = 40.dp)
            .padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            red?.let { "Negativo em ${dayOf(it.date, v.today)}" }
                ?: v.lowest?.let { "Menor saldo ${roundMoney(it.balance)}" }
                ?: "",
            color = if (red != null) l.neg else l.text,
            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
        )
        if (lowest != null && !none(lowest)) {
            Text("${roundMoney(abs(lowest))} ${if (lowest < 0) "a menos" else "a mais"}", color = l.faint, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/**
 * The answer: the sentence with its premise, what the changes did, the premise's own chips right
 * under it, two figures, the chart and its table.
 */
@Composable
private fun Answer(v: ScenarioView, failed: Boolean, single: String?, onAjustes: () -> Unit, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    val same = v.days.all { it.sim == it.sheet }
    val end = v.months.lastOrNull()
    val endLabel = end?.let { monthLabel(it.year, it.month, v.today) } ?: ""
    var table by rememberSaveable { mutableStateOf(false) }
    val verdict = verdictOf(v)
    val head = headOf(v, single)
    Panel {
        // One heading TalkBack reads again when the answer changes: the sentence and what changed it.
        // A new answer fades through where the last one was, as its numbers count to theirs.
        // Another pace, or the red, fades through; typing only changes the numbers in place.
        Swap(
            Triple(verdict, head, v.pace to (v.firstNegative != null)),
            Modifier.semantics(mergeDescendants = true) { heading(); liveRegion = LiveRegionMode.Polite },
            key = { it.third },
        ) { (said, changed) ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(said, style = MaterialTheme.typography.headlineSmall)
                if (changed.isNotEmpty()) Text(changed, color = l.muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
        PaceBlock(v, onAjustes, onPick)
        // The figures and what saving does: one block, so the line under them opens without a jump.
        Column {
            Row(Modifier.fillMaxWidth()) {
                if (end != null) {
                    Figure(
                        "Fim de $endLabel",
                        end.endSim,
                        listOfNotNull(if (v.pace != "planilha" && end.endSim != end.endSheet) "Sem simular: ${roundMoney(end.endSheet)}" else null),
                        Modifier.weight(1f),
                    )
                }
                val s = v.saving
                // "Hoje" goes in the label: alone under the figure it read as a date with no name.
                val today = s != null && s.date == v.today
                Figure(
                    if (today) "Dá para guardar hoje" else "Dá para guardar",
                    s?.amount,
                    listOfNotNull(
                        when {
                            today -> null
                            s != null -> "Em ${dayOf(s.date, v.today)}"
                            v.full.isNotEmpty() -> "As faturas usam ${if (v.pace == "teto") "o teto" else "a média"}"
                            v.firstNegative != null -> "O saldo fica negativo"
                            else -> "Sobra pouco no menor saldo"
                        },
                    ),
                    Modifier.weight(1f),
                    end = true,
                )
            }
            // What saving does to the lowest day, under both figures rather than under one.
            Line(v.saving?.let { "Se guardar ${roundMoney(it.amount)}, o menor saldo passa a ${roundMoney(it.leftAtLowest)}." } ?: "", top = 6.dp) {
                Text(it, color = l.faint, style = MaterialTheme.typography.labelMedium)
            }
        }
        if (failed) Text("Sem conexão: este é o último resultado.", color = l.warn, style = MaterialTheme.typography.bodyMedium)
        SimChart(
            v.days, same, v.today, v.firstNegative ?: v.lowest,
            "Saldo de hoje até ${dayOf(v.end, v.today)}. $verdict",
            fit = v.pace != "planilha",
            from = v.paceFrom,
            fromText = if (v.pace == "teto") "Com o teto →" else "Com a média →",
        )
        TextAction("Mês a mês", { table = !table }, open = table)
        if (table) MonthTable(v, same)
    }
}

/**
 * A figure: its label, the amount (or "Nada"), and a note. It opens at its value; a new answer
 * counts it there as the chart moves to it, red while the count is below zero. TalkBack reads the
 * amount itself, never the count.
 */
@Composable
private fun Figure(label: String, cents: Long?, notes: List<String>, modifier: Modifier, end: Boolean = false) {
    val l = LocalLedger.current
    val align = if (end) TextAlign.End else TextAlign.Start
    val shown = counted(cents ?: 0L, fromZero = false)
    Column(
        modifier.semantics(mergeDescendants = true) {},
        horizontalAlignment = if (end) Alignment.End else Alignment.Start,
    ) {
        Text(label, color = l.faint, style = MaterialTheme.typography.labelMedium, textAlign = align)
        Text(
            if (cents == null) "Nada" else roundMoney(shown),
            color = if (cents != null && shown < 0) l.neg else l.text,
            style = MaterialTheme.typography.titleLarge,
            textAlign = align,
            modifier = Modifier.clearAndSetSemantics { contentDescription = cents?.let(::roundMoney) ?: "Nada" },
        )
        notes.forEach { Text(it, color = l.faint, style = MaterialTheme.typography.labelMedium, textAlign = align) }
    }
}

/** Cents counting to [target] from where they were, and from zero the first time when [fromZero]. */
@Composable
internal fun counted(target: Long, fromZero: Boolean = true): Long {
    var from by remember { mutableStateOf(if (fromZero) 0L else target) }
    var to by remember { mutableStateOf(if (fromZero) 0L else target) }
    val e = remember { Animatable(1f) }
    LaunchedEffect(target) {
        from += ((to - from) * e.value).roundToLong()
        to = target
        e.snapTo(0f)
        e.animateTo(1f, tween(MORPH_MS, easing = Motion.Settle))
    }
    return from + ((to - from) * e.value).roundToLong()
}

/** What each line on the chart is; the dashed rule says its own name on the plot. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Legend(modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    FlowRow(
        modifier.clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        listOf(Triple("Sem simular", l.borderInput, true), Triple("Simulação", l.text, false)).forEach { (name, color, dashed) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                // The sheet's swatch is dashed like its line.
                Canvas(Modifier.size(width = 14.dp, height = 2.dp)) {
                    drawLine(
                        color, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), size.height,
                        pathEffect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 2.dp.toPx())) else null,
                    )
                }
                Text(name, color = l.muted, style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}

@Composable
private fun MonthTable(v: ScenarioView, same: Boolean) {
    val l = LocalLedger.current
    val style = MaterialTheme.typography.bodyMedium
    Column {
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            Text("Fim de", Modifier.weight(1f), color = l.faint, style = MaterialTheme.typography.labelMedium)
            if (!same) Text("Sem simular", Modifier.weight(1f), color = l.faint, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.End)
            Text(if (same) "Saldo" else "Simulação", Modifier.weight(1f), color = l.faint, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.End)
        }
        v.months.forEach { m ->
            HorizontalDivider(color = l.border)
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics(mergeDescendants = true) {}) {
                Text(capitalize(monthLabel(m.year, m.month, v.today)), Modifier.weight(1f), color = l.muted, style = style)
                if (!same) Text(roundMoney(m.endSheet), Modifier.weight(1f), color = if (m.endSheet < 0) l.neg else l.text, style = style, textAlign = TextAlign.End)
                Text(roundMoney(m.endSim), Modifier.weight(1f), color = if (m.endSim < 0) l.neg else l.text, style = style, textAlign = TextAlign.End)
            }
        }
    }
}

/** The premise in one line: the spending of the day to day the months ahead take, and from when. */
internal fun premiseOf(v: ScenarioView, pace: String): String {
    val now = v.today.substring(5, 7).toInt()
    val from = "De ${monthName((now % 12) + 1)} em diante"
    val monthly = v.monthly
    return when {
        pace == "planilha" || monthly == null -> "Só o que já está lançado, sem o gasto do dia a dia."
        pace == "teto" -> "$from, ${roundMoney(monthly)} por mês em cartões e Pix."
        else -> "$from, ${roundMoney(monthly)} por mês, a média dos últimos 3 meses."
    }
}

/**
 * How the premise is counted, one short idea a line so it reads at a glance even open, and which of
 * the ceiling and the average is the cautious one.
 */
internal fun howOf(v: ScenarioView, pace: String): List<String> {
    val monthly = v.monthly
    val teto = v.spends.teto
    val media = v.spends.media
    if (pace == "planilha" || monthly == null) {
        return listOf(
            "Só entra o que já está lançado: salário, contas fixas, parcelas.",
            "Falta o gasto do dia a dia, então os meses parecem melhores do que vão ser.",
        ) + adders(v.paces)
    }
    val now = v.today.substring(5, 7).toInt()
    return listOfNotNull(
        if (pace == "teto") "Teto de ${roundMoney(monthly)} por mês em cartões e Pix, definido em Ajustes."
        else "Média do diário real mais as faturas dos cartões, nos 3 últimos meses completos.",
        "As faturas já lançadas saem desses ${roundMoney(monthly)}; o resto fica para o dia a dia.",
        "Uma parcela que cabe não mexe no saldo: só deixa menos para o dia a dia.",
        "${capitalize(monthName(now))} segue só a planilha.",
        if (pace == "teto") {
            when {
                media == null || media == monthly -> null
                media > monthly -> "A média dos últimos 3 meses foi ${roundMoney(media)}, acima do teto: a média é a conta mais cautelosa."
                else -> "A média dos últimos 3 meses foi ${roundMoney(media)}, abaixo do teto: o teto é a conta mais cautelosa."
            }
        } else {
            when {
                teto == null || teto == monthly -> null
                monthly > teto -> "A média passa do teto de ${roundMoney(teto)}: é a conta mais cautelosa."
                else -> "A média fica abaixo do teto de ${roundMoney(teto)}: o teto é a conta mais cautelosa."
            }
        },
    )
}

/** The premise under the answer it decides: chips, one line, and how it is counted on demand. */
@Composable
private fun PaceBlock(v: ScenarioView, onAjustes: () -> Unit, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    var how by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (v.paces.size > 1) {
            ChipGrid(v.paces.map { PACE_LABEL[it] ?: it }, v.paces.indexOf(v.pace)) { onPick(v.paces[it]) }
        }
        // The premise and what it leaves bare change with the pace: they fade through together and
        // the space they take follows, so nothing under them jumps.
        Swap(Triple(premiseOf(v, v.pace), bareOf(v), v.pace), key = { it.third }) { (premise, bare) ->
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(premise, color = l.muted, style = MaterialTheme.typography.bodyMedium)
                if (bare.isNotEmpty()) {
                    // A premise the answer leans on: the tone in one dot, as the alerts carry it.
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(Modifier.padding(top = 7.dp).size(6.dp).background(l.warn, CircleShape))
                        Text(bare, color = l.muted, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
        // With the Diário previsto on, Ajustes has no Teto do mês to fill: the pointer would lead nowhere.
        if (v.spends.teto == null && v.canSpend?.mode != "month") {
            TextAction("Defina um teto em Ajustes para simular com ele ›", onAjustes, style = MaterialTheme.typography.bodyMedium)
        }
        TextAction("Como é calculado", { how = !how }, open = how)
        if (how) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                howOf(v, v.pace).forEach { Text(it, color = l.muted, style = MaterialTheme.typography.bodyMedium) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ChangeRow(
    row: SimRow,
    v: ScenarioView,
    /** This line on its own; null while it says too little to count. */
    effect: ScenarioChangeEffect?,
    /** Other lines count too: this one says what it does by itself. */
    alone: Boolean,
    focus: Boolean,
    onFocused: () -> Unit,
    onChange: (SimRow, Boolean) -> Unit,
    onRemove: () -> Unit,
) {
    val l = LocalLedger.current
    val compra = row.kind == "compra"
    val title = if (compra) "Compra${v.card?.let { " no $it" } ?: ""}" else KIND_LABEL.getValue(row.kind)
    val field = remember { FocusRequester() }
    LaunchedEffect(focus) {
        if (focus) {
            runCatching { field.requestFocus() }
            onFocused()
        }
    }
    val colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput)
    val iso = if (compra) null else isoDate(row.date, v.today.take(4))
    val outOfRange = !compra && (iso == null || iso < v.today || iso > v.end)
    // A day outside the sheet says only that: no effect next to the error.
    val shown = if (outOfRange) null else effect
    val typed = row.typed.trim()
    val tooBig = PT_MONEY.matches(typed) && (toCents(typed) ?: 0L) > MAX_AMOUNT
    // A zero on its way to "0,50" is not wrong yet: it only does not count.
    val bad = typed.isNotEmpty() && (!PT_MONEY.matches(typed) || tooBig)
    val amount = amountOf(row.typed)
    Column(Modifier.appear(220).semantics { isTraversalGroup = true }, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            // A line's name sits under the panel's "E se…", one step quieter.
            Text(title, color = l.muted, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            // Drawn at the top right, read last: TalkBack meets the value first.
            IconButton(onClick = onRemove, modifier = Modifier.semantics { traversalIndex = 1f }) {
                Icon(painterResource(R.drawable.ic_close), "Tirar ${title.replaceFirstChar { it.lowercase() }}", tint = l.muted, modifier = Modifier.size(20.dp))
            }
        }
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            maxItemsInEachRow = 2,
        ) {
            OutlinedTextField(
                value = row.typed,
                onValueChange = { if (it.length <= 16) onChange(row.copy(typed = it), true) },
                label = { Text("Valor") },
                singleLine = true,
                isError = bad,
                supportingText = if (bad) {
                    { Text(if (tooBig) "Valor alto demais para simular." else "Use um valor como 1.500,00.") }
                } else null,
                prefix = { Text("R$ ", color = l.faint) },
                placeholder = { Text("0,00", color = l.faint) },
                textStyle = MaterialTheme.typography.titleLarge,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
                colors = colors,
                modifier = Modifier.weight(1.2f).widthIn(min = 140.dp).focusRequester(field).semantics { contentDescription = "$title: valor" },
            )
            if (!compra) {
                // Picked, not typed: the picker only offers days the sheet still has.
                DayField(
                    iso,
                    v.today,
                    from = v.today,
                    to = v.end,
                    isError = outOfRange,
                    colors = colors,
                    modifier = Modifier.weight(1f).widthIn(min = 130.dp),
                ) { onChange(row.copy(date = typedDate(it)), false) }
            }
        }
        val counts = if (compra) PARCELS else REPEATS
        ChipGrid(
            counts.map { n -> if (compra) (if (n == 1) "À vista" else "$n×") else if (n == 1) "Uma vez" else "$n meses" },
            counts.indexOf(row.count),
        ) { onChange(row.copy(count = counts[it]), false) }
        // One short idea a line: when it lands and what it leaves of the plan, what the pace takes from
        // the day to day, what it does on its own among others, and when the sheet ends before it does.
        val last = v.months.lastOrNull()?.let { monthLabel(it.year, it.month, v.today) } ?: monthOf(v.end.take(7), v.today)
        val note = buildList {
            if (compra) {
                val first = buildList {
                    v.due?.let { add("${if (row.count > 1) "1ª parcela" else "Sai da conta"} em ${dayOf(it, v.today)}." to l.faint) }
                    v.canSpend?.let { cs ->
                        val fig = simFigure(cs.mode, cs.left, cs.overBy, if (amount != null) v.cycle else null)
                        add(fitText(cs.mode, cs.due, v.today, fig.amount, fig.over) to (if (fig.over) l.neg else l.faint))
                    }
                }
                if (first.isNotEmpty()) add(first)
            } else if (outOfRange) {
                add(listOf("Escolha um dia de hoje até ${dayOf(v.end, v.today)}." to l.neg))
            } else if (row.count > 1) {
                add(listOf("Todo dia ${iso!!.takeLast(2).toInt()}, ${row.count} meses seguidos." to l.faint))
            }
            shown?.inPace?.let { h ->
                add(
                    listOf(
                        (
                            if (h.count == 1) {
                                "Em ${monthOf(h.until, v.today)}, o dia a dia perde ${roundMoney(h.amount)}."
                            } else {
                                "Até ${monthOf(h.until, v.today)}, o dia a dia perde " +
                                    "${if (h.perMonth * h.count == h.amount) "" else "no máximo "}${roundMoney(h.perMonth)} por mês."
                            }
                            ) to l.faint,
                    ),
                )
            }
            if (shown != null && alone) add(listOf(deltaSentence(shown.lowest, shown.end, "Sozinha,", false) + "." to l.faint))
            if (shown != null && shown.counted < shown.of) {
                add(listOf("A planilha vai até $last: ${shown.counted} de ${shown.of} ${if (compra) "parcelas entram" else "entram"} na conta." to l.faint))
            }
        }
        if (note.isNotEmpty()) {
            Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                note.forEach { line ->
                    Text(
                        buildAnnotatedString {
                            line.forEachIndexed { k, (text, color) ->
                                if (k > 0) append(" ")
                                withStyle(SpanStyle(color = color)) { append(text) }
                            }
                        },
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
        }
    }
}

/** The add buttons side by side while all fit, else one a row: never two and one left over. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AddButtons(kinds: List<String>, enabled: Boolean, onAdd: (String) -> Unit) {
    val measurer = rememberTextMeasurer()
    val style = MaterialTheme.typography.labelLarge
    val density = LocalDensity.current
    // Its label, the icon, the gap and the padding around them.
    val need = kinds.sumOf { with(density) { measurer.measure(KIND_LABEL.getValue(it), style).size.width.toDp() }.value + 42.0 } +
        8.0 * (kinds.size - 1)
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            maxItemsInEachRow = if (need <= maxWidth.value) kinds.size else 1,
        ) {
            kinds.forEach { k -> AddButton(KIND_LABEL.getValue(k), enabled, Modifier.weight(1f)) { onAdd(k) } }
        }
    }
}

@Composable
private fun AddButton(text: String, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val l = LocalLedger.current
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.heightIn(min = 48.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = androidx.compose.foundation.BorderStroke(1.dp, l.borderInput),
        shape = androidx.compose.foundation.shape.CircleShape,
        contentPadding = PaddingValues(horizontal = 8.dp),
    ) {
        Icon(painterResource(R.drawable.ic_add), null, Modifier.size(16.dp))
        Spacer(Modifier.width(6.dp))
        Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 1, softWrap = false)
    }
}

/** "20 mil", "−5 mil", "0": an axis reads in thousands of reais, never in cents. */
private fun axisMoney(cents: Long): String {
    if (cents == 0L) return "0"
    // While values are hidden the axis keeps only its zero, as on the site.
    if (Format.hidden) return ""
    val k = (abs(cents) / 100_000.0).roundToInt()
    val thousands = k.toString().reversed().chunked(3).joinToString(".").reversed()
    return "${if (cents < 0) "−" else ""}$thousands mil"
}

/** About four round steps that cover the whole range, so no line runs off the top (the site's ticksFor). */
internal fun ticksFor(lo: Long, hi: Long): List<Long> {
    val span = max(hi - lo, 100_000L).toDouble()
    val raw = span / 4
    val mag = 10.0.pow(floor(log10(raw)))
    val step = listOf(1.0, 2.0, 2.5, 5.0, 10.0).map { it * mag }.firstOrNull { it >= raw } ?: raw
    val out = mutableListOf<Long>()
    var v = floor(lo / step) * step
    while (true) {
        out += Math.round(v)
        if (v >= hi) break
        v += step
    }
    return out
}

/**
 * Pills sharing a row as the site's flex chips do: equal widths when they fit, a long label taking
 * what it needs and the rest sharing what is left; as many to a row as fit, the rows even (six
 * parcels as 3 and 3, never 5 and 1). With big text they fall to fewer per row, never squeezed.
 */
@Composable
private fun ChipGrid(labels: List<String>, selected: Int, onPick: (Int) -> Unit) {
    val measurer = rememberTextMeasurer()
    val style = MaterialTheme.typography.labelLarge
    val density = LocalDensity.current
    // A pill's own width: its label, the padding and border around it, never under a finger's.
    val own = labels.map { with(density) { measurer.measure(it, style).size.width.toDp() }.value + 30f }.map { max(it, 48f) }
    BoxWithConstraints(Modifier.fillMaxWidth().selectableGroup()) {
        val gap = 8f
        val room = maxWidth.value
        val fits = { row: List<Int> -> row.sumOf { own[it].toDouble() } + gap * (row.size - 1) <= room }
        // Only even rows: six as 6, 3 + 3, 2 + 2 + 2; three as 3 or one a row, never 2 + 1.
        val perRow = (labels.size downTo 1)
            .filter { labels.size % it == 0 }
            .firstOrNull { k -> labels.indices.chunked(k).all(fits) } ?: 1
        Column(verticalArrangement = Arrangement.spacedBy(gap.dp)) {
            labels.indices.chunked(perRow).forEach { row ->
                // Equal shares of the row (the last row keeps the others' share), a wider label first.
                var free = room - gap * (perRow - 1)
                var slots = perRow
                val wide = mutableMapOf<Int, Float>()
                while (true) {
                    val share = free / slots
                    val more = row.filter { it !in wide && own[it] > share }
                    if (more.isEmpty()) break
                    more.forEach { wide[it] = own[it]; free -= own[it]; slots-- }
                }
                val share = free / slots
                Row(Modifier.height(androidx.compose.foundation.layout.IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(gap.dp)) {
                    row.forEach { i ->
                        Box(Modifier.width((wide[i] ?: share).dp), contentAlignment = Alignment.Center) {
                            Choice(labels[i], i == selected, fill = true) { onPick(i) }
                        }
                    }
                }
            }
        }
    }
}

/**
 * The site's SimChart: the sheet as it is (quiet) and the simulation (accent, red where it goes
 * below zero, on a red wash) from today to the sheet's last day, the amounts in a gutter of their
 * own, a dot on the day the answer names and a dashed rule where the pace starts to count. With a
 * pace the scale is the simulation's: the sheet runs off the top, an arrow where it leaves. A
 * finger reads any day; the table carries every month's value for TalkBack.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SimChart(
    days: List<ScenarioDay>,
    same: Boolean,
    today: String,
    mark: ScenarioPoint?,
    label: String,
    fit: Boolean = false,
    from: String? = null,
    // Beside the dashed rule, named as the chip picked: from there on, that spending is assumed.
    fromText: String = "Com o dia a dia →",
) {
    val l = LocalLedger.current
    // The grid's labels of two answers at once, while one fades into the other.
    val measurer = rememberTextMeasurer(cacheSize = 32)
    val density = LocalDensity.current
    val target = remember(days, same, fit, mark, from) { frameOf(days, same, fit, mark, from) }
    // The chart moves from the last answer to the new one: line, scale and grid together. A new
    // answer midway starts from where the drawing is; "Remove animations" makes it jump there.
    var was by remember { mutableStateOf(target) }
    var goal by remember { mutableStateOf(target) }
    val e = remember { Animatable(1f) }
    LaunchedEffect(target) {
        if (target === goal) return@LaunchedEffect
        was = mix(was, goal, e.value)
        goal = target
        e.snapTo(0f)
        e.animateTo(1f, tween(MORPH_MS, easing = Motion.Settle))
    }
    var at by remember(days.size) { mutableStateOf<Int?>(null) }
    val small = TextStyle(fontFamily = Geist, fontSize = 12.sp, color = l.faint)
    val tip = MaterialTheme.typography.labelMedium
    if (days.size < 2) return
    // The left side is a gutter for the amounts, so no line ever runs through a label.
    val gutterOf = { ticks: List<Long> -> ticks.maxOf { measurer.measure(axisMoney(it), small).size.width } + with(density) { 10.dp.toPx() } }
    val gutter = gutterOf(goal.ticks)
    Column {
        // Always in its place, only fading, so the plot never slides while the line moves.
        val legend by animateFloatAsState(if (same) 0f else 1f, tween(160), label = "legend")
        Legend(Modifier.padding(bottom = 12.dp).graphicsLayer { alpha = legend })
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(200.dp)
                .semantics { contentDescription = label }
                .pointerInput(days.size, gutter) {
                    val right = 8.dp.toPx()
                    val pick = { x: Float -> ((x - gutter) / (size.width - gutter - right) * (days.size - 1)).roundToInt().coerceIn(0, days.size - 1) }
                    detectTapGestures { at = pick(it.x) }
                }
                .pointerInput(days.size, gutter) {
                    val right = 8.dp.toPx()
                    val pick = { x: Float -> ((x - gutter) / (size.width - gutter - right) * (days.size - 1)).roundToInt().coerceIn(0, days.size - 1) }
                    detectHorizontalDragGestures(onDragStart = { at = pick(it.x) }) { change, _ -> at = pick(change.position.x) }
                },
        ) {
            val p = e.value
            // What is on screen now: the line, the scale and the sheet's line between two answers.
            val now = mix(was, goal, p)
            val padTop = 12.dp.toPx()
            val padRight = 8.dp.toPx()
            val padBottom = 26.dp.toPx()
            val lo = now.lo
            val hi = now.hi
            val left = gutterOf(was.ticks) + (gutter - gutterOf(was.ticks)) * p
            val plotW = size.width - left - padRight
            val plotH = size.height - padTop - padBottom
            val bottom = size.height - padBottom
            val x = { i: Int -> left + i.toFloat() / (days.size - 1) * plotW }
            val y = { v: Float -> padTop + (hi - v) / (if (hi - lo == 0f) 1f else hi - lo) * plotH }
            val zero = y(0f)
            if (zero > padTop && zero < bottom) {
                drawRect(l.neg.copy(alpha = 0.09f), Offset(left, zero), Size(plotW, bottom - zero))
            }
            // The grid moves with the scale: a line both answers share stays, the old ones fade out
            // as the new ones fade in, and any of them fades as it leaves the plot.
            val grid = goal.ticks.map { it to if (it in was.ticks) 1f else p } +
                was.ticks.filter { it !in goal.ticks }.map { it to 1f - p }
            grid.forEach { (t, o) ->
                val ty = y(t.toFloat())
                val out = max(max(padTop - ty, ty - bottom), 0f)
                val a = o * (1f - out / 16.dp.toPx()).coerceIn(0f, 1f)
                if (a <= 0.01f) return@forEach
                val color = if (t == 0L) l.borderInput else l.border
                drawLine(color.copy(alpha = color.alpha * a), Offset(left, ty), Offset(size.width - padRight, ty), 1.dp.toPx())
                val text = measurer.measure(axisMoney(t), small)
                drawText(text, topLeft = Offset(left - 8.dp.toPx() - text.size.width, ty - text.size.height / 2f), alpha = a)
            }
            val line = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            fades(was.fromAt, goal.fromAt, p).forEach { (i, a) ->
                if (i > 0 && a > 0.01f) {
                    drawLine(
                        l.faint.copy(alpha = l.faint.alpha * a), Offset(x(i), padTop), Offset(x(i), bottom), 1.5.dp.toPx(),
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(3.dp.toPx(), 4.dp.toPx())),
                    )
                }
            }
            if (now.sheet > 0.01f) {
                clipRect(top = padTop, bottom = bottom) {
                    // Beside the simulation, the sheet's line is the reference: dashed, told apart by
                    // shape and not only by tone, as on the site.
                    val dashed = Stroke(
                        2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 5.dp.toPx())),
                    )
                    drawPath(path(days.map { it.sheet.toFloat() }, x, y), l.borderInput, alpha = now.sheet, style = dashed)
                }
            }
            if (at == null) {
                fades(was.exitAt, goal.exitAt, p).forEach { (i, a) ->
                    if (i < 0 || a <= 0.01f) return@forEach
                    val text = measurer.measure("↑ planilha", small)
                    val cx = x(i).coerceIn(left + text.size.width / 2f, size.width - padRight - text.size.width / 2f)
                    drawText(text, topLeft = Offset(cx - text.size.width / 2f, padTop - 2.dp.toPx() - text.size.height * 0.85f), alpha = a)
                }
            }
            // Below zero the line itself turns red, not only the wash behind it; alone, the sheet
            // is the answer and reads in full ink, taking the accent as the simulation leaves it.
            val sim = path(now.sim, x, y)
            clipRect(top = 0f, bottom = zero) { drawPath(sim, lerp(l.muted, l.text, now.sheet), style = line) }
            clipRect(top = zero, bottom = size.height) { drawPath(sim, l.neg, style = line) }
            // Right of the rule the day to day is an assumption: said on the plot, on the panel's
            // color where a line runs through it.
            fades(was.fromAt, goal.fromAt, p).forEach { (i, a) ->
                if (i <= 0 || a <= 0.01f) return@forEach
                val text = measurer.measure(fromText, small.copy(color = l.muted))
                val tx = min(x(i) + 5.dp.toPx(), size.width - padRight - text.size.width)
                val ty = bottom - 6.dp.toPx() - text.firstBaseline
                val pad = 2.dp.toPx()
                drawRoundRect(
                    l.surface, Offset(tx - pad, ty), Size(text.size.width + 2 * pad, text.size.height.toFloat()),
                    CornerRadius(3.dp.toPx()), alpha = a,
                )
                drawText(text, topLeft = Offset(tx, ty), alpha = a)
            }
            val ring = 2.dp.toPx()
            val simAt = { i: Int -> now.sim.getOrElse(i) { 0f } }
            val dot = { v: Float -> if (v < 0) l.neg else lerp(l.muted, l.text, now.sheet) }
            // The day the answer names: a dot on the line itself, so a one-day dip still reaches it.
            // It rides the moving line, or hands over to the new day.
            fades(was.markAt, goal.markAt, p).forEach { (i, a) ->
                if (i >= 0 && a > 0.01f) drawCircle(dot(simAt(i)), 3.5.dp.toPx(), Offset(x(i), y(simAt(i))), alpha = a)
            }
            // A month's name at each first day, every second or third month on a narrow screen; the
            // year on the first one when the chart spans more than one, and where it turns.
            val firsts = days.indices.filter { days[it].date.endsWith("-01") }
            val every = ceil(firsts.size / max(2f, floor(plotW / 64.dp.toPx()))).toInt().coerceAtLeast(1)
            var year = if (today.take(4) != days.last().date.take(4)) "" else today.take(4)
            firsts.filterIndexed { k, _ -> k % every == 0 }.forEach { i ->
                val d = days[i].date
                val name = capitalize(monthName(d.substring(5, 7).toInt()).take(3)) + if (d.take(4) == year) "" else " ${d.take(4)}"
                year = d.take(4)
                val text = measurer.measure(name, small)
                drawText(text, topLeft = Offset(x(i) - text.size.width / 2f, size.height - 8.dp.toPx() - text.size.height * 0.8f))
            }
            val i = at ?: return@Canvas
            val d = days[i]
            val cx = x(i)
            drawLine(l.faint, Offset(cx, padTop), Offset(cx, bottom), 1.dp.toPx())
            if (!same && d.sheet <= hi) {
                drawCircle(l.surface, 4.dp.toPx() + ring, Offset(cx, y(d.sheet.toFloat())))
                drawCircle(l.borderInput, 4.dp.toPx(), Offset(cx, y(d.sheet.toFloat())))
            }
            drawCircle(l.surface, 4.dp.toPx() + ring, Offset(cx, y(simAt(i))))
            drawCircle(dot(simAt(i)), 4.dp.toPx(), Offset(cx, y(simAt(i))))
            // The day read, beside the line on the side with more room, so it never covers the dots.
            val lines = buildList {
                add(measurer.measure(dayOf(d.date, today), tip.copy(color = l.faint)))
                add(measurer.measure("${roundMoney(d.sim)}${if (same) "" else " simulação"}", tip.copy(color = l.text)))
                if (!same) add(measurer.measure("${roundMoney(d.sheet)} planilha", tip.copy(color = l.muted)))
            }
            val padIn = 10.dp.toPx()
            val w = lines.maxOf { it.size.width } + 2 * padIn
            val h = lines.sumOf { it.size.height } + 2 * 8.dp.toPx()
            val boxLeft = if (cx > size.width / 2) cx - 12.dp.toPx() - w else cx + 12.dp.toPx()
            val top = 4.dp.toPx()
            drawRoundRect(l.surface2, Offset(boxLeft, top), Size(w, h), CornerRadius(8.dp.toPx()))
            drawRoundRect(l.border, Offset(boxLeft, top), Size(w, h), CornerRadius(8.dp.toPx()), style = Stroke(1.dp.toPx()))
            var ly = top + 8.dp.toPx()
            lines.forEach {
                drawText(it, topLeft = Offset(boxLeft + padIn, ly))
                ly += it.size.height
            }
        }
    }
}

/**
 * What the chart draws for one answer: the simulation, the scale and what sits on it. A new
 * answer mixes the last one into it, so the line, the scale and the grid move together.
 */
private class Frame(
    val sim: List<Float>,
    val lo: Float,
    val hi: Float,
    val ticks: List<Long>,
    /** The sheet's own line: 1 drawn, 0 while the simulation is the sheet itself. */
    val sheet: Float,
    val markAt: Int,
    val fromAt: Int,
    /** Where the sheet's rosier line leaves the top; -1 when it never does. */
    val exitAt: Int,
)

private fun frameOf(days: List<ScenarioDay>, same: Boolean, fit: Boolean, mark: ScenarioPoint?, from: String?): Frame {
    if (days.isEmpty()) return Frame(emptyList(), 0f, 1f, listOf(0L), 0f, -1, -1, -1)
    val values = (if (fit) emptyList() else days.map { it.sheet }) + days.map { it.sim } + 0L
    val ticks = ticksFor(values.min(), values.max())
    return Frame(
        days.map { it.sim.toFloat() },
        ticks.first().toFloat(),
        ticks.last().toFloat(),
        ticks,
        if (same) 0f else 1f,
        mark?.let { m -> days.indexOfFirst { it.date == m.date } } ?: -1,
        from?.let { f -> days.indexOfFirst { it.date == f } } ?: -1,
        if (same) -1 else days.indexOfFirst { it.sheet > ticks.last() },
    )
}

/** Two answers mixed by [e]; another day count (the sheet read again on a new day) jumps. */
private fun mix(a: Frame, b: Frame, e: Float): Frame {
    if (a.sim.size != b.sim.size) return b
    val by = { x: Float, y: Float -> x + (y - x) * e }
    val half = if (e < 0.5f) a else b
    return Frame(
        List(b.sim.size) { by(a.sim[it], b.sim[it]) },
        by(a.lo, b.lo),
        by(a.hi, b.hi),
        half.ticks,
        by(a.sheet, b.sheet),
        half.markAt,
        half.fromAt,
        half.exitAt,
    )
}

/** One mark in each answer: kept where it stays, else the old one fades out as the new one comes. */
private fun fades(a: Int, b: Int, e: Float): List<Pair<Int, Float>> =
    if (a == b) listOf(b to 1f) else listOf(a to 1f - e, b to e)

private fun path(values: List<Float>, x: (Int) -> Float, y: (Float) -> Float) = Path().apply {
    values.forEachIndexed { i, v -> if (i == 0) moveTo(x(i), y(v)) else lineTo(x(i), y(v)) }
}
