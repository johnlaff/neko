package dev.johnlaff.neko.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.Mia2Conversa
import dev.johnlaff.neko.data.Mia2ConversaAberta
import dev.johnlaff.neko.data.Mia2Lembranca
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/*
 * The pages of what Mia keeps: Conversas, O que a Mia lembra and Antes de conversar (web/mia/Talks.tsx,
 * Memories.tsx, About.tsx).
 */

/** The pages of hers that open from her head and from Ajustes. */
enum class MiaPlace { Talks, Memories, About }

/** A page of hers: the way back, its name, which takes the focus as it opens, and what is on it. */
@Composable
private fun MiaPage(
    title: String,
    onBack: () -> Unit,
    line: String? = null,
    /** How many were deleted here: each takes its row away, so the page's name takes the focus. */
    deleted: Int = 0,
    action: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) = Column(
    Modifier.fillMaxSize().background(LocalLedger.current.bg).safeDrawingPadding().semantics { paneTitle = title },
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    Column(Modifier.widthIn(max = MIA_WIDTH).fillMaxWidth()) {
        Row(
            Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            RoundButton(R.drawable.ic_chevron_left, "Voltar", onBack)
            Box(Modifier.weight(1f)) {
                key(deleted) { PageTitle(title, style = MaterialTheme.typography.headlineSmall.copy(fontSize = 23.sp, lineHeight = 28.sp)) }
            }
            action?.invoke()
        }
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            line?.let { Text(it, Modifier.padding(horizontal = 4.dp), color = LocalLedger.current.muted, style = MaterialTheme.typography.bodyLarge) }
            content()
        }
    }
}

/** What a page reads as it opens; what it last read stays on screen meanwhile. */
private class PageRead(private val scope: CoroutineScope, private val read: suspend () -> Unit) {
    var busy by mutableStateOf(false)
        private set
    var failed by mutableStateOf(false)
        private set

    fun go() {
        if (busy) return
        busy = true
        scope.launch {
            try {
                read()
                failed = false
            } catch (c: CancellationException) {
                throw c
            } catch (_: Exception) {
                failed = true
            } finally {
                busy = false
            }
        }
    }
}

@Composable
private fun rememberRead(read: suspend () -> Unit): PageRead {
    val scope = rememberCoroutineScope()
    val r = remember { PageRead(scope, read) }
    LaunchedEffect(r) { r.go() }
    return r
}

/** Nothing read yet: on its way, or why not and the way to try again. */
@Composable
private fun Unread(r: PageRead, opening: String, title: String, text: String) {
    val l = LocalLedger.current
    // Said aloud too when it fails: it takes the place of the words that said it was opening.
    if (!r.failed) return Text(opening, Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = l.muted)
    Panel {
        val centre = Modifier.align(Alignment.CenterHorizontally)
        QuietMark(64.dp, centre)
        Text(title, centre.semantics { liveRegion = LiveRegionMode.Polite }, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
        Text(text, centre, color = l.muted, textAlign = TextAlign.Center)
        SoftButton(if (r.busy) "Tentando…" else "Tentar de novo", centre, onClick = r::go)
    }
}

/** What Mia keeps goes away for good, so every way to delete it asks first, in its own place. */
@Composable
private fun AskDelete(
    question: String, detail: String, confirm: String, action: Action, modifier: Modifier = Modifier,
    /** Which one, in its own words: the row it takes the place of is no longer there to say it. */
    item: String? = null, onCancel: () -> Unit, onConfirm: () -> Unit,
) {
    val l = LocalLedger.current
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(question, color = l.text, style = LaunchType.name)
            item?.let { Text(it, color = l.text, style = LaunchType.sub) }
            Text(detail, color = l.muted, style = LaunchType.sub)
        }
        Answers {
            Answer("Cancelar", Modifier.weight(1f).widthIn(min = 120.dp).takesFocus(true), onClick = onCancel)
            Danger(if (action.busy) "Apagando…" else confirm, Modifier.weight(1f).widthIn(min = 120.dp)) { if (!action.busy) onConfirm() }
        }
        action.error?.let { Failed(it) }
    }
}

/** What deletes for good: a quiet button whose words are in the colour of what goes wrong. */
@Composable
private fun Danger(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) = Box(
    modifier.clip(CircleShape).quietTile(CircleShape).clickable(role = Role.Button, onClick = onClick)
        .heightIn(min = 48.dp).padding(horizontal = 18.dp, vertical = 6.dp),
    contentAlignment = Alignment.Center,
) { Text(text, color = LocalLedger.current.neg, style = LaunchType.answer, textAlign = TextAlign.Center) }

/** "Apagar todas as conversas", at the foot of the page. */
@Composable
private fun DeleteAll(text: String, question: String, detail: String, confirm: String, action: Action, onConfirm: () -> Unit) {
    var asking by remember { mutableStateOf(false) }
    var back by remember { mutableStateOf(false) }
    if (asking) Panel { AskDelete(question, detail, confirm, action, onCancel = { asking = false; back = true }, onConfirm = onConfirm) }
    else Danger(text, Modifier.fillMaxWidth().takesFocus(back)) { asking = true }
}

/** Conversas: the previous ones, to open again or to delete. */
@Composable
fun MiaTalks(
    chat: Mia2Chat,
    talk: Mia2Talk,
    onBack: () -> Unit,
    /** Opens one, or none for a new conversation. */
    onOpen: (Mia2ConversaAberta?) -> Unit,
    today: String = civilToday(),
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val read = rememberRead { chat.talks = talk.talks() }
    val opening = remember { Action(scope) }
    val removing = remember { Action(scope) }
    var which by remember { mutableStateOf<String?>(null) }
    var gone by remember { mutableStateOf(false) }
    var deleted by remember { mutableIntStateOf(0) }
    MiaPage(
        MiaWords.Talks.TITLE, onBack, deleted = deleted,
        action = { RoundButton(rememberVectorPainter(PlusIcon), MiaWords.NEW_TALK, { onOpen(null) }) },
    ) {
        val d = chat.talks ?: return@MiaPage Unread(read, "Abrindo as conversas…", "As conversas não abriram", "Pode ser a conexão. Elas continuam guardadas.")
        if (gone) Failed(MiaWords.Talks.GONE) else opening.error?.let { Failed(it) }
        val none = d.conversas.isEmpty() && d.antigas == 0
        if (none) Text(MiaWords.Talks.EMPTY, Modifier.padding(horizontal = 4.dp), color = l.muted, style = MaterialTheme.typography.bodyLarge)
        MiaWords.talkGroups(d.conversas, today).forEach { (title, talks) ->
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(title, Modifier.padding(horizontal = 4.dp).semantics { heading() }, color = l.muted, style = MaterialTheme.typography.labelLarge)
                Panel(Modifier.clip(RoundedCornerShape(Radii.panel)), PaddingValues(0.dp), gap = 0.dp) {
                    talks.forEachIndexed { i, c ->
                        key(c.id) {
                            if (i > 0) HorizontalDivider(color = l.border)
                            TalkRow(
                                c, today, opening = opening.busy && which == c.id,
                                onOpen = {
                                    if (!opening.busy) {
                                        which = c.id
                                        gone = false
                                        opening.run {
                                            try {
                                                onOpen(talk.talk(c.id))
                                            } catch (e: ApiException) {
                                                if (e.status != 404) throw e
                                                // Deleted from another device meanwhile.
                                                gone = true
                                                read.go()
                                            }
                                        }
                                    }
                                },
                            ) {
                                talk.deleteTalk(c.id)
                                chat.forgetTalk(c.id, scope, talk)
                                deleted++
                            }
                        }
                    }
                }
            }
        }
        if (d.conversas.isNotEmpty()) Text(MiaWords.Talks.SWIPE, Modifier.fillMaxWidth(), color = l.muted, style = LaunchType.sub, textAlign = TextAlign.Center)
        if (!none) DeleteAll(
            MiaWords.Talks.DELETE_ALL, MiaWords.Talks.ASK_ALL,
            if (d.antigas > 0) "${MiaWords.Talks.ASK_ALL_LINE} ${MiaWords.olderTalks(d.antigas)}" else MiaWords.Talks.ASK_ALL_LINE,
            MiaWords.Talks.DELETE, removing,
        ) {
            removing.run {
                try {
                    talk.deleteTalks()
                } catch (e: Exception) {
                    // Some may have gone before it failed: the list says which are left.
                    read.go()
                    throw e
                }
                chat.forgetTalk(null, scope, talk)
                deleted++
            }
        }
    }
}

/** How far a row slides aside to show Apagar behind it. */
private val APART = 98.dp

/** One conversation: a tap opens it, dragged aside (or held) it can be deleted. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TalkRow(c: Mia2Conversa, today: String, opening: Boolean, onOpen: () -> Unit, onDelete: suspend () -> Unit) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val remove = remember { Action(scope) }
    var asking by remember { mutableStateOf(false) }
    // Cancelar gives the focus back to the row it came from.
    var back by remember { mutableStateOf(false) }
    if (asking) return AskDelete(
        MiaWords.Talks.ASK, MiaWords.Talks.ASK_LINE, MiaWords.Talks.DELETE, remove, Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
        item = Format.maskMoney(c.titulo), onCancel = { asking = false; back = true },
    ) { remove.run { onDelete() } }
    val apart = with(LocalDensity.current) { APART.toPx() }
    var at by remember { mutableFloatStateOf(0f) }
    val shown by androidx.compose.animation.core.animateFloatAsState(at, label = "slide")
    val title = Format.maskMoney(c.titulo)
    Box(Modifier.fillMaxWidth().clipToBounds()) {
        // Behind the row, at its right edge: there only while the row is aside.
        if (shown < 0f) Column(
            Modifier.matchParentSize().padding(start = 0.dp).background(l.surface3),
            horizontalAlignment = Alignment.End,
        ) {
            Column(
                Modifier.width(APART).weight(1f).clickable(role = Role.Button) { asking = true }
                    .semantics { contentDescription = "${MiaWords.Talks.DELETE} $title" },
                verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Icon(TrashIcon, contentDescription = null, tint = l.neg, modifier = Modifier.size(18.dp))
                Text(MiaWords.Talks.DELETE, Modifier.clearAndSetSemantics {}, color = l.text, style = LaunchType.sub.copy(fontWeight = FontWeight.SemiBold))
            }
        }
        Row(
            Modifier.fillMaxWidth().offset { IntOffset(shown.roundToInt(), 0) }.background(l.surface).takesFocus(back)
                .draggable(
                    rememberDraggableState { at = (at + it).coerceIn(-apart, 0f) },
                    Orientation.Horizontal,
                    onDragStopped = { v -> at = if (v < -300 || (v < 300 && at < -apart / 2)) -apart else 0f },
                )
                .combinedClickable(
                    role = Role.Button, onLongClickLabel = MiaWords.Talks.DELETE, onLongClick = { asking = true },
                    onClick = { if (at < 0f) at = 0f else onOpen() },
                )
                .semantics { customActions = listOf(CustomAccessibilityAction(MiaWords.Talks.DELETE) { asking = true; true }) }
                .heightIn(min = 66.dp).padding(horizontal = 16.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, color = l.text, style = LaunchType.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
                c.linha?.takeIf { it.isNotEmpty() }?.let { Text(Format.maskMoney(it), color = l.muted, style = LaunchType.sub, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
            if (opening) Spinner(l.muted)
            else Text(MiaWords.talkDay(MiaWords.whenOf(c.em)?.day ?: today, today), color = l.muted, style = LaunchType.sub)
        }
    }
}

/** O que a Mia lembra: her notes, each one a tap from gone, and whether she keeps any. */
@Composable
fun MiaMemories(chat: Mia2Chat, talk: Mia2Talk, onBack: () -> Unit, today: String = civilToday()) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val read = rememberRead { chat.memories = talk.memories() }
    val turning = remember { Action(scope) }
    val removing = remember { Action(scope) }
    var deleted by remember { mutableIntStateOf(0) }
    MiaPage(MiaWords.Memory.TITLE, onBack, line = MiaWords.Memory.LINE, deleted = deleted) {
        val d = chat.memories ?: return@MiaPage Unread(read, "Abrindo as lembranças…", "As lembranças não abriram", "Pode ser a conexão. Nada foi alterado.")
        if (d.lembrancas.isEmpty()) Panel { Text(MiaWords.Memory.EMPTY, color = l.muted) }
        else Panel(padding = PaddingValues(horizontal = 16.dp), gap = 0.dp) {
            d.lembrancas.forEachIndexed { i, m ->
                key(m.id) {
                    if (i > 0) HorizontalDivider(color = l.border)
                    MemoryRow(m, today) {
                        talk.deleteMemory(m.id)
                        chat.memories = chat.memories?.let { x -> x.copy(lembrancas = x.lembrancas.filter { it.id != m.id }) }
                        deleted++
                    }
                }
            }
        }
        Panel {
            val on = if (turning.busy) !d.ligada else d.ligada
            Setting(
                MiaWords.Memory.SWITCH, turning.error?.let { "Não salvou. Tente de novo" } ?: MiaWords.Memory.SWITCH_LINE, error = turning.error != null,
                modifier = Modifier.toggleable(on, enabled = !turning.busy, role = Role.Switch, onValueChange = toggled { want ->
                    turning.run {
                        val p = talk.savePrefs(memoria = want)
                        chat.memories = chat.memories?.copy(ligada = p.memoria)
                    }
                }),
            ) { Switch(on, onCheckedChange = null, enabled = !turning.busy, colors = switchColors()) }
        }
        if (d.lembrancas.isNotEmpty()) DeleteAll(
            MiaWords.Memory.DELETE_ALL, MiaWords.Memory.ASK_ALL, MiaWords.Memory.ASK_ALL_LINE, MiaWords.Memory.FORGET, removing,
        ) {
            removing.run {
                try {
                    talk.deleteMemories()
                } catch (e: Exception) {
                    read.go()
                    throw e
                }
                chat.memories = chat.memories?.copy(lembrancas = emptyList())
                deleted++
            }
        }
    }
}

@Composable
private fun MemoryRow(m: Mia2Lembranca, today: String, onDelete: suspend () -> Unit) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val remove = remember { Action(scope) }
    var asking by remember { mutableStateOf(false) }
    var back by remember { mutableStateOf(false) }
    if (asking) return AskDelete(
        MiaWords.Memory.ASK, MiaWords.Memory.ASK_LINE, MiaWords.Memory.FORGET, remove, Modifier.padding(vertical = 14.dp),
        item = Format.maskMoney(m.texto), onCancel = { asking = false; back = true },
    ) { remove.run { onDelete() } }
    Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(Format.maskMoney(m.texto), color = l.text, style = MaterialTheme.typography.bodyLarge.copy(lineHeight = 21.sp))
            MiaWords.whenOf(m.em)?.let { Text("${MiaWords.Memory.NOTED} ${Format.dayLabel(it.day, today)}", color = l.muted, style = LaunchType.sub) }
        }
        Box(
            Modifier.offset(x = 12.dp, y = (-4).dp).size(48.dp).clip(CircleShape).takesFocus(back).clickable(role = Role.Button) { asking = true }
                .semantics { contentDescription = "${MiaWords.Memory.FORGET}: ${Format.maskMoney(m.texto)}" },
            contentAlignment = Alignment.Center,
        ) { Icon(TrashIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(18.dp)) }
    }
}

private val ABOUT_ICONS: Map<String, ImageVector> =
    mapOf("planilha" to TableIcon, "nuvem" to CloudIcon, "relogio" to ClockIcon, "certo" to CheckIcon)

/**
 * What she reads, who gets it and what is kept: before the first conversation, with Começar
 * ([onStart]), and from Ajustes whenever wanted.
 */
@Composable
fun MiaAbout(onBack: () -> Unit, onStart: (suspend () -> Unit)? = null) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val start = remember { Action(scope) }
    Column(
        Modifier.fillMaxSize().background(l.bg).safeDrawingPadding().semantics { paneTitle = MiaWords.About.TITLE },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(Modifier.widthIn(max = MIA_WIDTH).fillMaxWidth().weight(1f)) {
            Box(Modifier.padding(horizontal = 8.dp, vertical = 6.dp)) { RoundButton(R.drawable.ic_chevron_left, "Voltar", onBack) }
            BoxWithConstraints(Modifier.weight(1f)) { Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = maxHeight).padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                MiaMark(56.dp)
                PageTitle(MiaWords.About.TITLE, style = MaterialTheme.typography.displayLarge)
                Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    MiaWords.About.ROWS.forEach { r ->
                        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                            Box(Modifier.size(40.dp).quietTile(RoundedCornerShape(12.dp)), contentAlignment = Alignment.Center) {
                                Icon(ABOUT_ICONS.getValue(r.icon), contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(r.title, Modifier.semantics { heading() }, color = l.text, style = LaunchType.title)
                                Text(r.text, color = l.muted, style = LaunchType.note.copy(fontSize = 14.5.sp))
                            }
                        }
                    }
                }
                // What to do next stands at the foot of the screen, as on the site.
                Spacer(Modifier.heightIn(min = 4.dp).weight(1f))
                if (start.error != null) Failed(MiaWords.NOT_SAVED)
                if (onStart != null) Answer(MiaWords.About.START, Modifier.fillMaxWidth(), filled = true, busy = start.busy) { start.run(stays = true) { onStart() } }
                TextAction(MiaWords.About.POLICY, { context.open(PRIVACY_URL) }, color = l.text, modifier = Modifier.align(Alignment.CenterHorizontally))
            } }
        }
    }
}
