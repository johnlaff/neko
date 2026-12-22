package dev.johnlaff.neko.ui

import android.provider.Settings
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.MiaStatus
import dev.johnlaff.neko.ui.Format.shortDate
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay

/** A bill's PDF picked in the conversation: Faturas reads it, and how that goes shows here too. */
class MiaBill(val read: StatementRead, val onRead: (String) -> Unit, val onMonth: (String) -> Unit)

/** Hers is one column, wide enough for a line of reading, on any window. */
internal val MIA_WIDTH = 640.dp

/** Today in the sheet's time zone: when a source was read, and which day a conversation was. */
internal fun civilToday(): String = LocalDate.now(ZoneId.of("America/Sao_Paulo")).toString()

/**
 * Mia's screen (web/mia/Screen.tsx): the whole page for the conversation, her answer written as it
 * comes, charts and cards in it, every R$ checked against the Neko's numbers and Parar while she
 * works. Before the first conversation: what she reads, who gets it and what is kept.
 */
@Composable
fun Mia2Screen(
    status: MiaStatus?,
    talk: Mia2Talk,
    chat: Mia2Chat,
    scope: CoroutineScope,
    onBack: () -> Unit,
    onScreen: (String) -> Unit,
    onMonth: (String?) -> Unit = { onScreen("mes") },
    topic: String = "hoje",
    /** The question Mia's line on Hoje left, taken once (MiaEntry.takeQueued). */
    queued: () -> String? = { null },
    /** Conversas: the previous ones. */
    onTalks: () -> Unit = {},
    /** Para lançar, for the items she proposes. */
    queue: MiaQueue? = null,
    bill: MiaBill? = null,
    today: String = civilToday(),
) {
    if (status?.sobre == false) return MiaAbout(onBack, onStart = { talk.savePrefs(sobre = true) })
    val l = LocalLedger.current
    val focus = LocalFocusManager.current
    val density = LocalDensity.current
    val input = remember { FocusRequester() }
    val list = remember { LazyListState(chat.at.first, chat.at.second) }
    val player = rememberMiaPlayer(chat, talk)
    var seconds by remember { mutableStateOf(0) }
    DisposableEffect(Unit) { onDispose { chat.typing = false; chat.at = list.firstVisibleItemIndex to list.firstVisibleItemScrollOffset } }
    LaunchedEffect(chat.pending) {
        while (chat.pending != null) {
            seconds = ((System.currentTimeMillis() - chat.sentAt) / 1000).toInt()
            delay(1000)
        }
        seconds = 0
    }
    val paused = status?.pausadaAte
    val on = status?.ligada == true
    val resting = paused != null || chat.limited
    val lead = if (on && paused != null && !chat.limited) 1 else 0
    val turns = chat.turns
    // Questions asked while the screen is open: only their answers move; the rest were read.
    val here = remember { mutableSetOf<Int>() }
    chat.pending?.let { here += it }
    // Still when the phone asks for no animations.
    val resolver = LocalContext.current.contentResolver
    val still = remember { Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    // Her texts still showing word by word: what comes after an answer waits for them.
    val moving = remember { mutableStateListOf<String>() }
    val keep = remember { Proposals(scope) }
    queue?.today?.view?.queue?.let(keep::see)
    LaunchedEffect(queue?.launches?.toast) { queue?.let { keep.take(chat, it.launches) } }
    val room = AnswerRoom(chat, talk, scope, { tela, mes -> if (tela == "mes") onMonth(mes) else onScreen(tela) }, moving, queue, keep)

    fun send(q: String, picture: String? = chat.photo) {
        if ((q.isBlank() && picture == null) || chat.pending != null) return
        player.hush()
        chat.ask(q.trim(), scope, talk, picture)
    }
    // "Posso comprar…?" is finished in the field, focused with the keyboard up and the cursor after the words.
    val keyboard = LocalSoftwareKeyboardController.current
    fun pick(q: String) {
        val fill = MiaWords.FILLS[q] ?: return send(q)
        chat.typed = fill.text
        runCatching { input.requestFocus() }
        keyboard?.show()
    }
    fun newChat() {
        player.hush()
        chat.restart(scope, talk)
        here.clear()
        if (on && !resting) runCatching { input.requestFocus() }
    }
    // The question Mia's line on Hoje left starts a new conversation (one open stays in Conversas);
    // while she rests it waits in the field. Before her routine, which then waits for next time.
    LaunchedEffect(Unit) {
        val q = queued() ?: return@LaunchedEffect
        if (chat.pending != null) return@LaunchedEffect
        if (!on || resting) {
            chat.typed = q
            return@LaunchedEffect
        }
        chat.restart(scope, talk)
        chat.ask(q, scope, talk)
    }
    // Her routine, the first time her screen opens after it came.
    LaunchedEffect(Unit) {
        val r = runCatching { talk.routine() }.getOrNull() ?: return@LaunchedEffect
        if (chat.takeRoutine(r)) talk.routineShown(r.id)
    }
    // A question just sent shows at the top; the answer then grows under it, never scrolled away.
    LaunchedEffect(chat.pending) {
        val n = chat.pending ?: return@LaunchedEffect
        val at = turns.indexOfFirst { it.n == n }
        if (at >= 0) list.animateScrollToItem(lead + at)
    }
    // An answer done closes the keyboard it was asked from, so the answer shows; never while the next
    // question is being typed, nor after Parar, which hands the field back.
    LaunchedEffect(chat.pending == null) {
        if (chat.pending == null && chat.typing && turns.isNotEmpty() && chat.typed.isBlank() && turns.last().end != "parou") focus.clearFocus()
    }
    // Parar takes Enviar's place: a second tap on Enviar right after it is not a stop.
    val halt = {
        if (chat.pending != null && System.currentTimeMillis() - chat.sentAt >= 600) {
            chat.stop(scope, talk)
            runCatching { input.requestFocus() }
        }
    }
    val end = turns.lastOrNull()?.end
    // Nothing more fits in this conversation: only a new one goes on.
    val closed = end == "cheia" || end == "lembrancas"
    val composing = on && !resting && !closed
    // Her card asks or proposes something: that is the next step, not another question.
    val waits = turns.lastOrNull()?.parts.orEmpty().any { it is Mia2Escolha || it is Mia2Lancamento }
    val writing = chat.typed.isNotBlank() || chat.photo != null
    val purchase = lastPurchase(turns)
    val next = if (turns.isEmpty() || waits || writing || chat.pending != null || moving.isNotEmpty()) emptyList()
    else MiaWords.nextQuestions(turns.map { it.pergunta }, topic, turns.first().rotina, purchase)

    Column(
        Modifier.fillMaxSize().background(l.bg).safeDrawingPadding().semantics { paneTitle = "Mia" },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = MIA_WIDTH).fillMaxWidth().weight(1f)) {
            MiaHead(onBack) {
                RoundButton(rememberVectorPainter(TalksIcon), MiaWords.Talks.TITLE, onTalks)
                // Stays put while an answer is on its way, so the bar does not jump; usable again after.
                if (turns.isNotEmpty()) RoundButton(rememberVectorPainter(PlusIcon), MiaWords.NEW_TALK, ::newChat, enabled = chat.pending == null)
            }
            HorizontalDivider(color = l.border)
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                state = list,
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(28.dp),
            ) {
                if (status != null && !on) item(key = "off") { Text("A Mia não está ligada neste Neko.", color = l.muted) }
                if (lead == 1 && paused != null) item(key = "lead") {
                    Text("A Mia descansa até ${shortDate(paused)}. Os números seguem nas telas.", color = l.muted)
                }
                if (on && turns.isEmpty()) item(key = "hello") {
                    Hello(topic, player, asking = composing, away = writing) { pick(it) }
                }
                items(turns, key = { "t${it.n}" }) { t ->
                    val newest = t.n == turns.last().n
                    val working = chat.pending == t.n
                    val fresh = t.n in here
                    // The newest question keeps a screen's room under it: sent, it rises under the bar
                    // and her answer grows in view above the field, never behind it.
                    val floor = with(density) { list.layoutInfo.viewportSize.height.toDp() } - 40.dp
                    Column(
                        Modifier.fillMaxWidth().then(if (newest) Modifier.heightIn(min = floor.coerceAtLeast(0.dp)) else Modifier),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Asked(t, fresh)
                        AnswerParts(t, working, fresh, paced = fresh && !still, room, onPay = if (newest && chat.pending == null && composing) ({ send(it, null) }) else null)
                        // While she writes, the dots alone say more is coming.
                        if (working) Working((chat.status ?: if (t.parts.isEmpty()) miaWaiting(seconds) else "").removeSuffix("…"), chat.steps)
                        val act = if (!newest || chat.pending != null || resting) null else if (closed) ::newChat else ({ chat.retry(scope, talk) })
                        when (t.end) {
                            null -> if (!working && !(newest && moving.isNotEmpty())) Box(Modifier.rise(on = fresh)) {
                                Foot(t, newest, voice = status?.voz == true && !Format.hidden, player, room, today)
                            }
                            "descansa" -> Quiet(MiaWords.RESTING)
                            else -> {
                                // Cut short after its chart came: the numbers are still one tap away.
                                if (t.parts.any { it is Mia2Desenho }) TableWay(t.n, chat)
                                Ended(t, act, Modifier.rise(on = fresh))
                            }
                        }
                    }
                }
                if (chat.bill && bill != null) item(key = "bill") { Panel { StatementStatus(bill.read, null, bill.onMonth) } }
                if (chat.limited && end != "descansa") item(key = "limited") { Quiet(MiaWords.RESTING) }
            }
            if (composing) Composer(
                chat, input,
                hint = MiaWords.fillOf(chat.typed)?.let { MiaWords.hintFor(it, purchase) },
                canSend = writing && (chat.photo != null || !MiaWords.onlyStem(chat.typed)),
                next = next,
                fresh = here.isNotEmpty(),
                onPick = ::pick,
                onSend = { send(chat.typed) },
                onStop = halt,
                onPdf = bill?.let { rememberBillPicker(it.read, onPicked = { chat.bill = true }, onRead = it.onRead) },
            ) {
                if (queue != null) UndoBar(queue.launches.toast, queue.launcher, queue.launches::say, onUndone = { it.key?.let(queue.launches::bringBack) })
            }
        }
    }
}

/** Who she is, on every screen of hers, and the ways out of it. */
@Composable
private fun MiaHead(onBack: () -> Unit, actions: @Composable () -> Unit) {
    val l = LocalLedger.current
    Row(
        Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        RoundButton(R.drawable.ic_chevron_left, "Voltar", onBack)
        MiaAvatar(36, 26, Modifier.padding(start = 4.dp))
        Column(Modifier.weight(1f).padding(start = 6.dp)) {
            Text(
                "Mia", Modifier.semantics { heading() }, color = l.text,
                style = LaunchType.title.copy(fontSize = 17.sp, lineHeight = 21.sp),
            )
            Text(MiaWords.ROLE, color = l.muted, style = LaunchType.sub.copy(fontSize = 12.5.sp, lineHeight = 16.sp))
        }
        actions()
    }
}

@Composable
private fun MiaAvatar(size: Int, mark: Int, modifier: Modifier = Modifier) =
    Box(modifier.size(size.dp).quietTile(CircleShape), contentAlignment = Alignment.Center) { MiaMark(mark.dp) }

/** Before the first question: who she is, in her own voice, and four questions to start with. */
@Composable
private fun Hello(
    topic: String,
    player: MiaPlayer,
    /** False while she rests: nothing to ask. */
    asking: Boolean,
    /** Out of sight while a question is typed, so a tap never loses it; they keep their room. */
    away: Boolean,
    onPick: (String) -> Unit,
) {
    val l = LocalLedger.current
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MiaMark(64.dp, Modifier.padding(start = 4.dp))
        Text(
            MiaWords.HELLO, Modifier.padding(start = 4.dp, top = 10.dp).semantics { heading() },
            color = l.text, style = MaterialTheme.typography.displayLarge,
        )
        Text(
            MiaWords.HELLO_LINE, Modifier.padding(horizontal = 4.dp).widthIn(max = 420.dp),
            color = l.muted, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp, lineHeight = 23.sp),
        )
        Column(Modifier.padding(start = 4.dp)) {
            Listen(player, HerVoice.HELLO, MiaWords.HELLO_SECONDS.toDouble())
            player.error?.takeIf { it.first == HerVoice.HELLO.key }?.let { Failed(it.second) }
        }
        if (asking) Column(
            Modifier.padding(top = 8.dp).then(if (away) Modifier.graphicsLayer { alpha = 0f }.clearAndSetSemantics {} else Modifier),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // One column when the words are large: two would break them in pieces.
            val across = if (LocalDensity.current.fontScale >= 1.5f) 1 else 2
            MiaWords.starters(topic).chunked(across).forEach { row ->
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { q -> Starter(q, enabled = !away, Modifier.weight(1f).fillMaxHeight()) { onPick(q) } }
                }
            }
        }
    }
}

/** One of the first questions, a card with its picture. */
@Composable
private fun Starter(q: String, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(Radii.panel)
    val icon = when (MiaWords.questionKind(q)) {
        "teto" -> TargetIcon
        "compra" -> BagIcon
        "fatura" -> CardIcon
        else -> BarsIcon
    }
    Column(
        modifier.clip(shape).background(l.surface).border(1.dp, l.border, shape)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = if (q in MiaWords.FILLS) "começar a pergunta no campo" else null, onClick = onClick)
            .heightIn(min = 110.dp).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Tile(32.dp, l.surface2, RoundedCornerShape(10.dp)) { Icon(icon, contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp)) }
        Text(q, color = l.text, style = LaunchType.name)
    }
}

/** What the owner sent, at the right: the picture, then the words. Her routine stands there by its name. */
@Composable
private fun Asked(t: Mia2Turno, fresh: Boolean) {
    val l = LocalLedger.current
    if (t.rotina != null) return MiaPill(Format.maskMoney(t.pergunta), if (t.tom == "neg") "neg" else "pos")
    val rise = if (fresh) Modifier.rise(8.dp, 240) else Modifier
    if (t.foto != null) Row(Modifier.fillMaxWidth().then(rise)) {
        Spacer(Modifier.weight(1f))
        val picture = if (Format.hidden) null else t.foto.dados?.let { rememberPhoto(it) }
        if (picture == null) SentNote(MiaWords.Attach.SENT)
        else Image(
            picture, MiaWords.Attach.SENT,
            Modifier.widthIn(max = 240.dp).heightIn(max = 256.dp).clip(RoundedCornerShape(Radii.inner)),
            contentScale = ContentScale.Fit,
        )
    }
    if (t.pergunta.isNotEmpty()) Row(Modifier.fillMaxWidth().then(rise)) {
        Text(
            // An amount never breaks from its R$.
            Format.maskMoney(t.pergunta).replace(Regex("""R\$ (?=\S)"""), "R\\$\u00A0"),
            color = l.text,
            style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp, lineHeight = 21.5.sp),
            modifier = Modifier
                .weight(1f)
                .padding(start = 64.dp)
                .wrapContentWidth(Alignment.End)
                .quietTile(RoundedCornerShape(18.dp, 18.dp, 4.dp, 18.dp))
                .padding(horizontal = 14.dp, vertical = 9.dp),
        )
    }
}

/** What she is doing, with what she already read under it, until her answer starts. */
@Composable
private fun Working(label: String, steps: List<Mia2Step>) {
    val l = LocalLedger.current
    Column(Modifier.rise(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            Modifier.heightIn(min = 32.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (label.isNotEmpty()) MiaAvatar(32, 22, Modifier.clearAndSetSemantics {})
            Box(Modifier.weight(1f, fill = false).semantics { liveRegion = LiveRegionMode.Polite }) {
                if (label.isNotEmpty()) Text(label, color = l.text, style = MaterialTheme.typography.bodyLarge)
            }
            WaitDots(l.muted)
        }
        if (label.isNotEmpty() && steps.isNotEmpty()) Column(
            Modifier.fillMaxWidth().quietTile(RoundedCornerShape(Radii.inner)).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            steps.forEach { s ->
                Row(
                    Modifier.semantics(mergeDescendants = true) { contentDescription = if (s.done) "${s.nome}, lido" else s.nome },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (s.done) Icon(CheckIcon, contentDescription = null, tint = l.pos, modifier = Modifier.size(14.dp))
                    else Box(Modifier.size(14.dp).border(1.5.dp, l.muted, CircleShape))
                    Text(s.nome, Modifier.clearAndSetSemantics {}, color = if (s.done) l.text else l.muted, style = LaunchType.note)
                }
            }
        }
    }
}

/** How an answer that did not simply end ended, and the way on. */
@Composable
private fun Ended(t: Mia2Turno, act: (() -> Unit)?, modifier: Modifier) {
    val l = LocalLedger.current
    val words = MiaWords.ENDED[t.end] ?: MiaWords.ENDED.getValue("falhou")
    val again = t.end == "cheia" || t.end == "lembrancas" || t.canRetry
    val line = if (again) words.line else MiaWords.PHOTO_GONE
    Panel(modifier) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Tile(32.dp, l.surface2, CircleShape) {
                Icon(RefreshIcon, contentDescription = null, tint = if (t.end == "parou") l.muted else l.warn, modifier = Modifier.size(16.dp))
            }
            Column(Modifier.weight(1f)) {
                Text(words.title, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = l.text, style = LaunchType.name)
                if (line.isNotEmpty()) Text(line, Modifier.padding(top = 3.dp), color = l.muted, style = LaunchType.sub)
                if (act != null && again) SoftButton(words.again, Modifier.padding(top = 12.dp), onClick = act)
            }
        }
    }
}
