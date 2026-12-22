@file:OptIn(ExperimentalLayoutApi::class)

package dev.johnlaff.neko.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.Subscription
import dev.johnlaff.neko.data.SubscriptionMark
import dev.johnlaff.neko.data.Subscriptions
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate
import kotlinx.coroutines.launch

/** Past this, a swipe decides; less springs the card back. */
private val FLING = 90.dp

/** The widest the review gets, as on the site (34rem). */
private val REVIEW_WIDTH = 544.dp

/**
 * Where a review is: the subscriptions without a decision, biggest first, or all of them when every
 * one has a decision already. The list is fixed when it opens, so a decision never moves the next
 * one, and each decision is saved as it is made.
 */
@Stable
internal class ReviewState(
    val rows: List<Subscription>,
    at: Int = 0,
    decided: Map<String, SubscriptionMark> = emptyMap(),
    failed: Map<String, SubscriptionMark> = emptyMap(),
) {
    var at by mutableIntStateOf(at)
    val now get() = rows.getOrNull(at)

    /** The first card is simply there; only one your decision (or Pular, Voltar) brings comes in. */
    var moved by mutableStateOf(false)
        private set
    val decided = mutableStateMapOf<String, SubscriptionMark>().apply { putAll(decided) }

    /** What did not save is not counted as decided: the end says which ones, to try again. */
    val failed = mutableStateMapOf<String, SubscriptionMark>().apply { putAll(failed) }

    /**
     * Decisions on their way, the first of them being sent: one at a time, because the Worker saves
     * the marks all together, and of two at once one could be lost.
     */
    private val sending = ArrayDeque<Pair<String, SubscriptionMark>>()

    /** The screen was not read again with a decision yet, and whether that was asked for meanwhile. */
    private var unread = false
    private var asked = false

    private fun save(key: String, mark: SubscriptionMark, actions: FaturasActions) {
        unread = true
        sending += key to mark
        if (sending.size == 1) send(actions)
    }

    private fun send(actions: FaturasActions) {
        val (key, mark) = sending.first()
        actions.review(key, mark) { ok ->
            if (ok) {
                failed.remove(key)
                decided[key] = mark
            } else {
                failed[key] = mark
                decided.remove(key)
            }
            sending.removeFirst()
            if (sending.isNotEmpty()) send(actions) else if (asked) read(actions)
        }
    }

    /** The end of the review, or leaving it: the screen read again once, when what was sent has arrived. */
    fun read(actions: FaturasActions) {
        asked = sending.isNotEmpty()
        if (asked || !unread) return
        unread = false
        actions.reviewed()
    }

    /** The screen already has every decision made here: its total counts them all. */
    fun countedIn(subs: Subscriptions) = rows.all { x ->
        val now = subs.items.firstOrNull { it.key == x.key }
        when (decided[x.key]) {
            null, SubscriptionMark.None -> true
            SubscriptionMark.Cancel -> now?.cancel != false
            SubscriptionMark.Keep -> now?.kept != false
        }
    }

    /** Each one was kept, now or before; skipped or not saved, nothing was decided about it. */
    val keptAll get() = rows.all { decided[it.key] == SubscriptionMark.Keep || (it.key !in failed && it.kept) }

    fun step(by: Int) {
        moved = true
        at = (at + by).coerceIn(0, rows.size)
    }

    fun decide(mark: SubscriptionMark, actions: FaturasActions) {
        val r = now ?: return
        decided[r.key] = mark
        step(1)
        save(r.key, mark, actions)
    }

    /** Sends again what did not save. */
    fun retry(actions: FaturasActions) {
        failed.toMap().forEach { (key, mark) -> save(key, mark, actions) }
        read(actions)
    }

    fun again() {
        decided.clear()
        failed.clear()
        at = 0
    }
}

@Composable
internal fun rememberReview(subs: Subscriptions): ReviewState = rememberSaveable(
    saver = listSaver<ReviewState, Any>(
        save = { s ->
            fun marks(of: Map<String, SubscriptionMark>) = HashMap(of.mapValues { it.value.name })
            listOf(s.at, marks(s.decided), marks(s.failed)) + s.rows.map { it.key }
        },
        restore = { l ->
            fun marks(of: Any) = (of as Map<*, *>).entries.associate { "${it.key}" to SubscriptionMark.valueOf("${it.value}") }
            ReviewState(l.drop(3).mapNotNull { k -> subs.items.firstOrNull { it.key == k } }, l[0] as Int, marks(l[1]), marks(l[2]))
        },
    ),
) { ReviewState(subs.items.filter { !it.cancel && !it.kept }.ifEmpty { subs.items }) }

/** The review keeps a reading measure on a wide window, in the middle of it. */
@Composable
private fun Centred(content: @Composable ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = REVIEW_WIDTH).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
    }
}

/**
 * "Revisar": one subscription a card, the next ones behind it (Monarch's review, Tinder's gesture):
 * right keeps, left cancels, with what each costs in a year. At its end, what was marked.
 */
@Composable
internal fun Review(s: ReviewState, subs: Subscriptions, actions: FaturasActions, onBack: () -> Unit) {
    val act by rememberUpdatedState(actions)
    DisposableEffect(s) { onDispose { s.read(act) } }
    val r = s.now
    LaunchedEffect(r == null) { if (r == null) s.read(act) }
    val l = LocalLedger.current
    Centred {
        if (r == null) ReviewDone(s, subs, { s.retry(actions) }, onBack) { s.again() }
        else {
            Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                s.rows.forEachIndexed { i, _ ->
                    Box(Modifier.weight(1f).height(4.dp).background(if (i <= s.at) l.pos else l.surface3, RoundedCornerShape(2.dp)))
                }
            }
            val behind = minOf(2, s.rows.size - s.at - 1)
            Box(Modifier.padding(start = 4.dp, end = 4.dp, top = 8.dp, bottom = 24.dp)) {
                val shape = RoundedCornerShape(Radii.sheet)
                if (behind > 1) Box(Modifier.matchParentSize().padding(horizontal = 18.dp).offset(y = 20.dp).background(l.surface2, shape).border(1.dp, l.border, shape))
                if (behind > 0) Box(Modifier.matchParentSize().padding(horizontal = 8.dp).offset(y = 10.dp).background(lerp(l.surface, l.surface2, 0.5f), shape).border(1.dp, l.border, shape))
                key(r.key) { ReviewCard(r, "${s.at + 1} de ${s.rows.size}", arrives = s.moved) { s.decide(it, actions) } }
            }
        }
    }
}

/** The two answers, by the thumb, in the swipe's order: left cancels, right keeps. */
@Composable
internal fun ReviewFoot(s: ReviewState, actions: FaturasActions) {
    val l = LocalLedger.current
    // Side by side while each keeps its words on a line; with large text, one under the other.
    val least = 144.dp * LocalDensity.current.fontScale
    Centred {
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            listOf(
                Triple(SubscriptionMark.Cancel, "Vou cancelar", R.drawable.ic_close),
                Triple(SubscriptionMark.Keep, "Manter", R.drawable.ic_check),
            ).forEach { (mark, label, icon) ->
                val keep = mark == SubscriptionMark.Keep
                val ink = if (keep) l.bg else l.text
                val page = l.bg.luminance() > 0.5f
                Button(
                    onClick = { s.decide(mark, actions) },
                    modifier = Modifier.weight(1f).widthIn(min = least).heightIn(min = 56.dp),
                    shape = CircleShape,
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    // On the light page a quiet grey fades into it: there it is a card's white with its hairline.
                    border = if (!keep && page) BorderStroke(1.dp, l.border) else null,
                    colors = ButtonDefaults.buttonColors(containerColor = if (keep) l.text else if (page) l.surface else l.surface2, contentColor = ink),
                ) {
                    Icon(painterResource(icon), contentDescription = null, tint = ink, modifier = Modifier.padding(end = 8.dp).size(18.dp))
                    Text(label, color = ink, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                }
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                "Ou arraste: para a esquerda cancela, para a direita mantém",
                color = l.muted,
                style = MaterialTheme.typography.bodySmall,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(28.dp)) {
                if (s.at > 0) TextAction("Voltar uma", { s.step(-1) })
                // On to the next without deciding: it stays without a decision, for another day.
                TextAction("Pular esta", { s.step(1) }, color = l.text)
            }
        }
    }
}

/** One subscription to decide: dragged sideways it tilts, and a pill says what letting go does. */
@Composable
private fun ReviewCard(r: Subscription, place: String, arrives: Boolean, decide: (SubscriptionMark) -> Unit) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val dx = remember { Animatable(0f) }
    // Fixed for this card's life, so the modifier chain never changes shape under it.
    val enter = remember { Animatable(if (arrives) 0f else 1f) }
    LaunchedEffect(Unit) { enter.animateTo(1f, tween(Motion.ENTER_MS, easing = Motion.Enter)) }
    val density = LocalDensity.current
    val fling = with(density) { FLING.toPx() }
    val tell = with(density) { 30.dp.toPx() }
    val decideNow by rememberUpdatedState(decide)
    val back = { scope.launch { dx.animateTo(0f, tween(Motion.CHANGE_MS, easing = Motion.Standard)) } }
    val name = subName(r.description)
    val shape = RoundedCornerShape(Radii.sheet)
    val tall = with(density) { LocalWindowInfo.current.containerSize.height.toDp() } * 0.52f
    Box(
        Modifier
            .fillMaxWidth()
            .graphicsLayer {
                translationX = dx.value
                rotationZ = dx.value / density.density / 25f
                translationY = (1f - enter.value) * 12.dp.toPx()
                scaleX = 0.97f + 0.03f * enter.value
                scaleY = scaleX
            }
            .pointerInput(Unit) {
                detectHorizontalDragGestures(
                    onDragEnd = {
                        if (kotlin.math.abs(dx.value) > fling) decideNow(if (dx.value > 0) SubscriptionMark.Keep else SubscriptionMark.Cancel)
                        else back()
                    },
                    onDragCancel = { back() },
                ) { change, amount ->
                    change.consume()
                    scope.launch { dx.snapTo(dx.value + amount) }
                }
            }
            .background(l.surface, shape)
            .border(1.dp, l.border, shape)
            // TalkBack decides with its own actions, as the buttons below do.
            .semantics {
                customActions = listOf(
                    CustomAccessibilityAction("Manter") { decideNow(SubscriptionMark.Keep); true },
                    CustomAccessibilityAction("Vou cancelar") { decideNow(SubscriptionMark.Cancel); true },
                )
            }
            .padding(22.dp),
    ) {
        Column(Modifier.fillMaxWidth().heightIn(min = minOf(416.dp, tall) - 44.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Box(Modifier.padding(bottom = 12.dp)) { Tile(r.description, name, R.drawable.ic_repeat, size = 44) }
                Text(
                    name,
                    style = MaterialTheme.typography.headlineSmall.copy(fontSize = 22.sp, lineHeight = 27.sp),
                    modifier = Modifier.semantics {
                        heading()
                        liveRegion = LiveRegionMode.Polite
                        contentDescription = "$name, ${money(r.amount)} por mês, $place"
                    },
                )
                Text(
                    listOfNotNull(
                        r.card,
                        "todo dia ${subDay(r)}",
                        r.history?.let { "${countOf(it.charges, "cobrança", "cobranças")} até agora" },
                    ).joinToString(" · "),
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                )
                Box(Modifier.padding(top = 14.dp)) { BigMoney(r.amount, secondary = true) }
                Text("por mês, ${money(r.amount * 12)} em um ano", color = l.muted, style = MaterialTheme.typography.bodyMedium)
                Rise(r)
                r.again?.let { AgainLine("Cobrou de novo em ${shortDate(it)}", Modifier.padding(top = 6.dp)) }
            }
            r.history?.let { h ->
                Column(
                    Modifier.padding(top = 16.dp).background(l.surface2, RoundedCornerShape(Radii.inner))
                        .padding(horizontal = 14.dp, vertical = 12.dp).semantics(mergeDescendants = true) {},
                ) {
                    TwoEnds(
                        // Where the bank's own records begin about then, it may be older than they say.
                        first = { Text(if (h.older) "Desde antes de" else "Desde", color = l.muted, style = MaterialTheme.typography.bodyMedium) },
                        second = {
                            Text(
                                "${monthWord(h.since.take(7)).take(3)} de ${h.since.take(4)}",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                        },
                    )
                }
            }
        }
        // While it is dragged, the card says what letting go does.
        val says = if (dx.value > tell) "Manter" else if (dx.value < -tell) "Vou cancelar" else null
        says?.let {
            Text(
                it,
                color = l.bg,
                fontWeight = FontWeight.SemiBold,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.align(Alignment.TopEnd).clearAndSetSemantics {}
                    .background(l.text, CircleShape).padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
    }
}

/** The end of a review: what was marked to cancel, and what it takes off each month. */
@Composable
private fun ReviewDone(
    s: ReviewState,
    subs: Subscriptions,
    onRetry: () -> Unit,
    onBack: () -> Unit,
    onAgain: () -> Unit,
) {
    val l = LocalLedger.current
    val cancel = s.rows.filter { (s.decided[it.key] ?: if (it.cancel) SubscriptionMark.Cancel else null) == SubscriptionMark.Cancel }
    Panel {
        Box(Modifier.size(44.dp).background(l.surface2, RoundedCornerShape(Radii.icon)), contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.ic_check), contentDescription = null, tint = l.pos, modifier = Modifier.size(20.dp))
        }
        PageTitle("Pronto", style = MaterialTheme.typography.headlineSmall.copy(fontSize = 22.sp, lineHeight = 27.sp))
        Text(
            if (cancel.isEmpty()) (if (s.keptAll) "Você manteve todas." else "Nenhuma marcada para cancelar.")
            else "${countOf(cancel.size, "assinatura marcada", "assinaturas marcadas")} para cancelar. Cancele cada uma no app ou no site dela; quando a cobrança parar, ela sai da lista.",
            color = l.muted,
        )
        if (cancel.isNotEmpty()) Rows(cancel, id = { _, x -> x.key }) { SubRow(it, onOpen = null) }
        // The total comes from the screen, not from adding the marks here: only once it has them all.
        if (s.countedIn(subs) && subs.toCancel > 0) Text(
            "Com todas as marcadas: ${money(subs.toCancel)} a menos por mês",
            color = l.pos,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        val lost = s.rows.filter { it.key in s.failed }
        if (lost.isNotEmpty()) FailedRetry("Não salvou: ${lost.joinToString(", ") { subName(it.description) }}.", onRetry)
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Small("Voltar para Assinaturas", filled = true, onClick = onBack)
            Small("Revisar de novo", filled = false, onClick = onAgain)
        }
    }
}
