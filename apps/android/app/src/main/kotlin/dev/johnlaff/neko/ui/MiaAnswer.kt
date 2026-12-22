package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withAnnotation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.Mia2Numero
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/* What an answer is made of, in the order she gave it, and what comes under it (web/mia/Answer.tsx, Foot.tsx). */

/** What an answer needs from the screen around it, the same for every turn. */
internal class AnswerRoom(
    val chat: Mia2Chat,
    val talk: Mia2Talk,
    val scope: CoroutineScope,
    val open: (String, String?) -> Unit,
    val moving: SnapshotStateList<String>,
    /** Para lançar, for what she proposes; null where the screen has none. */
    val queue: MiaQueue?,
    val keep: Proposals,
)

/** A neutral pill, the tone only in its dot (web .mia-pill). */
@Composable
internal fun MiaPill(text: String, tone: String, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    val dot = when (tone) {
        "neg" -> l.neg
        "warn" -> l.warn
        else -> l.pos
    }
    Row(
        modifier.quietTile(CircleShape).heightIn(min = 28.dp).padding(horizontal = 11.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(8.dp).background(dot, CircleShape))
        Text(text, color = l.text, style = LaunchType.action, modifier = Modifier.weight(1f, fill = false))
    }
}

/**
 * "Posso comprar?": the Neko's verdict, never her words, in a neutral pill with the tone in its dot,
 * and the purchase as checked beside it; her text under them gives the reason.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Verdict(v: Mia2Veredicto) {
    val (word, tone) = MiaWords.VERDICT[v.veredito] ?: MiaWords.VERDICT.getValue("nao_cabe")
    val label = MiaWords.purchaseLabel(v)
    FlowRow(
        Modifier.clearAndSetSemantics { contentDescription = "Veredito do Neko: $word. $label" },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        MiaPill(word, tone)
        Text(label, color = LocalLedger.current.muted, style = LaunchType.sub)
    }
}

/**
 * Her board: two to four numbers, two to a row so four read as a square, all in one row with room.
 * Each counts up from zero as it arrives (an answer already read shows still). Plain, not links:
 * where they came from is in the ways out under the answer.
 */
@Composable
private fun Board(numeros: List<Mia2Numero>, count: Boolean) = Panel {
    val style = figureStyle()
    val measure = rememberTextMeasurer()
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        // With very large text a value would break in two: then each one has the whole line.
        val widest = numeros.maxOf { measure.measure(Format.money(Math.round(it.valor * 100)), style, softWrap = false).size.width }
        val half = with(LocalDensity.current) { ((maxWidth - 16.dp) / 2).roundToPx() }
        val per = if (maxWidth >= 560.dp) numeros.size else if (widest > half) 1 else 2
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            numeros.chunked(per).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    row.forEach { Figure(it, count, Modifier.weight(1f)) }
                    repeat(per - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun figureStyle() = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum")

@Composable
private fun Figure(x: Mia2Numero, count: Boolean, modifier: Modifier) {
    val l = LocalLedger.current
    val cents = Math.round(x.valor * 100)
    val shown = counted(cents, fromZero = count)
    val small = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Normal)
    Column(modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(Format.maskMoney(x.rotulo), color = l.muted, style = small.copy(fontSize = 12.5.sp))
        Text(
            Format.money(shown),
            // Hidden, a value says nothing, not even its sign, as on the site.
            color = if (cents < 0 && !Format.hidden) l.neg else l.text,
            style = figureStyle(),
            modifier = Modifier.clearAndSetSemantics { contentDescription = Format.money(cents) },
        )
        x.nota?.let { Text(Format.maskMoney(it), color = l.muted, style = small) }
    }
}

/** Right under the text that holds them: the values that came from nowhere, marked the same way. */
@Composable
private fun LooseNote(loose: List<String>) {
    val text = buildAnnotatedString {
        // Hidden, the note names no value, as on the site.
        if (Format.hidden) append(if (loose.size > 1) "Alguns valores não estão" else "Um valor não está")
        else {
            loose.forEachIndexed { i, v ->
                if (i > 0) append(", ")
                withAnnotation(LOOSE, v) { append(v.replace(' ', '\u00A0')) }
            }
            append(if (loose.size > 1) " não estão" else " não está")
        }
        append(" nos números do Neko. Confira antes de usar.")
    }
    ValueText(text, LaunchType.sub)
}

/** Her cards ask or do something: they are not part of what is read aloud as her answer. */
private fun isCard(p: Mia2Part) = p is Mia2Escolha || p is Mia2Lancamento || p is Mia2Anotei

/** Her answer's pieces, each text followed by the note on its values that came from nowhere. */
@Composable
internal fun AnswerParts(
    t: Mia2Turno,
    working: Boolean,
    /** Asked while the screen is open: what arrives rises into place. */
    fresh: Boolean,
    /** Her words come at reading pace (not an answer already read). */
    paced: Boolean,
    room: AnswerRoom,
    /** How to pay, answered on her card; null once the conversation went on. */
    onPay: ((String) -> Unit)?,
) {
    // Her pieces come in order: a chart, or her next text, waits for the words before it.
    val at = t.parts.indexOfFirst { "${t.n}:${it.id}" in room.moving }
    val parts = if (at < 0) t.parts else t.parts.take(at + 1)
    val lastItem = t.parts.lastOrNull { it is Mia2Lancamento }?.id
    val groups = buildList<MutableList<Mia2Part>> {
        parts.forEach { p -> if (isEmpty() || isCard(p) || isCard(last().last())) add(mutableListOf(p)) else last() += p }
    }
    groups.forEach { group ->
        key(group.first().let { "${it::class.simpleName}:${it.id}" }) {
            val card = group.first()
            if (isCard(card)) Box(Modifier.rise(on = fresh)) {
                when (card) {
                    is Mia2Escolha -> if (onPay != null && !working) PayChoice(card.cartao, onPay)
                    is Mia2Lancamento -> room.queue?.let { Proposal(card, card.id == lastItem, !working, it, room.keep, room.chat, room.scope) }
                    is Mia2Anotei -> Noted(card, room.talk, room.scope)
                    else -> Unit
                }
            } else Box(if (t.n in room.chat.tables) Modifier else Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
                // With its table open it was read already: the table is not read aloud by itself.
                // Read aloud once it is whole, not word by word as it comes: quiet until all of it is
                // on screen, arrived and with its last words shown.
                Column(
                    if (working || at >= 0) Modifier.clearAndSetSemantics {} else Modifier,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) { group.forEach { p -> key("${p::class.simpleName}:${p.id}") { Piece(t, p, working, fresh, paced, room) } } }
            }
        }
    }
    if (stoppedValues(t)) Quiet(MiaWords.STOPPED_VALUES)
}

@Composable
private fun Piece(t: Mia2Turno, p: Mia2Part, working: Boolean, fresh: Boolean, paced: Boolean, room: AnswerRoom) {
    val id = "${t.n}:${p.id}"
    val seen = room.chat.seen
    when (p) {
        is Mia2Texto -> {
            Mia2Rich(
                p,
                room.open,
                stopped = t.end == "parou" && p.valores == null,
                pace = Pace(
                    id,
                    done = p.valores != null || !working,
                    // Parar keeps what she wrote, all of it, at once; what was shown once stays shown.
                    on = paced && t.end != "parou" && id !in seen,
                    moving = room.moving,
                    seen = seen,
                ),
            )
            // Her values are checked once her text is whole: the note may show then, with what follows it.
            val loose = unchecked(p)
            if (loose.isNotEmpty() && id !in room.moving) Box(Modifier.rise(on = fresh)) { LooseNote(loose) }
        }
        is Mia2Desenho -> Box(Modifier.rise(on = fresh)) { MiaChart(p.grafico, fresh = fresh, table = t.n in room.chat.tables) }
        is Mia2Veredicto -> Box(Modifier.rise(on = fresh)) { Verdict(p) }
        is Mia2Numeros -> {
            Box(Modifier.rise(on = fresh)) { Board(p.numeros, count = paced && id !in seen) }
            LaunchedEffect(id) { seen += id }
        }
        else -> Unit
    }
}

/** A way on under an answer: a screen, or its charts as a table ([open] says it opens in place). */
@Composable
private fun Way(text: String, open: Boolean? = null, onClick: () -> Unit) {
    val l = LocalLedger.current
    Row(
        Modifier
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { if (open != null) stateDescription = if (open) "Aberto" else "Fechado" }
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(text, color = l.text, style = LaunchType.action)
        Disclosure(open == true, l.muted, Modifier.size(14.dp).graphicsLayer { rotationZ = if (open == null) -90f else 0f })
    }
}

/** "Ver em tabela": the numbers of an answer's charts, opened over them. */
@Composable
internal fun TableWay(n: Int, chat: Mia2Chat) {
    val open = n in chat.tables
    Way("Ver em tabela", open) { chat.tables = if (open) chat.tables - n else chat.tables + n }
}

/** What comes under an answer: her voice, the ways out, what she read and what the owner thought. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Foot(t: Mia2Turno, newest: Boolean, voice: Boolean, player: MiaPlayer, room: AnswerRoom, today: String) {
    val chat = room.chat
    val ways = if (newest) waysOut(t) else emptyList()
    val hear = chat.sessao?.let { s -> t.turno?.let { HerVoice(s, it) } }?.takeIf { voice && t.segundos != null && t.segundos > 0 }
    val charts = t.parts.any { it is Mia2Desenho }
    Column {
        if (hear != null || charts || ways.isNotEmpty()) FlowRow(
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            if (hear != null) Listen(player, hear, t.segundos!!)
            if (charts) TableWay(t.n, chat)
            ways.forEach { w -> Way(w.label) { room.open(w.tela, w.mes) } }
        }
        if (hear != null) player.error?.takeIf { it.first == hear.key }?.let { Failed(it.second) }
        ReadAndRate(t, room, today)
    }
}

/** "Leu Faturas, Parcelas e Bancos", each with when it was read, and Gostei / Não gostei. */
@Composable
private fun ReadAndRate(t: Mia2Turno, room: AnswerRoom, today: String) {
    val l = LocalLedger.current
    val read = t.fontes.isNotEmpty()
    val kept = t.turno != null
    if (!read && !kept) return
    var open by rememberSaveable { mutableStateOf(false) }
    var asking by rememberSaveable { mutableStateOf(false) }
    var said by remember { mutableStateOf("") }
    // Past the screen too: a tap on Gostei and back must not lose it.
    fun send(boa: Boolean?, motivo: String? = null) {
        said = ""
        room.scope.launch {
            if (!room.chat.rate(t, boa, motivo, room.talk)) said = MiaWords.NOT_SAVED else if (motivo != null) said = MiaWords.Rate.THANKS
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            if (read) Row(
                Modifier.weight(1f)
                    .clickable(role = Role.Button) { open = !open }
                    .semantics { stateDescription = if (open) "Aberto" else "Fechado" }
                    .heightIn(min = 48.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(TableIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(14.dp))
                Text(MiaWords.readTitle(t.fontes), Modifier.weight(1f, fill = false), color = l.muted, style = LaunchType.sub)
                Disclosure(open, l.muted, Modifier.size(12.dp))
            } else Spacer(Modifier.weight(1f))
            if (kept) Row {
                Thumb(ThumbUpIcon, MiaWords.Rate.GOOD, t.nota?.boa == true) { on ->
                    asking = false
                    send(if (on) true else null)
                }
                Thumb(ThumbDownIcon, MiaWords.Rate.BAD, t.nota?.boa == false) { on ->
                    asking = on
                    send(if (on) false else null)
                }
            }
        }
        if (open) Column(
            Modifier.fillMaxWidth().quietTile(RoundedCornerShape(Radii.inner)).padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            t.fontes.forEach { f ->
                Column(Modifier.semantics(mergeDescendants = true) {}) {
                    Text(f.nome, color = l.text, style = LaunchType.action)
                    MiaWords.sourceLine(f, MiaWords.whenOf(f.lida), today).takeIf { it.isNotEmpty() }?.let { Text(it, color = l.muted, style = LaunchType.sub) }
                }
            }
        }
        if (asking && t.nota?.boa == false) Reasons {
            asking = false
            send(false, it)
        }
        if (said.isNotEmpty()) Quiet(said)
    }
}

/** Gostei or Não gostei: in ink once picked, and picked again it is taken back. 36 drawn, 48 to tap. */
@Composable
private fun Thumb(icon: ImageVector, name: String, on: Boolean, onChange: (Boolean) -> Unit) {
    val l = LocalLedger.current
    Box(
        Modifier.size(48.dp).clip(CircleShape)
            .toggleable(on, role = Role.Button, onValueChange = onChange)
            .semantics { contentDescription = name },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(36.dp).background(if (on) l.text else Color.Transparent, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = if (on) l.bg else l.muted, modifier = Modifier.size(18.dp))
        }
    }
}

/** "O que não ficou bom?": what goes with it, never the answer's words nor its values. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Reasons(onPick: (String) -> Unit) = Panel(Modifier.rise()) {
    val l = LocalLedger.current
    Text(
        MiaWords.Rate.ASK, Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite },
        color = l.text, style = LaunchType.name,
    )
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MiaWords.Rate.REASONS.forEach { (id, text) -> ReasonChip(text) { onPick(id) } }
    }
    Text(MiaWords.Rate.NOTE, color = l.muted, style = LaunchType.sub)
}

@Composable
private fun ReasonChip(text: String, onClick: () -> Unit) {
    val l = LocalLedger.current
    Box(
        Modifier.minimumInteractiveComponentSize().clip(CircleShape).border(1.dp, l.borderInput, CircleShape)
            .clickable(role = Role.Button, onClick = onClick)
            .heightIn(min = 36.dp).padding(horizontal = 14.dp, vertical = 4.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, color = l.text, style = LaunchType.action) }
}
