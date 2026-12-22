package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.TodayView
import kotlinx.coroutines.CoroutineScope

/* The cards of her answers that ask or do something: how to pay, what to launch, what she noted (web/mia/Cards.tsx). */

/** Para lançar as Hoje has it, for the items she leaves there: the same card, the same Lançar. */
class MiaQueue(
    val today: TodayState,
    /** Hoje is being read, silently or not. */
    val reading: Boolean,
    val launcher: Launcher,
    val launches: Launches,
    val onHoje: () -> Unit,
)

/** What her cards of Para lançar keep past their place on screen, as the deck does for its own. */
internal class Proposals(private val scope: CoroutineScope) {
    private val actions = mutableMapOf<String, CardActions>()
    val choices = mutableStateMapOf<String, Int>()

    /** The line each item writes, to say where it went once it is launched. */
    private val lines = mutableMapOf<String, String?>()

    fun actionsOf(key: String) = actions.getOrPut(key) { CardActions(scope) }

    fun see(items: List<QueueItem>) = items.forEach { i -> lines[i.key] = i.options.firstOrNull()?.lines?.firstOrNull()?.label }

    /** Launched here: the line under her words says it and undoes it, so the bar at the bottom is not needed. */
    fun take(chat: Mia2Chat, launches: Launches) {
        val t = launches.toast ?: return
        val key = t.key ?: return
        val id = t.undo?.takeIf { !it.startsWith(IGNORED) } ?: return
        if (t.failed != null || chat.turns.none { turn -> turn.parts.any { it is Mia2Lancamento && it.chave == key } }) return
        chat.launched[key] = LaunchedHere(id, lines[key])
        launches.say(null)
    }
}

/** "Como você vai pagar?": the Neko's own options, the pick sent as the owner's next message. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PayChoice(card: String?, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    var credit by rememberSaveable { mutableStateOf(card != null) }
    var times by rememberSaveable { mutableStateOf<Int?>(null) }
    var other by rememberSaveable { mutableStateOf(false) }
    var typed by rememberSaveable { mutableStateOf("") }
    val field = remember { FocusRequester() }
    val n = if (other) typed.toIntOrNull() else times
    val ready = !credit || (n != null && n in 1..MiaWords.Pay.MAX_TIMES)
    fun go() {
        if (ready) onPick(MiaWords.payAnswer(card.takeIf { credit }, n.takeIf { credit }))
    }
    Panel(gap = 14.dp) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(MiaWords.Pay.HOW, Modifier.semantics { heading() }, color = l.muted, style = LaunchType.sub)
            Chips(MiaWords.Pay.HOW) {
                if (card != null) LaunchChip(MiaWords.creditLabel(card), credit, icon = { SmallCard(card) }, start = 10.dp) { credit = true }
                LaunchChip(MiaWords.Pay.PIX, !credit, icon = { ink -> Icon(PixIcon, contentDescription = null, tint = ink, modifier = Modifier.size(16.dp)) }) { credit = false }
            }
        }
        if (credit) Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(MiaWords.Pay.TIMES, Modifier.semantics { heading() }, color = l.muted, style = LaunchType.sub)
            Chips(MiaWords.Pay.TIMES) {
                MiaWords.Pay.OPTIONS.forEach { x ->
                    LaunchChip("${x}x", !other && times == x) {
                        other = false
                        times = x
                    }
                }
                LaunchChip(MiaWords.Pay.OTHER, other) { other = true }
                if (other) {
                    PlainField(
                        typed, { typed = it.filter(Char::isDigit).take(2) }, LaunchType.answer, "",
                        Modifier.width(72.dp).align(Alignment.CenterVertically).focusRequester(field)
                            .semantics { contentDescription = "${MiaWords.Pay.OTHER_FIELD}, ${MiaWords.Pay.LIMIT.lowercase()}" },
                        keyboard = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                        actions = KeyboardActions(onDone = { go() }),
                    ) { focused, input ->
                        FieldBox(focused, Modifier.heightIn(min = 48.dp).padding(horizontal = 14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                androidx.compose.foundation.layout.Box(Modifier.weight(1f)) { input() }
                                Text("x", color = l.muted, style = LaunchType.answer)
                            }
                        }
                    }
                    LaunchedEffect(Unit) { runCatching { field.requestFocus() } }
                }
            }
            if (other) Text(MiaWords.Pay.LIMIT, Modifier.padding(top = 6.dp), color = l.muted, style = LaunchType.sub)
        }
        Answer(MiaWords.Pay.GO, Modifier.fillMaxWidth(), filled = true, enabled = ready) { go() }
    }
}

/** The card's logo inside a chip. */
@Composable
private fun SmallCard(card: String) {
    val l = LocalLedger.current
    val bank = institutionOf(card)
    Tile(24.dp, if (bank != null) androidx.compose.ui.graphics.Color(bank.bg) else l.surface2, RoundedCornerShape(8.dp)) {
        if (bank != null) Icon(
            androidx.compose.ui.res.painterResource(bank.mark), contentDescription = null,
            tint = androidx.compose.ui.graphics.Color(bank.fg), modifier = Modifier.size(15.dp),
        ) else Text(
            monogram(card), Modifier.clearAndSetSemantics {}, color = l.muted,
            // A picture, not words: it keeps to its tile at any text size.
            style = androidx.compose.material3.MaterialTheme.typography.labelSmall.copy(fontSize = with(LocalDensity.current) { 9.dp.toSp() }), maxLines = 1, softWrap = false,
        )
    }
}

/** A quiet line of something done, with what undoes it at the right; what failed goes under both. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DoneBox(error: String?, action: (@Composable () -> Unit)?, words: @Composable () -> Unit) = Column(
    Modifier.fillMaxWidth().quietTile(RoundedCornerShape(Radii.inner)).padding(horizontal = 14.dp, vertical = 4.dp),
) {
    FlowRow(
        Modifier.fillMaxWidth().heightIn(min = 48.dp),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        androidx.compose.foundation.layout.Box(Modifier.weight(1f).padding(vertical = 8.dp)) { words() }
        action?.invoke()
    }
    error?.let { androidx.compose.foundation.layout.Box(Modifier.padding(bottom = 8.dp)) { Failed(it) } }
}

/** "Lançado no Diário de 5 out", with its Desfazer. */
@Composable
private fun Launched(at: LaunchedHere, undo: Action, gone: Boolean, onUndo: () -> Unit) {
    val l = LocalLedger.current
    DoneBox(
        undo.error ?: Learn.Launch.UNDO_THERE.takeIf { gone },
        action = if (gone) null else ({ TextAction(if (undo.busy) "Desfazendo…" else "Desfazer", onUndo, color = l.text) }),
    ) {
        Row(
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(CheckIcon, contentDescription = null, tint = l.pos, modifier = Modifier.size(16.dp))
            Text(MiaWords.launchedText(at.line), color = l.text, style = LaunchType.action)
        }
    }
}

/**
 * What she left in Para lançar, with its own card and its own Lançar: the same item, the same write
 * and the same Desfazer as on Hoje. Nothing is written before that press.
 */
@Composable
internal fun Proposal(
    part: Mia2Lancamento,
    /** The last one of her answer: under it goes what happens to those not launched. */
    last: Boolean,
    /** Her answer ended: Para lançar was read again since. */
    settled: Boolean,
    queue: MiaQueue,
    keep: Proposals,
    chat: Mia2Chat,
    scope: CoroutineScope,
) {
    val key = part.chave
    val launches = queue.launches
    chat.launched[key]?.let { at ->
        val undo = remember(at) { Action(scope) }
        var gone by remember(at) { mutableStateOf(false) }
        return Launched(at, undo, gone) {
            undo.run {
                if (queue.launcher.undo(at.entryId)) {
                    launches.bringBack(key)
                    chat.launched.remove(key)
                } else gone = true
            }
        }
    }
    val v = queue.today.view
    val item = v?.queue?.find { it.key == key }
    val on = launches.answered[key]
    val answered = on != null && v != null && v.readAt <= on
    val actions = keep.actionsOf(key)
    if (item != null && !answered) {
        LaunchedEffect(Unit) { if (actions.done) actions.reset() }
        return Waiting(item, v, last, queue, keep, actions)
    }
    when {
        !answered && queue.today.error == null && (queue.reading || !settled) -> Quiet(MiaWords.LAUNCH_LOADING)
        !answered && queue.today.error != null -> Column {
            Quiet(MiaWords.LAUNCH_WAITS)
            TextAction("Abrir Hoje", queue.onHoje, color = LocalLedger.current.text)
        }
        else -> Quiet(MiaWords.LAUNCH_GONE)
    }
}

@Composable
private fun Waiting(item: QueueItem, v: TodayView, last: Boolean, queue: MiaQueue, keep: Proposals, actions: CardActions) {
    val deck = Deck(v, queue.launcher, queue.launches, onGone = { queue.launches.answer(it, v.readAt) }, focusFirst = false, onFocused = {})
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        ItemCard(item, deck, actions, keep.choices[item.key] ?: 0, { keep.choices[item.key] = it }, onTyping = {})
        if (!v.writing) Quiet(Learn.Launch.OFF) else if (last) Quiet(MiaWords.LAUNCH_WAITS)
    }
}

/** A small line under a card or an answer, said when it changes. */
@Composable
internal fun Quiet(text: String, modifier: Modifier = Modifier) = Text(
    text, modifier.semantics { liveRegion = LiveRegionMode.Polite },
    color = LocalLedger.current.muted, style = LaunchType.sub,
)

/** What she noted of what the owner told her, said at once and undone in a tap. */
@Composable
internal fun Noted(part: Mia2Anotei, talk: Mia2Talk, scope: CoroutineScope) {
    val l = LocalLedger.current
    val undo = remember(part.id) { Action(scope) }
    var undone by rememberSaveable(part.id) { mutableStateOf(false) }
    var changed by rememberSaveable(part.id) { mutableStateOf(false) }
    DoneBox(
        if (changed) MiaWords.NOTE_CHANGED else undo.error,
        action = if (undone || changed) null else ({
            TextAction(if (undo.busy) "Desfazendo…" else "Desfazer", {
                undo.run {
                    try {
                        talk.undoMemory(part.texto, part.caminho)
                        undone = true
                    } catch (e: ApiException) {
                        // It was written again since: what is there now is not this note.
                        if (e.status != 409) throw e
                        changed = true
                    }
                }
            }, color = l.text)
        }),
    ) {
        if (undone) Text(MiaWords.NOTE_UNDONE, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = l.text, style = LaunchType.note)
        else Text(
            buildAnnotatedString {
                withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(MiaWords.NOTED) }
                append(" ${Format.maskMoney(part.texto)}")
            },
            color = l.text, style = LaunchType.note,
        )
    }
}
