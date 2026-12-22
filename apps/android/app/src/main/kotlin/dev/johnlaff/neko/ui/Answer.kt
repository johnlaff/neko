package dev.johnlaff.neko.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.CanSpend
import dev.johnlaff.neko.data.StalledBank
import dev.johnlaff.neko.ui.Format.days
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.shortDate
import kotlin.math.abs

/**
 * What Hoje's top says for each way of following the month, word for word with the site
 * (web/Answer.tsx): the ceiling (`cards`), the Diário previsto (`month`) or the usual card's cycle.
 * The colour follows the figure: past it coral, ahead of the pace (or from 75% of the ceiling, which
 * has no pace) amber, on track jade; [said] is that colour in words, for TalkBack when a launch or
 * an undo changes it.
 */
internal data class Answer(
    val over: Boolean,
    val ahead: Boolean,
    val title: String,
    val amount: Long,
    val used: String?,
    val tone: HeroState,
    val said: String,
)

internal fun answerOf(cs: CanSpend): Answer {
    val cards = cs.mode == "cards"
    val month = cs.mode == "month"
    val over = cs.overBy > 0
    val ahead = !over && !cards && cs.paceGap < 0
    val warned = !over && cards && cs.used >= 75
    val title = when {
        cards -> if (over) "Passou do teto" else "Ainda cabem no teto"
        month -> if (over) "Passou do previsto" else "Ainda cabem no Diário"
        else -> if (over) "${cs.card} passou do plano" else "Ainda cabem no ${cs.card}"
    }
    return Answer(
        over = over,
        ahead = ahead,
        title = title,
        amount = if (over) cs.overBy else cs.left,
        // "Nubank passou do plano" already says of what: the number alone keeps the title on one line.
        used = cs.usedPercent?.let { "$it%${if (over && !cards && !month) "" else " usado"}" },
        tone = if (over) HeroState.Negative else if (ahead || warned) HeroState.Attention else HeroState.Good,
        said = when {
            over -> "$title em ${money(cs.overBy)}"
            warned -> if (cs.used == 100) "No teto" else "75% ou mais do teto"
            cards -> "Abaixo de 75% do teto"
            ahead -> if (month) "Acima do previsto até ontem" else "Acima do ritmo"
            else -> "No ritmo"
        },
    )
}

/** What the top's own box says under the bar: a line in bold and one sentence. */
internal data class TopBox(val title: String, val text: String)

/** Null for none: the ceiling has no box of its own, nor a month on its Diário. */
internal fun boxOf(cs: CanSpend, daily: Long): TopBox? {
    val a = answerOf(cs)
    if (cs.mode == "cards") return null
    if (cs.mode == "month") {
        // Ahead of the Diário, what is left gives this a day: the number first, why under it. A copy
        // kept on the phone before the field existed says nothing.
        if (!a.ahead || cs.perDay == null) return null
        return TopBox(
            if (cs.daysLeft <= 1) "${money(cs.perDay)} hoje, último dia do mês" else "${money(cs.perDay)} por dia até o fim do mês",
            "Eram ${money(daily)}. Até ontem, saíram ${money(-cs.paceGap)} a mais.",
        )
    }
    // The card's cycle: when it ends and which bill it goes to. daysLeft counts today: 1 is today.
    val at = when {
        cs.daysLeft <= 1 -> "hoje"
        cs.daysLeft == 2 -> "amanhã"
        else -> "${if (cs.closingEstimated) "perto de" else "em"} ${shortDate(cs.closing)}"
    }
    val bill = "na fatura de ${monthName(cs.due.substring(5, 7).toInt())}"
    val left = if (cs.daysLeft > 2) "Faltam ${days(cs.daysLeft - 1)}. " else ""
    return TopBox(
        "O ciclo ${if (cs.closingEstimated) "deve fechar" else "fecha"} $at",
        left + when {
            a.over -> "O que passar entra $bill."
            a.ahead -> "A fatura está ${money(-cs.paceGap)} acima do ritmo."
            else -> "O que comprar até lá entra $bill."
        },
    )
}

/** "Como é calculado", a paragraph each: the formula, the pace, the bar and the colour. */
internal fun howOf(cs: CanSpend, daily: Long, source: String): List<String> {
    val a = answerOf(cs)
    val cards = cs.mode == "cards"
    val month = cs.mode == "month"
    val gap = "${money(abs(cs.paceGap))} ${if (cs.paceGap >= 0) "abaixo" else "acima"} dele"
    val formula = when {
        cards -> listOf(
            "${money(cs.budget)} de teto no mês menos ${money(cs.bills)} que o banco já mostra nas faturas de " +
                "${monthName(cs.due.substring(5, 7).toInt())} dos seus cartões (compras, parcelas e assinaturas) e ${money(cs.pix)} " +
                "de Pix e débito de ${monthName(cs.closing.substring(5, 7).toInt())} que a planilha não planejou.",
            "O cartão e as compras de outra pessoa, as contas da planilha e o que vai para a reserva ficam de fora.",
        )
        month -> listOf(
            "${money(cs.budget)} de Diário previsto no mês (${money(daily)} por dia) menos ${money(cs.accumulated)} " +
                "gastos até ontem nos seus cartões e no Pix, como o banco mostra.",
        )
        else -> listOf(
            "${money(cs.budget)} ${
                if (cs.budgetSource == "diario") "de Diário no ciclo (${money(daily)} por dia, ${Copy.dailySource(source)})" else "de teto para o ciclo"
            } menos ${money(cs.accumulated)} na fatura.",
        )
    }
    val pace = when {
        cards || a.over -> emptyList()
        month -> listOf("O previsto até ontem era ${money(cs.paceExpected)}: o mês está $gap.")
        else -> listOf("O ritmo de hoje é ${money(cs.paceExpected)}: a fatura está $gap.")
    }
    val bar = when {
        a.over -> "Na barra, a segunda parte é o quanto passou."
        cards -> "Na barra, a primeira parte são as faturas e a segunda, o Pix e o débito."
        a.ahead -> "Na barra, a segunda parte é o que passou do ritmo."
        else -> "A barra enche com o que já foi gasto."
    }
    return formula + pace + "$bar ${if (cards) Learn.TOP_COLOUR_CEILING else Learn.TOP_COLOUR_PACE}"
}

/** A phone this short gives the figure and the lines less room, so Lançar stays above the tabs (the site's 44rem). */
@Composable
internal fun shortPhone(): Boolean {
    val window = LocalWindowInfo.current.containerSize
    return with(LocalDensity.current) { window.width.toDp() < 544.dp && window.height.toDp() <= 704.dp }
}

/** The window's width in characters' measure: what the text's size leaves of it (the site's rem). */
@Composable
private fun textRoom(): Dp = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() / fontScale }

/** Large text on a phone (130% or more on a 390 one): two things side by side go one under the other. */
@Composable
internal fun largeText(): Boolean = textRoom() <= 304.dp

/** The top once it scrolled away: the same words and colour in one line (Panels.hero's `strip`). */
@Composable
internal fun AnswerStrip(cs: CanSpend) = answerOf(cs).let { TopStrip(it.title, it.amount, it.used) }

/** What the strip holds on every screen with a top: its label, its figure and a word at the end. */
@Composable
internal fun TopStrip(label: String, amount: Long, word: String?) {
    val l = LocalLedger.current
    // Large text on a narrow phone: the amount needs the whole line, and the word is in the top.
    val roomy = with(LocalDensity.current) { (LocalWindowInfo.current.containerSize.width.toDp() - 40.dp) / fontScale } >= 256.dp
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, color = l.muted, style = MaterialTheme.typography.labelMedium)
            Text(
                money(amount),
                color = l.text,
                style = MaterialTheme.typography.headlineSmall.copy(fontSize = 22.sp, lineHeight = 26.sp, letterSpacing = (-0.02).em),
            )
        }
        word?.takeIf { roomy }?.let {
            Box(
                Modifier.heightIn(min = 28.dp).background(l.surface2, CircleShape).padding(horizontal = 11.dp, vertical = 4.dp),
                contentAlignment = Alignment.Center,
            ) { Text(it, color = l.text, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, maxLines = 1) }
        }
    }
}

/** The Pix beside the bills, in the bar and under it: 3:1 on the track in every state (ContrastTest). */
internal val PIX_PART = Color.White.copy(alpha = 0.7f)

/** What of the bar is still empty. */
internal val TRACK = Color.White.copy(alpha = 0.16f)

/**
 * How much is spent, in one smooth bar (the site's Bar, web/Figures.tsx): two parts side by side on
 * a quiet track, the ceiling's bills and Pix, or what fits and what went past it ([past], in the
 * state's light tint). The words around it say the same, so TalkBack skips it.
 */
@Composable
internal fun SpentBar(of: Long, first: Long, second: Long, past: Boolean, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    // After a launch or an undo it moves with the number, in the same 250 ms; it opens in place
    // (the first composition does not animate), and "Remove animations" makes it jump.
    val move = tween<Float>(Motion.CHANGE_MS, easing = Motion.Standard)
    fun share(n: Long) = if (of > 0) n.coerceIn(0L, of).toFloat() / of else 0f
    val a by animateFloatAsState(share(first), move, label = "first")
    val b by animateFloatAsState(share(second), move, label = "second")
    val tint = if (past) l.past else PIX_PART
    Canvas(modifier.fillMaxWidth().height(10.dp).clearAndSetSemantics {}) {
        val round = CornerRadius(5.dp.toPx())
        val gap = 3.dp.toPx()
        // A part of any size shows, never a part of nothing.
        val least = 6.dp.toPx()
        val track = Path().apply { addRoundRect(RoundRect(0f, 0f, size.width, size.height, round)) }
        clipPath(track) {
            drawRect(TRACK)
            var one = if (first > 0) maxOf(a * size.width, least) else 0f
            var two = if (second > 0) maxOf(b * size.width, least) else 0f
            // Full, the two give up the gap between them in their own measure.
            val room = size.width - if (one > 0 && two > 0) gap else 0f
            if (one + two > room) {
                val k = room / (one + two)
                one = maxOf(one * k, minOf(one, least))
                two = minOf(maxOf(two * k, minOf(two, least)), room - one)
            }
            if (one > 0) drawRoundRect(Color.White, Offset.Zero, Size(one, size.height), round)
            if (two > 0) drawRoundRect(tint, Offset(if (one > 0) one + gap else 0f, 0f), Size(two, size.height), round)
        }
    }
}

/** The 40 tile of a fact in the top, on a darker glass, or of a tip on its card (the site's `.row-icon`). */
@Composable
internal fun FactTile(icon: ImageVector, tint: Color, ground: Color, size: Dp = 40.dp, glyph: Dp = 20.dp) {
    Box(Modifier.size(size).background(ground, RoundedCornerShape(Radii.icon)), contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(glyph))
    }
}

/** The dark glass of a tile inside a box of the top, darker than the box (the site's black at 25%). */
internal val TOP_TILE = Color.Black.copy(alpha = 0.25f)

/** The top's own box: the days ahead, or the cycle's end, which is also the way to Faturas. */
@Composable
private fun TopBoxRow(cs: CanSpend, daily: Long, onFaturas: () -> Unit) {
    val box = boxOf(cs, daily) ?: return
    val l = LocalLedger.current
    val month = cs.mode == "month"
    val style = MaterialTheme.typography.bodyMedium.copy(lineHeight = 18.sp)
    Row(
        Modifier.fillMaxWidth()
            .clip(RoundedCornerShape(Radii.inner))
            .background(l.surface2)
            .then(if (month) Modifier else Modifier.clickable(onClickLabel = "abrir Faturas", role = Role.Button, onClick = onFaturas))
            .semantics(mergeDescendants = true) {}
            .padding(horizontal = 12.dp, vertical = if (shortPhone()) 8.dp else 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FactTile(if (month) MonthIcon else CardIcon, if (month) l.past else l.text, TOP_TILE)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(box.title, color = l.text, style = style, fontWeight = FontWeight.SemiBold)
            Text(box.text, color = l.muted, style = style)
        }
        if (!month) Icon(painterResource(R.drawable.ic_chevron_right), contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp))
    }
}

/**
 * How much of it is used, and the way to how it is counted: the formula, what the bar and the
 * colour say, and when the sheet was read, in a sheet one tap away. A chip 28 tall in a 48 target.
 */
@Composable
private fun Used(cs: CanSpend, daily: Long, source: String, readAt: String, onUse: (String) -> Unit, onFaturas: () -> Unit) {
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    val a = answerOf(cs)
    // The press and the focus show on the chip, not on its taller target.
    val touch = remember { MutableInteractionSource() }
    Box(
        Modifier.trim(top = 10.dp, bottom = 10.dp)
            .heightIn(min = 48.dp)
            .clickable(role = Role.Button, interactionSource = touch, indication = null) {
                onUse("calculo")
                open = true
            }
            .semantics { contentDescription = listOfNotNull(a.used, if (a.used == null) "Como é calculado" else "como é calculado").joinToString(", ") },
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier.heightIn(min = 28.dp).clip(CircleShape).background(l.surface2).indication(touch, LocalIndication.current)
                .padding(start = 11.dp, end = 8.dp, top = 4.dp, bottom = 4.dp)
                .clearAndSetSemantics {},
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(a.used ?: "Como é calculado", color = l.text, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, maxLines = 1)
            Disclosure(false, l.text, Modifier.size(14.dp))
        }
    }
    // Out of the top: in the page's own colours, not the top's white.
    if (open) NekoTheme {
        Sheet("Como é calculado", onClose = { open = false }) {
            val page = LocalLedger.current
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                howOf(cs, daily, source).forEach { Text(it, color = page.muted) }
                Text("Planilha lida ${readAtText(readAt)}", color = page.faint, style = MaterialTheme.typography.bodySmall)
            }
            // Past it, one next step and no scolding: the purchases that took it past are there.
            if (a.over) TextAction("Ver as faturas ›", { open = false; onFaturas() }, color = page.text)
        }
    }
}

/** The bar's two ends in words: what is spent on the left, of how much on the right. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BarEnds(cs: CanSpend) {
    val l = LocalLedger.current
    val end = @Composable { label: String, amount: Long ->
        Text(
            buildAnnotatedString {
                append("$label ")
                withStyle(SpanStyle(color = l.text, fontWeight = FontWeight.SemiBold)) { append(money(amount)) }
            },
            color = l.muted,
            style = MaterialTheme.typography.bodyMedium,
        )
    }
    FlowRow(
        Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(Modifier.padding(end = 16.dp)) { end(if (cs.mode == "cards") "Usado" else "Gasto", cs.accumulated) }
        end(if (cs.mode == "cards") "Teto" else if (cs.mode == "month") "Mês" else "Plano do ciclo", cs.budget)
    }
}

/** What the ceiling adds up, two figures side by side (one over the other with large text). */
@Composable
private fun TopStats(cs: CanSpend) {
    val stat = @Composable { label: String, amount: Long, line: Color, modifier: Modifier ->
        val l = LocalLedger.current
        Column(
            modifier.semantics(mergeDescendants = true) {}
                .drawBehind { drawRect(line, size = Size(2.dp.toPx(), size.height)) }
                .padding(start = 12.dp),
            verticalArrangement = Arrangement.spacedBy(1.dp),
        ) {
            Text(label, color = l.muted, style = MaterialTheme.typography.bodySmall)
            Text(money(amount), color = l.text, style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp), fontWeight = FontWeight.SemiBold)
        }
    }
    val bills = "Faturas de ${monthName(cs.due.substring(5, 7).toInt())}"
    val pix = "Pix e débito de ${monthName(cs.closing.substring(5, 7).toInt())}"
    // Each line wears its part of the bar; past the ceiling the bar splits another way, and the two
    // wear the same.
    val first = if (answerOf(cs).over) PIX_PART else Color.White
    BoxWithConstraints(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
        val narrow = with(LocalDensity.current) { maxWidth < 144.sp.toDp() * 2 + 12.dp }
        if (narrow) Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            stat(bills, cs.bills, first, Modifier.fillMaxWidth())
            stat(pix, cs.pix, PIX_PART, Modifier.fillMaxWidth())
        } else Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            stat(bills, cs.bills, first, Modifier.weight(1f))
            stat(pix, cs.pix, PIX_PART, Modifier.weight(1f))
        }
    }
}

/**
 * Hoje's answer, in the top, as the site's: what still fits (or by how much it went past), how much
 * is used, the bar and its two ends, and one box at a time under them: the days ahead on a month
 * above the Diário, the cycle's end on a card's plan, or Mia's line ([note]).
 */
@Composable
internal fun TopAnswer(
    cs: CanSpend,
    /** The Diário in use, per day, and where it comes from. */
    daily: Long,
    source: String,
    readAt: String,
    /** Banks not read for days: the figure may be missing their news, so it says so beside it. */
    stalled: List<StalledBank>,
    onUse: (String) -> Unit,
    /** Opens Faturas: from the cycle's box, or from "Como é calculado" once past it. */
    onFaturas: () -> Unit,
    note: (@Composable () -> Unit)?,
) {
    val l = LocalLedger.current
    val a = answerOf(cs)
    val cards = cs.mode == "cards"
    val month = cs.mode == "month"
    val wide = LocalWideTop.current
    val gap = if (shortPhone()) 10.dp else 14.dp
    // A change of colour under the reader's eyes is said aloud; the first colour, as the reading
    // lands, is not: the head already says the sheet was read (as the site's). Once the words change
    // (another amount, values hidden) the news is old and goes, so nobody finds there an amount the
    // screen no longer shows.
    var was by remember { mutableStateOf(a.tone) }
    var said by remember { mutableStateOf("") }
    LaunchedEffect(a.tone, a.said) {
        said = if (a.tone != was) a.said else ""
        was = a.tone
    }
    val faturas = { onUse("ver_faturas"); onFaturas() }
    val answer = @Composable {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 28.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (!cards && !month) institutionOf(cs.card)?.let { bank ->
                Box(Modifier.size(24.dp).background(Color(bank.bg), RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                    Icon(painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(14.dp))
                }
            }
            // On a desk how much is used stands beside the words it belongs to, not at the far end.
            Text(
                a.title,
                Modifier.weight(1f, fill = !wide).semantics { heading() },
                color = l.muted,
                style = MaterialTheme.typography.titleMedium.copy(lineHeight = 20.sp),
            )
            Used(cs, daily, source, readAt, onUse, faturas)
        }
        BigMoney(a.amount, l.text, inTop = true)
    }
    val rest = @Composable {
        Column(verticalArrangement = Arrangement.spacedBy(if (shortPhone()) 6.dp else 10.dp)) {
            val (first, second) = when {
                a.over -> cs.budget to cs.overBy
                // An older Worker sends no parts: all of it is one.
                cards -> (if (cs.bills + cs.pix > 0) cs.bills else cs.accumulated) to cs.pix
                a.ahead -> cs.paceExpected to -cs.paceGap
                else -> cs.accumulated to 0L
            }
            SpentBar(maxOf(cs.budget, cs.accumulated), first, second, past = a.over || a.ahead, Modifier.padding(top = 4.dp))
            BarEnds(cs)
        }
        // The head's offline pattern, a solid dot and semibold words, so it never reads as one more
        // sentence about the pace.
        if (stalled.isNotEmpty())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val dot = with(LocalDensity.current) { MaterialTheme.typography.bodyMedium.lineHeight.toDp() }
                Box(Modifier.height(dot), contentAlignment = Alignment.Center) { Box(Modifier.size(8.dp).background(l.warn, CircleShape)) }
                Text(Format.stalledText(stalled), color = l.warn, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            }
        // What the ceiling adds up, so the figure is never a mystery.
        if (cards) TopStats(cs)
        TopBoxRow(cs, daily, faturas)
        if (note != null) note()
    }
    // What the colour says sits on its own small node, there from the first frame (a live region
    // speaks when its words change) and beside the column, so the top keeps its gaps.
    val keep = TopRoom.keeper()
    val density = LocalDensity.current
    Box(Modifier.onSizeChanged { keep(with(density) { it.height.toDp() }) }) {
        TopColumns(gap, answer, rest)
        Box(Modifier.size(1.dp).semantics { liveRegion = LiveRegionMode.Polite; if (said.isNotEmpty() && said == a.said) contentDescription = said })
    }
}

/**
 * The top's two halves: one under the other, or on a desk-wide top the answer on the left and the
 * bar with its words on the right, level in the middle (as the site's from 72rem).
 */
@Composable
internal fun TopColumns(gap: Dp, answer: @Composable () -> Unit, rest: @Composable () -> Unit) {
    if (LocalWideTop.current)
        Row(horizontalArrangement = Arrangement.spacedBy(56.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(gap)) { answer() }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(gap)) { rest() }
        }
    else Column(verticalArrangement = Arrangement.spacedBy(gap)) {
        answer()
        rest()
    }
}
