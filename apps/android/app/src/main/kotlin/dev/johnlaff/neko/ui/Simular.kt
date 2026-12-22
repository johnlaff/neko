package dev.johnlaff.neko.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.ScenarioChange
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.roundMoney
import dev.johnlaff.neko.ui.Format.toCents
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sign
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

/** Asks the Worker for every pace's answer, the one to open on first; throws when offline. */
typealias AskScenarios = suspend (List<ScenarioChange>) -> List<ScenarioView>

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

/** One "E se…" line as typed; kept across a rotation, forgotten when the screen closes. */
@Serializable
data class SimRow(
    val key: Int,
    val kind: String,
    val typed: String = "",
    /** Parcels of a purchase, or months of money in or out. */
    val count: Int = 1,
    val date: String = "",
    /** What a purchase is paid with: a card's name, or Pix. */
    val pay: String = "",
)

private val RowsSaver = Saver<List<SimRow>, String>(
    save = { json.encodeToString(ListSerializer(SimRow.serializer()), it) },
    restore = { json.decodeFromString(ListSerializer(SimRow.serializer()), it) },
)

/** The typed amount in cents, or null while it is empty, malformed or past any plan. */
internal fun amountOf(typed: String): Long? {
    val t = typed.trim()
    if (!PT_MONEY.matches(t)) return null
    return toCents(t)?.takeIf { it in 1..MAX_AMOUNT }
}

/** What is wrong with a typed amount; null while it is empty, right or on its way to right. */
internal fun typoOf(typed: String): String? {
    val t = typed.trim()
    return when {
        t.isEmpty() -> null
        // A zero on its way to "0,50" is not wrong yet: it only does not count.
        !PT_MONEY.matches(t) -> "Use um valor como 1.500,00."
        (toCents(t) ?: 0L) > MAX_AMOUNT -> "Valor alto demais para simular."
        else -> null
    }
}

/** A line that says enough to simulate, with the line it came from. */
private data class Asked(val key: Int, val kind: String, val change: ScenarioChange)

/** The lines that say enough to simulate: an amount, and for money in or out a day the sheet has. */
private fun changesOf(rows: List<SimRow>, v: ScenarioView?): List<Asked> =
    rows.mapNotNull { r ->
        val amount = amountOf(r.typed) ?: return@mapNotNull null
        val change = when {
            r.kind != "compra" -> {
                val iso = v?.let { isoDate(r.date, it.today.take(4)) }?.takeIf { it >= v.today && it <= v.end } ?: return@mapNotNull null
                ScenarioChange(r.kind, amount, date = iso, months = r.count)
            }
            r.pay == SimText.PIX -> ScenarioChange("pix", amount)
            else -> ScenarioChange("compra", amount, count = r.count, card = r.pay.ifEmpty { null })
        }
        Asked(r.key, r.kind, change)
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
    startOpen: Int? = null,
) {
    val l = LocalLedger.current
    var rows by rememberSaveable(stateSaver = RowsSaver) { mutableStateOf(startRows) }
    var pace by rememberSaveable { mutableStateOf<String?>(start?.pace) }
    var next by rememberSaveable { mutableStateOf((startRows.maxOfOrNull { it.key } ?: -1) + 1) }
    // The change the sheet is open for; null while it is closed.
    var open by rememberSaveable { mutableStateOf(startOpen) }
    // The line just taken out, and where it was, until the next change: one tap puts it back.
    var removed by remember { mutableStateOf<Pair<SimRow, Int>?>(null) }
    // The lines the answer on screen was asked for: its effects follow them, in order.
    var answered by remember { mutableStateOf<List<Asked>?>(null) }
    // Where a confirmed leave goes: back, or Ajustes. Null while nothing asks.
    var leaving by remember { mutableStateOf<(() -> Unit)?>(null) }
    var failed by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf(false) }
    var attempt by remember { mutableStateOf(0) }
    // Only typing waits for a pause; a line added or taken out asks at once.
    var typing by remember { mutableStateOf(false) }
    // A first answer handed in (the prints) is drawn as it is; the next change asks.
    var first by remember { mutableStateOf(start != null) }
    // Every pace's answer for the lines on screen, asked at once: a tap on a chip only picks among
    // them, so it draws in the same frame and never waits on the Worker.
    var answers by remember { mutableStateOf(listOfNotNull(start)) }
    val v = answers.firstOrNull { it.pace == pace } ?: answers.firstOrNull()
    val asked = changesOf(rows, v)
    val changes = asked.map { it.change }
    LaunchedEffect(changes, attempt) {
        if (first) {
            first = false
            answered = asked
            return@LaunchedEffect
        }
        if (typing) delay(TYPING_PAUSE)
        asking = true
        try {
            answers = ask(changes)
            answered = asked
            failed = false
        } catch (c: CancellationException) {
            throw c
        } catch (_: Throwable) {
            // Offline keeps the last answer on screen rather than flashing it away.
            failed = true
        } finally {
            asking = false
        }
    }
    val add = { kind: String ->
        val key = next++
        typing = false
        removed = null
        // The newest on top: the sheet opens on it.
        rows = listOf(SimRow(key, kind, date = v?.today?.let(::typedDate) ?: "", pay = v?.cards?.firstOrNull()?.name ?: SimText.PIX)) + rows
        open = key
    }
    val edit = { row: SimRow, typed: Boolean ->
        typing = typed
        removed = null
        rows = rows.map { if (it.key == row.key) row else it }
    }
    // A change left without a value says nothing: it goes when the sheet closes.
    val close = {
        open = null
        rows = rows.filter { it.typed.isNotBlank() }
    }
    val remove = { key: Int ->
        val i = rows.indexOfFirst { it.key == key }
        rows.getOrNull(i)?.let { row ->
            typing = false
            // In the sheet the change beside it takes over; with none left, the sheet closes.
            if (open != null) open = (rows.getOrNull(i - 1) ?: rows.getOrNull(i + 1))?.key
            removed = if (row.typed.isBlank()) null else row to i
            rows = rows.filterNot { it.key == key }
        }
        Unit
    }
    // What the answer on screen used, line by line; the engine's refusals are left out of it.
    val used = (answered ?: emptyList()).filterIndexed { i, _ -> v == null || i !in v.refused }
    val refused = (answered ?: emptyList()).filterIndexed { i, _ -> v != null && i in v.refused }
    val effectOf = { key: Int -> used.indexOfFirst { it.key == key }.takeIf { it >= 0 }?.let { v?.effects?.getOrNull(it) } }
    // What is on screen answers other changes than these: true while a new answer is on its way, and
    // for as long as there is no connection to bring it.
    val stale = answered != null && answered != asked
    // A line is out of the count when it says too little or the engine refused it, never because its
    // answer has not come.
    val counts = { key: Int -> asked.any { it.key == key } && refused.none { it.key == key } }
    val again = {
        typing = false
        attempt++
        Unit
    }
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
                Chip("Nada é salvo", ChipTone.Plain)
            }
            AnimatedVisibility(
                visible = v != null && rows.isNotEmpty() && !headSeen,
                enter = fadeIn(tween(180)) + expandVertically(tween(180, easing = Motion.Settle)),
                exit = fadeOut(tween(120)) + shrinkVertically(tween(160, easing = Motion.Settle)),
            ) {
                if (v != null) Peek(v) { scope.launch { list.animateScrollToItem(0) } }
            }
            HorizontalDivider(color = l.border)
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                state = list,
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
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
                item(key = "answer") { Answer(v, failed, asking, again, single = used.singleOrNull()?.kind) }
                item(key = "changes") {
                    Changes(
                        rows, v,
                        counted = counts,
                        refused = refused.map { it.kind },
                        removed = removed?.first,
                        onAdd = add,
                        onOpen = { open = it },
                        onRemove = remove,
                        onUndo = {
                            removed?.let { (row, at) ->
                                typing = false
                                removed = null
                                rows = rows.take(at) + row + rows.drop(at)
                            }
                        },
                    )
                }
                item(key = "pace") { PaceBlock(v, toAjustes) { pace = it } }
                item(key = "line") { LineCard(v) }
            }
        }
    }
    if (v != null && open != null) {
        ChangeSheet(open, rows, v, effectOf, stale, failed, asking, again, room = rows.size < MAX_CHANGES, onAdd = add, onEdit = edit, onRemove = remove, onClose = close)
    }
}

/**
 * A line that comes and goes with the answer: it opens and closes by height, keeping its last
 * words while it closes, so what is under it glides instead of jumping. [top] is its gap above.
 */
@Composable
private fun Reveal(text: String, top: Dp, content: @Composable (String) -> Unit) {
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
    val lowest = v.lowest ?: return
    val less = v.effect?.lowest ?: 0L
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClickLabel = "ver a resposta", onClick = onClick)
            .heightIn(min = 48.dp)
            .padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            "Menor saldo ${money(lowest.balance)}",
            color = if (v.firstNegative != null) l.neg else l.text,
            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
        )
        if (less != 0L) Text("${money(abs(less))} ${if (less < 0) "a menos" else "a mais"}", color = l.faint, style = MaterialTheme.typography.bodyMedium)
    }
}

/**
 * The answer: the lowest balance ahead, what it counts on and what the changes did to it. Dashed,
 * as every line that is not in the sheet: a simulation never takes a coloured top.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Answer(v: ScenarioView, failed: Boolean, retrying: Boolean, onRetry: () -> Unit, single: String?) {
    val l = LocalLedger.current
    val lowest = v.lowest ?: return
    val ground = RoundedCornerShape(Radii.sheet)
    Column(
        Modifier.fillMaxWidth().background(l.surface, ground).drawBehind {
            val w = 1.5.dp.toPx()
            drawRoundRect(
                l.borderInput, Offset(w / 2, w / 2), Size(size.width - w, size.height - w), CornerRadius(Radii.sheet.toPx() - w / 2),
                style = Stroke(w, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))),
            )
        }.padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(6.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                SimText.lowestLabel(v.end, v.today),
                color = l.muted,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp, fontWeight = FontWeight.Medium),
                modifier = Modifier.padding(end = 12.dp).semantics { heading() },
            )
            Chip("Simulação", ChipTone.Plain)
        }
        // One thing TalkBack reads again when the answer changes: the figure and what it counts on.
        Column(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
            BigMoney(lowest.balance, color = if (lowest.balance < 0) l.neg else l.text, simulated = true)
            // Another pace, or the red, fades through; typing only changes the numbers in place.
            Swap(
                SimText.premiseText(v.pace, v.today, lowest, v.sheetLowest, v.firstNegative) to (v.pace to (v.firstNegative != null)),
                Modifier.padding(top = 10.dp),
                key = { it.second },
            ) { (said, _) -> Text(said, color = l.muted, style = MaterialTheme.typography.bodyMedium) }
            Reveal(SimText.effectText(v.pace, v.effect, v.effects, single), top = 8.dp) {
                Text(it, color = l.text, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (failed) NoAnswer("Sem conexão: este é o último resultado.", retrying, onRetry)
    }
}

/** The last ask did not come back: what the screen still shows, and the way to ask again. */
@Composable
internal fun NoAnswer(text: String, retrying: Boolean, onRetry: () -> Unit) = Column {
    val l = LocalLedger.current
    Text(text, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = l.warn, style = MaterialTheme.typography.bodyMedium)
    TextAction(if (retrying) "Tentando…" else "Tentar de novo", { if (!retrying) onRetry() }, color = l.text)
}

/** What the three questions draw, on their tiles and on the rows they leave. */
internal val KIND_ICON = mapOf("compra" to BagIcon, "entrada" to IncomeIcon, "saida" to OutgoIcon)

/** "E se…": the three questions, what was asked so far, and what the engine left out. */
@Composable
private fun Changes(
    rows: List<SimRow>,
    v: ScenarioView,
    /** The change is in the answer. */
    counted: (Int) -> Boolean,
    refused: List<String>,
    removed: SimRow?,
    onAdd: (String) -> Unit,
    onOpen: (Int) -> Unit,
    onRemove: (Int) -> Unit,
    onUndo: () -> Unit,
) {
    val l = LocalLedger.current
    Column(Modifier.animateContentSize(tween(220, easing = Motion.Settle)), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Heading("E se…")
        Tiles(rows.size < MAX_CHANGES, onAdd)
        if (rows.isNotEmpty()) {
            Panel(padding = PaddingValues(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp), gap = 0.dp) {
                rows.forEachIndexed { i, row ->
                    if (i > 0) HorizontalDivider(Modifier.padding(end = 12.dp), color = l.border)
                    val title = SimText.changeTitle(row.kind, amountOf(row.typed))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Row(
                            Modifier.weight(1f).clickable(role = Role.Button) { onOpen(row.key) }.padding(vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            FactTile(KIND_ICON.getValue(row.kind), l.text, l.surface2, size = 36.dp)
                            Column(Modifier.weight(1f)) {
                                Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                                Text(
                                    SimText.changeDetail(row.kind, row.count, isoDate(row.date, v.today.take(4)) ?: v.today, row.pay, counted(row.key), v.today),
                                    color = l.muted,
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                        IconButton(onClick = { onRemove(row.key) }) {
                            Icon(
                                painterResource(R.drawable.ic_close), "Tirar ${title.replaceFirstChar { it.lowercase() }}",
                                tint = l.muted, modifier = Modifier.size(18.dp),
                            )
                        }
                    }
                }
            }
        }
        removed?.let {
            Row(
                Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("${SimText.KIND_LABEL.getValue(it.kind)} removida.", color = l.muted, style = MaterialTheme.typography.bodyMedium)
                TextAction("Desfazer", onUndo, color = l.text)
            }
        }
        if (refused.isNotEmpty()) {
            Text(
                capitalize(refused.map { SimText.KIND_NOUN.getValue(it).lowercase() }.distinct().joinToString(" e ")) +
                    " ${if (refused.size > 1) "ficaram" else "ficou"} de fora da conta. Confira o valor e o dia.",
                color = l.neg,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
        if (rows.size >= MAX_CHANGES) {
            Text("Até $MAX_CHANGES mudanças de cada vez.", Modifier.padding(horizontal = 4.dp), color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/** A block's name straight on the page, over what it holds. */
@Composable
private fun Heading(text: String) = Text(
    text,
    style = MaterialTheme.typography.bodyLarge,
    fontWeight = FontWeight.SemiBold,
    modifier = Modifier.padding(horizontal = 4.dp).semantics { heading() },
)

/** The three questions, side by side; one under the other when the text is too big for three. */
@Composable
private fun Tiles(enabled: Boolean, onAdd: (String) -> Unit) {
    val measurer = rememberTextMeasurer()
    val l = LocalLedger.current
    val name = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    val hint = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, lineHeight = 17.sp)
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        // As wide as the longest word: "parcelada" is never cut in two.
        val word = with(LocalDensity.current) {
            SimText.KINDS.flatMap { SimText.KIND_HINT.getValue(it).split(' ') }.maxOf { measurer.measure(it, hint).size.width }.toDp()
        }
        val beside = maxOf(word + 24.dp, 100.dp) * 3 + 16.dp <= maxWidth
        val tile = @Composable { k: String, modifier: Modifier ->
            val shape = RoundedCornerShape(20.dp)
            Column(
                modifier.clip(shape).background(l.surface).border(1.dp, l.border, shape)
                    .clickable(enabled = enabled, role = Role.Button) { onAdd(k) }
                    .heightIn(min = 120.dp).padding(12.dp)
                    .graphicsLayer { alpha = if (enabled) 1f else 0.5f },
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                FactTile(KIND_ICON.getValue(k), l.text, l.surface2, size = 36.dp)
                Text(SimText.KIND_LABEL.getValue(k), Modifier.padding(top = 6.dp), style = name)
                Text(SimText.KIND_HINT.getValue(k), color = l.muted, style = hint)
            }
        }
        if (beside) {
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SimText.KINDS.forEach { tile(it, Modifier.weight(1f).fillMaxHeight()) }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { SimText.KINDS.forEach { tile(it, Modifier.fillMaxWidth()) } }
        }
    }
}

/** What the months ahead spend in the day to day: the switch, one line, and how it is counted. */
@Composable
private fun PaceBlock(v: ScenarioView, onAjustes: () -> Unit, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    var how by rememberSaveable { mutableStateOf(false) }
    val style = MaterialTheme.typography.bodyMedium
    Column {
        if (v.paces.size > 1) {
            Segments(SimText.paceTitle(v.today), v.paces.map { Segment(it, SimText.PACE_LABEL[it] ?: it) }, v.pace, onPick, headed = true)
        } else {
            Heading(SimText.paceTitle(v.today))
        }
        Column(Modifier.padding(horizontal = 4.dp).padding(top = 12.dp)) {
            Text(SimText.paceText(v.pace, v.monthly), color = l.muted, style = style)
            Reveal(SimText.bareText(v), top = 12.dp) {
                // A premise the answer leans on: the tone in one dot, as the alerts carry it.
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.padding(top = 7.dp).size(6.dp).background(l.warn, CircleShape))
                    Text(it, color = l.muted, style = style)
                }
            }
            // With the Diário previsto on, Ajustes has no Teto do mês to fill: the pointer would lead nowhere.
            if (v.spends.teto == null && v.canSpend?.mode != "month") {
                TextAction("Defina um teto em Ajustes para simular com ele", onAjustes, style = style)
            }
            TextAction("Como é calculado", { how = !how }, open = how, style = style)
            if (how) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    SimText.howText(v).forEach { Text(it, color = l.muted, style = style) }
                }
            }
        }
    }
}

/** The balance day by day until the sheet ends, its two figures and every month's end. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LineCard(v: ScenarioView) {
    val l = LocalLedger.current
    val lowest = v.lowest ?: return
    val same = v.days.all { it.sim == it.sheet }
    val end = v.months.lastOrNull()
    var table by rememberSaveable { mutableStateOf(false) }
    val line = SimText.PACE_LINE[v.pace] ?: "Simulação"
    Panel {
        SimChart(
            v.days, same, v.today, v.firstNegative ?: lowest,
            "Saldo de hoje até ${SimText.dayOf(v.end, v.today)}. ${SimText.lowestLabel(v.end, v.today)}: ${money(lowest.balance)}.",
            fit = v.pace != "planilha",
            from = v.paceFrom,
            fromText = "$line →",
            simName = line,
        )
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (end != null) Figure("Fim de ${SimText.monthLabel(end.year, end.month, v.today)}", end.endSim, null, Modifier.weight(1f))
            val s = v.saving
            // "Hoje" goes in the label: alone under the figure it read as a date with no name.
            val today = s != null && s.date == v.today
            Figure(
                if (today) "Dá para guardar hoje" else "Dá para guardar",
                s?.amount,
                when {
                    today -> null
                    s != null -> "Em ${SimText.dayOf(s.date, v.today)}"
                    v.full.isNotEmpty() -> "As faturas usam ${if (v.pace == "teto") "o teto" else "a média"}"
                    v.firstNegative != null -> "O saldo fica negativo"
                    else -> "Sobra pouco no menor saldo"
                },
                Modifier.weight(1f),
            )
        }
        Column {
            TextAction("Mês a mês", { table = !table }, open = table, style = MaterialTheme.typography.bodyMedium)
            if (table) MonthTable(v, same)
        }
        readAtText(v.readAt).takeIf { it.isNotEmpty() }?.let {
            Text("Planilha lida $it.", color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

/**
 * A figure: its label, the amount (or "Nada"), and a note. It opens at its value; a new answer
 * counts it there as the chart moves to it, red while the count is below zero. TalkBack reads the
 * amount itself, never the count.
 */
@Composable
private fun Figure(label: String, cents: Long?, note: String?, modifier: Modifier) {
    val l = LocalLedger.current
    val shown = counted(cents ?: 0L, fromZero = false)
    // As wide as its own amount at least: with big text the second one goes under the first.
    Column(modifier.width(IntrinsicSize.Max).semantics(mergeDescendants = true) {}) {
        Text(label, color = l.muted, style = MaterialTheme.typography.labelMedium)
        Text(
            if (cents == null) "Nada" else money(shown),
            color = if (cents != null && shown < 0) l.neg else l.text,
            style = MaterialTheme.typography.titleLarge,
            maxLines = 1,
            softWrap = false,
            modifier = Modifier.clearAndSetSemantics { contentDescription = cents?.let(::money) ?: "Nada" },
        )
        note?.let { Text(it, color = l.muted, style = MaterialTheme.typography.labelMedium) }
    }
}

/** Every month's end, the chart in numbers: what TalkBack and a careful look read. */
@Composable
private fun MonthTable(v: ScenarioView, same: Boolean) {
    val l = LocalLedger.current
    val style = MaterialTheme.typography.bodyMedium
    val head = MaterialTheme.typography.labelMedium
    Column {
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
            Text("Fim de", Modifier.weight(1f), color = l.muted, style = head)
            if (!same) Text("Só a planilha", Modifier.weight(1f), color = l.muted, style = head, textAlign = TextAlign.End)
            Text(if (same) "Saldo" else "Simulação", Modifier.weight(1f), color = l.muted, style = head, textAlign = TextAlign.End)
        }
        v.months.forEach { m ->
            HorizontalDivider(color = l.border)
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp).semantics(mergeDescendants = true) {}) {
                Text(capitalize(SimText.monthLabel(m.year, m.month, v.today)), Modifier.weight(1f), color = l.muted, style = style)
                if (!same) Text(roundMoney(m.endSheet), Modifier.weight(1f), color = if (m.endSheet < 0) l.neg else l.text, style = style, textAlign = TextAlign.End)
                Text(roundMoney(m.endSim), Modifier.weight(1f), color = if (m.endSim < 0) l.neg else l.text, style = style, textAlign = TextAlign.End)
            }
        }
    }
}
