package dev.johnlaff.neko.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.QueueItem
import dev.johnlaff.neko.data.SaldoView
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.security.Privacy
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.plainMoney
import dev.johnlaff.neko.ui.Format.signed
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

/* The cards of Para lançar (specs/005-lancamentos, as web/lancar/Item.tsx and Saldo.tsx). */

/** What a card asked for, kept by the deck: paging away and back finds it as it is. */
internal class CardActions(scope: CoroutineScope) {
    /** Lançar, by the card's button, Ajustar or Outro valor. */
    val launch = Action(scope)
    /** Ignorar, and the two answers of a question that writes nothing. */
    val aside = Action(scope)
    val busy get() = launch.busy || aside.busy
    val done get() = launch.done || aside.done

    fun reset() {
        launch.reset()
        aside.reset()
    }
}

/** What a card of the deck asks of it, whether it is a bank's item or the Saldo (web CardProps). */
internal class Deck(
    val v: TodayView,
    val launcher: Launcher,
    val launches: Launches,
    /** The item `key` was answered: it leaves the deck, and the next one comes. */
    val onGone: (key: String) -> Unit,
    /** Set on the card in front after the one before it was answered: its first answer takes the focus. */
    val focusFirst: Boolean,
    /** It took the focus; false when there is no answer to take it, and the deck's title does. */
    val onFocused: (took: Boolean) -> Unit,
) {
    /** Writes `draft` for the item `key`, says it at the bottom of Hoje, and lets the card go. */
    suspend fun launch(draft: JsonObject, key: String, name: String, adjust: Pair<String, Long>? = null, known: Boolean = true) {
        // An item only this phone knows (the Saldo) leaves the deck; the Worker is not told its key.
        val id = launcher.launch(draft, key.takeIf { known }, adjust)
        launches.say(Toast("Lançado: $name", id, key))
        onGone(key)
    }

    suspend fun ignore(key: String, title: String) {
        launcher.ignore(key)
        launches.say(Toast("Ignorado: $title", "$IGNORED$key", key))
        onGone(key)
    }
}

/** The card itself: what does not answer dims while it writes, and why it failed goes under all. */
@Composable
private fun LaunchCard(busy: Boolean, error: String?, content: @Composable () -> Unit) =
    Panel(Modifier.semantics { if (busy) stateDescription = "Gravando" }) {
        content()
        error?.let { Failed(it) }
    }

private fun Modifier.dimmed(busy: Boolean) = graphicsLayer { alpha = if (busy) 0.6f else 1f }

/** After the card before it was answered, the first answer takes the focus, so a run goes tap by tap (web onGone). */
@Composable
private fun TakeFocus(deck: Deck, first: FocusRequester, can: Boolean) = LaunchedEffect(deck.focusFirst) {
    if (!deck.focusFirst) return@LaunchedEffect
    // A phone in touch mode keeps buttons out of focus: then the title takes it as well.
    deck.onFocused(can && runCatching { first.requestFocus(FocusDirection.Enter) }.getOrDefault(false))
}

/** One item of Para lançar: what it is, what goes to the sheet, and its answers. */
@Composable
internal fun ItemCard(
    item: QueueItem,
    deck: Deck,
    actions: CardActions,
    /** The picked option, kept by the deck so paging away and back never resets it. */
    choice: Int,
    onChoice: (Int) -> Unit,
    /** Outro valor open: the deck holds still, so a page never drops what is being typed. */
    onTyping: (Boolean) -> Unit,
) {
    val v = deck.v
    val launcher = deck.launcher
    val context = LocalContext.current
    var adjusting by rememberSaveable(item.key) { mutableStateOf(false) }
    var other by rememberSaveable(item.key) { mutableStateOf(false) }
    val option = item.options.getOrNull(choice) ?: item.options.firstOrNull()
    val draft = option?.draft
    val type = draft?.get("type")?.jsonPrimitive?.content
    val question = item.options.all { it.draft == null }
    val busy = actions.busy
    // Outro valor open: the form takes the question's place, so nothing on screen argues with the
    // value being typed.
    val adjust = item.adjust.takeIf { other && type == "card" && v.writing }
    val typing = adjust != null
    LaunchedEffect(typing) { onTyping(typing) }
    DisposableEffect(Unit) { onDispose { onTyping(false) } }
    val lines = option?.lines.orEmpty()
    val ask = item.ask
    // A total to check is never launched blind: with values hidden, the button shows them first.
    val blind = ask != null && Format.hidden
    val editable = draft.takeIf { item.adjustable && type in setOf("new", "fix", "advance") }
    val first = remember { FocusRequester() }
    val otherButton = remember { FocusRequester() }
    // Cancelar gives the focus back to the button that opened the field.
    var refocus by remember { mutableStateOf(false) }
    LaunchedEffect(refocus) {
        if (refocus) runCatching { otherButton.requestFocus() }
        refocus = false
    }
    // A bank total to check before it is written takes no focus by itself: a run of Enter never writes it.
    TakeFocus(deck, first, can = question || (ask == null && v.writing && draft != null))

    fun go() {
        val d = draft ?: return
        if (!busy) actions.launch.run(stays = true) { deck.launch(d, item.key, named(option.name, option.amount)) }
    }
    fun ignore() = actions.aside.run(stays = true) { deck.ignore(item.key, item.title) }
    val more = @Composable { More(item.title, item.url, enabled = !busy, onIgnore = ::ignore) }

    LaunchCard(busy, if (typing || adjusting) null else actions.launch.error ?: actions.aside.error) {
        val moved = if (question) item.bank.firstOrNull() else null
        ItemHead(
            { ItemMark(item, big = true) }, item.title, item.sub, Modifier.dimmed(busy),
            amount = if (ask != null || item.kind == "cartao") null
            else if (moved != null) ({ Text(money(abs(moved.amount)), color = LocalLedger.current.text, style = LaunchType.amount, maxLines = 1) })
            else ({ ItemAmount(item) }),
            // The two answers of a bill to check fill their row: the rest stays up here.
            menu = if (ask != null && !typing) more else null,
        )
        if (adjust != null && draft != null) {
            OtherValue(item, adjust, draft, lines, launcher, actions.launch, onClose = {
                other = false
                actions.launch.reset()
                refocus = true
            }) { amount -> actions.launch.run(stays = true) { deck.launch(draft, item.key, named(item.title, amount), adjust.due to amount) } }
            return@LaunchCard
        }
        item.said?.let(Format::saidText)?.let { Said(it, Modifier.dimmed(busy)) }
        if (item.kind == "cartao") Box(Modifier.dimmed(busy)) { BillBody(item) }
        item.note?.takeIf { it.isNotBlank() }?.let { Note(it, Modifier.dimmed(busy)) }
        item.atBank?.let { Note("No banco: ${it.text}, ${money(abs(it.amount))}", Modifier.dimmed(busy)) }
        if (item.options.size > 1 && !question) Segments("O que lançar", item.options.map { it.label }, choice, enabled = !busy, Modifier.dimmed(busy), onChoice)
        if (lines.isNotEmpty()) ChangeBox(lines, modifier = Modifier.dimmed(busy))
        when {
            question -> Answers {
                item.options.forEachIndexed { i, o ->
                    val use = o.answer ?: return@forEachIndexed
                    Answer(o.label, Modifier.weight(1f).then(if (i == 0) Modifier.focusRequester(first) else Modifier), enabled = !busy, about = item.title) {
                        actions.aside.run(stays = true) {
                            launcher.account(item.key.removePrefix("conta:"), use)
                            deck.onGone(item.key)
                        }
                    }
                }
                more()
            }
            ask != null -> {
                // Each answer is read with the whole question, value included.
                val asked = Format.billQuestion(ask)
                Check(asked, ask.why, Modifier.dimmed(busy))
                Answers {
                    if (blind) Answer("Mostrar valores para conferir", Modifier.weight(1f), about = item.title) { Privacy.toggle(context) }
                    else {
                        // Two even answers: neither reads as the safe tap.
                        Answer(
                            if (actions.launch.busy) "Lançando…" else "Sim, lançar", Modifier.weight(1f),
                            enabled = v.writing && (!busy || actions.launch.busy), busy = actions.launch.busy, about = asked, onClick = ::go,
                        )
                        // A closed bill's total is final: a value typed over it would not hold.
                        if (item.adjust != null) Answer("Não, outro valor", Modifier.weight(1f).focusRequester(otherButton), enabled = v.writing && !busy, about = asked) { other = true }
                        else Answer("Não, ignorar", Modifier.weight(1f), enabled = !busy, about = asked, onClick = ::ignore)
                    }
                }
            }
            else -> Answers {
                Answer(
                    if (actions.launch.busy) "Lançando…" else option?.go.let { Format.goText(it?.text ?: "Lançar", it?.amount) }, Modifier.weight(1f).focusRequester(first),
                    filled = true, enabled = v.writing && draft != null && (!busy || actions.launch.busy), busy = actions.launch.busy, about = item.title, onClick = ::go,
                )
                if (editable != null) Answer("Ajustar", enabled = v.writing && !busy, about = item.title) {
                    actions.launch.reset()
                    adjusting = true
                }
                more()
            }
        }
    }
    if (adjusting && editable != null) EntrySheet(EntryUse.Adjust(editable, item.key, lines), launcher, v.today, v.entryCards, actions.launch, { adjusting = false }) { typed ->
        // Closed while it was writing, the sheet cannot say it failed: the card does.
        actions.launch.run(stays = true) {
            deck.launch(typed, item.key, named(typed))
            adjusting = false
        }
    }
}

/** What the owner told Mia, as it was said. */
@Composable
private fun Said(text: String, modifier: Modifier) {
    val l = LocalLedger.current
    Text(
        text,
        modifier.fillMaxWidth()
            .background(l.surface2, RoundedCornerShape(topStart = Radii.inner, topEnd = Radii.inner, bottomEnd = Radii.inner, bottomStart = 6.dp))
            .padding(horizontal = 14.dp, vertical = 12.dp),
        color = l.text, style = LaunchType.note.copy(fontSize = LaunchType.answer.fontSize, lineHeight = LaunchType.note.lineHeight * 1.07f),
    )
}

@Composable
internal fun Note(text: String, modifier: Modifier = Modifier) = Text(text, modifier, color = LocalLedger.current.muted, style = LaunchType.note)

/** A total the purchases do not explain: the question, and why it is asked. */
@Composable
private fun Check(question: String, why: String, modifier: Modifier) {
    val l = LocalLedger.current
    Column(modifier.fillMaxWidth()) {
        Hairline()
        Row(
            Modifier.padding(top = 14.dp, bottom = 2.dp).semantics(mergeDescendants = true) {},
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Tile(32.dp, l.surface2, CircleShape) { Icon(AlertIcon, contentDescription = null, tint = l.warn, modifier = Modifier.size(16.dp)) }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(question, color = l.text, style = LaunchType.name)
                Text(why, color = l.muted, style = LaunchType.sub)
            }
        }
    }
}

/** One pick of two whole launches: a track with the picked one filled in ink (web .q-choice). */
@Composable
private fun Segments(name: String, labels: List<String>, picked: Int, enabled: Boolean, modifier: Modifier, onPick: (Int) -> Unit) {
    val l = LocalLedger.current
    val haptics = LocalHapticFeedback.current
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // Read with the choice, as the site's fieldset is with its legend.
        Text(name, Modifier.clearAndSetSemantics {}, color = l.muted, style = LaunchType.note)
        Row(
            Modifier.semantics { contentDescription = name }.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.panel)).padding(4.dp).height(IntrinsicSize.Min).selectableGroup(),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            labels.forEachIndexed { i, label ->
                val on = i == picked
                val ground by animateColorAsState(if (on) l.text else l.text.copy(alpha = 0f), tween(160), label = "segment")
                val ink by animateColorAsState(if (on) l.bg else l.muted, tween(160), label = "segment ink")
                Box(
                    // Each as wide as its words ask, as the site's flex does.
                    Modifier.weight(label.length + 6f).fillMaxHeight().heightIn(min = 40.dp).clip(CircleShape).background(ground)
                        .selectable(on, enabled = enabled, role = Role.RadioButton) {
                            if (!on) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                            onPick(i)
                        }
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                    contentAlignment = Alignment.Center,
                ) { Text(label, color = ink, style = LaunchType.action, textAlign = TextAlign.Center) }
            }
        }
    }
}

/** The bank's logo, or a neutral mark when the Saldo sums up more than one. */
@Composable
internal fun SaldoMark(saldo: SaldoView, big: Boolean) {
    val brand = saldo.brand
    if (brand != null) BankTile(brand, big) else IconTile(painterResource(R.drawable.ic_repeat), big)
}

/**
 * The last card of the deck when yesterday's Saldo is not the bank's: by how much, both balances,
 * and Conferir e lançar, which opens Lançar à mão with the difference on that day.
 */
@Composable
internal fun SaldoCard(saldo: SaldoView, draft: JsonObject, deck: Deck, actions: CardActions) {
    val l = LocalLedger.current
    val v = deck.v
    var open by rememberSaveable(saldo.key) { mutableStateOf(false) }
    val first = remember { FocusRequester() }
    // A bank not read for days: the difference may be old, so the button is no default.
    val stalled = v.stalled.isNotEmpty()
    val busy = actions.busy
    TakeFocus(deck, first, can = v.writing && !stalled)
    LaunchCard(busy, if (open) null else actions.launch.error ?: actions.aside.error) {
        val (over, under) = if (saldo.diff > 0) Learn.Launch.BANK_MORE else Learn.Launch.BANK_LESS
        ItemHead({ SaldoMark(saldo, big = true) }, saldo.title, saldo.sub, Modifier.dimmed(busy))
        Column(Modifier.dimmed(busy), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            TrendNote(over)
            BigMoney(abs(saldo.diff), card = true)
            TrendNote(under)
        }
        QuietBox(Modifier.dimmed(busy), vertical = 2.dp, spacing = 0.dp) {
            val row = Modifier.padding(vertical = 10.dp)
            val style = boxStyle()
            val rule = @Composable { Box(Modifier.fillMaxWidth().height(1.dp).background(l.surface3)) }
            ValueRow("No banco", money(saldo.bank), l.muted, style, row) {
                Text(money(saldo.bank), color = l.text, style = style.copy(fontWeight = LaunchType.name.fontWeight), maxLines = 1)
            }
            rule()
            ValueRow("Na planilha", money(saldo.sheet), l.muted, style, row) { Text(money(saldo.sheet), color = l.text, style = style, maxLines = 1) }
            // What the cards before this one will still move, so the three add up.
            if (saldo.launching != 0L) {
                rule()
                val launching = signed(saldo.launching, if (saldo.launching < 0) '−' else '+')
                ValueRow("Ainda em Para lançar", launching, l.muted, style, row) { Text(launching, color = l.text, style = style, maxLines = 1) }
            }
        }
        if (saldo.stale.isNotEmpty())
            Text("Sem atualizar hoje: ${saldo.stale.joinToString(", ")}. O saldo do banco pode estar velho.", Modifier.dimmed(busy), color = l.faint, style = LaunchType.sub)
        Answers {
            Answer("Conferir e lançar", Modifier.weight(1f).focusRequester(first), filled = !stalled, enabled = v.writing && !busy, about = saldo.title) {
                actions.launch.reset()
                open = true
            }
            More(saldo.title, null, enabled = !busy) { actions.aside.run(stays = true) { deck.ignore(saldo.key, saldo.title) } }
        }
    }
    if (open) EntrySheet(EntryUse.Saldo(draft), deck.launcher, v.today, v.entryCards, actions.launch, { open = false }) { typed ->
        actions.launch.run(stays = true) {
            deck.launch(typed, saldo.key, named(typed), known = false)
            open = false
        }
    }
}
