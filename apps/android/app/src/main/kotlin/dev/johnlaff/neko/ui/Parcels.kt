@file:OptIn(ExperimentalLayoutApi::class)

package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.ParcelPlan
import dev.johnlaff.neko.data.ParcelSide
import dev.johnlaff.neko.data.Parcels
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money

/**
 * Faturas › Parcelas, as the site draws it (web/faturas/Parcels.tsx, specs/008-parcelas): every
 * purchase in parcels, the owner's apart from each person's: how much the month's bills carry, what
 * still comes after, and when each plan ends.
 */

/** A plan's name, without the bank's "05/10". */
internal fun planName(description: String) = bankLineName(BankLine(description, 0, installment = 1))

/** How much of a split purchase is this side's: `sua metade`, `metade`, `uma parte`. */
private fun shareText(p: ParcelPlan, own: Boolean): String? {
    if (p.share == null) return null
    val round = Math.round(p.amount / 2.0)
    val half = p.part == round || p.part == p.amount - round
    return if (half) (if (own) "sua metade" else "metade") else if (own) "sua parte" else "uma parte"
}

/** Whose parcels to show, with someone else's too. */
@Composable
internal fun ParcelsSides(view: Parcels, side: ParcelSide, onSide: (String) -> Unit) {
    Segments(
        "De quem são as parcelas",
        view.sides.map { s ->
            Segment(
                s.person.orEmpty(),
                s.person?.let { "De $it · ${s.count}" } ?: "Suas · ${s.count}",
                s.person?.let { p -> { PersonAvatar(p, 20) } },
            )
        },
        side.person.orEmpty(),
        onSide,
    )
}

/** A figure in a box of its own (the site's `.facts`), two to a line while they fit. */
@Composable
private fun RowScope.Fact(label: String, value: String) {
    val l = LocalLedger.current
    val least = 144.dp * LocalDensity.current.fontScale
    val shape = RoundedCornerShape(Radii.inner)
    // On the light page a quiet grey fades into it: there it is a card's white with its hairline.
    val ground = if (l.bg.luminance() > 0.5f) Modifier.background(l.surface, shape).border(1.dp, l.border, shape) else Modifier.background(l.surface2, shape)
    Column(
        Modifier.weight(1f).widthIn(min = least).then(ground).padding(horizontal = 14.dp, vertical = 12.dp).semantics(mergeDescendants = true) {},
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(label, color = l.muted, style = MaterialTheme.typography.labelMedium)
        Text(value, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
    }
}

/** What the month's bills carry, what still comes after them and when the last parcel is. */
@Composable
internal fun ParcelsHero(side: ParcelSide, view: Parcels, onHoje: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        val month = monthWord(view.month)
        PageFigure(side.person?.let { "Parte de $it nas faturas de $month" } ?: "Nas faturas de $month", side.now)
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Fact("Depois de $month", money(side.after))
            Fact("Última parcela", monthYear(side.last))
        }
        // Para lançar has the change: nothing is written without a tap.
        view.short.firstOrNull()?.let { x ->
            NavNotice(
                if (view.short.size == 1) "Faltam ${money(x.missing)} de parcelas no ${x.card} de ${monthWord(x.due.take(7))}"
                else "Faltam ${money(view.shortBy)} de parcelas em ${view.short.size} faturas",
                "Corrigir em Para lançar",
                onClick = onHoje,
            )
        }
    }
}

/** One piece per parcel, filled up to this month's: the words over it say the same. */
@Composable
private fun PlanTrack(p: ParcelPlan) {
    val l = LocalLedger.current
    Row(Modifier.fillMaxWidth().padding(top = 6.dp).clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        repeat(p.installments) { i ->
            // Paid is done: jade.
            Box(Modifier.weight(1f).height(5.dp).background(if (i < p.installment) l.pos else l.surface3, RoundedCornerShape(3.dp)))
        }
    }
}

/** Every plan of a side, the soonest to end first; a tap opens its sheet. */
@Composable
internal fun ParcelsList(side: ParcelSide, view: Parcels, onPick: (ParcelPlan) -> Unit) {
    val l = LocalLedger.current
    val plans = side.groups.flatMap { it.plans }
    // Every plan on the same card: its name on each row would only repeat.
    val oneCard = plans.map { it.card }.distinct().size == 1
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        RowsPanel(
            plans,
            id = { _, p -> "${p.card}|${p.description}|${p.first}|${p.amount}" },
            modifier = Modifier.semantics { contentDescription = "Compras parceladas" },
        ) { p ->
            BuyRow(
                name = planName(p.description),
                value = money(p.part),
                meta = listOfNotNull(
                    if (p.installment == 0) "Primeira em ${monthYear(p.first)}" else "Parcela ${p.installment} de ${p.installments}",
                    shareText(p, side.person == null),
                    p.card.takeUnless { oneCard },
                ).joinToString(" · "),
                onClick = { onPick(p) },
                label = "abrir",
                valueMeta = { ValueNote("Até ${monthYear(p.last)}") },
                chevron = false,
                iconOnTop = true,
                below = { PlanTrack(p) },
            ) { Tile(p.description, planName(p.description)) }
        }
        if (view.leftOut.isNotEmpty()) Text(
            "Sem detalhe do banco, ficam de fora: ${listed(view.leftOut)}.",
            color = l.faint,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(horizontal = 4.dp),
        )
    }
}

private enum class EndDot { Past, Ahead, Free }

/** A step of the line down the months: its dot, the month and what ends on it. */
@Composable
private fun EndStep(dot: EndDot, month: String, column: Dp, text: String, amount: Long?, last: Boolean = false) {
    val l = LocalLedger.current
    val style = MaterialTheme.typography.bodyLarge
    val ink = if (dot == EndDot.Past) l.muted else l.text
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
            .drawBehind {
                val size = 12.dp.toPx()
                // Level with the first line of words.
                val y = style.lineHeight.toPx() / 2
                val at = Offset(size / 2, y)
                if (!last) drawRoundRect(
                    l.surface3,
                    topLeft = Offset(size / 2 - 1.dp.toPx(), y + size / 2 + 2.dp.toPx()),
                    size = Size(2.dp.toPx(), this.size.height - size - 4.dp.toPx()),
                    cornerRadius = CornerRadius(1.dp.toPx()),
                )
                if (dot == EndDot.Free) drawCircle(l.text, size / 2 - 1.dp.toPx(), at, style = Stroke(2.dp.toPx()))
                else drawCircle(if (dot == EndDot.Past) l.borderInput else l.text, size / 2, at)
            }
            .padding(start = 24.dp, bottom = if (last) 0.dp else 16.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(month, color = ink, style = style, fontWeight = FontWeight.SemiBold, softWrap = false, modifier = Modifier.widthIn(min = column))
        Column(Modifier.weight(1f)) {
            TwoEnds(
                room = 120.sp,
                first = { Text(text, color = ink, style = style) },
                second = amount?.let { { Text(money(it), color = l.muted, style = style) } },
            )
        }
    }
}

/** When each plan ends, down a line: what leaves the bills, and the month they are free of it. */
@Composable
internal fun ParcelsEnds(side: ParcelSide) {
    Panel {
        PanelHead("Quando acabam")
        // As wide as the widest month, so what ends lines up down them.
        val measure = rememberTextMeasurer()
        val style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold)
        val months = listOfNotNull(side.ended?.month) + side.groups.map { it.last } + monthAfter(side.last, 1)
        val column = with(LocalDensity.current) { months.maxOf { measure.measure(monthYear(it), style, softWrap = false).size.width }.toDp() }
        val names = { plans: List<ParcelPlan> -> listed(plans.map { planName(it.description) }) }
        Column {
            side.ended?.let { e ->
                EndStep(EndDot.Past, monthYear(e.month), column, "${names(e.plans)} ${if (e.plans.size == 1) "acabou" else "acabaram"}", e.amount)
            }
            side.groups.forEach { g ->
                key(g.last) {
                    EndStep(EndDot.Ahead, monthYear(g.last), column, "${if (g.plans.size == 1) "Última parcela de" else "Últimas parcelas de"} ${names(g.plans)}", g.frees)
                }
            }
            EndStep(
                EndDot.Free, monthYear(monthAfter(side.last, 1)), column,
                side.person?.let { "$it fica sem parcelas" } ?: "Suas faturas ficam sem parcelas",
                null, last = true,
            )
        }
    }
}

/** More months than this do not fit a phone's width one by one, each with its name. */
private const val LONG_PLAN = 8

/** A plan's months: paid in jade, this month's in ink, the ones ahead quiet. */
@Composable
private fun PlanLine(p: ParcelPlan) {
    val says = Modifier.fillMaxWidth().clearAndSetSemantics {
        contentDescription = (if (p.installment == 0) "Nenhuma parcela paga" else "Parcela ${p.installment} de ${p.installments}") +
            ", de ${monthYear(p.first)} a ${monthYear(p.last)}"
    }
    if (p.installments > LONG_PLAN) LongPlan(p, says) else PlanSteps(p, says)
}

/** A long plan: one track, with its first and last month under it. */
@Composable
private fun LongPlan(p: ParcelPlan, modifier: Modifier) {
    val l = LocalLedger.current
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            repeat(p.installments) { i ->
                val color = if (i == p.installment - 1) l.text else if (i < p.installment) l.pos else l.surface3
                Box(Modifier.weight(1f).height(8.dp).background(color, RoundedCornerShape(4.dp)))
            }
        }
        TwoEnds(
            first = { ValueNote(capitalize(monthYear(p.first))) },
            second = { ValueNote(capitalize(monthYear(p.last))) },
        )
    }
}

/** A short plan: one dot for each month, with its name. */
@Composable
private fun PlanSteps(p: ParcelPlan, modifier: Modifier) = BoxWithConstraints(modifier) {
    val l = LocalLedger.current
    val least = 40.dp * LocalDensity.current.fontScale
    // In two lines, a dash would tie the end of one to nothing.
    val oneLine = maxWidth >= least * p.installments
    FlowRow(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        repeat(p.installments) { i ->
            val now = i == p.installment - 1
            val paid = i < p.installment - 1
            Column(
                Modifier.weight(1f).widthIn(min = least).drawBehind {
                    val dot = 12.dp.toPx()
                    val y = dot / 2
                    val middle = size.width / 2
                    val reach = 2.dp.toPx()
                    if (i > 0 && oneLine) drawRect(
                        l.surface3,
                        Offset(-middle + dot / 2 + reach, y - 1.dp.toPx()),
                        Size(size.width - dot - reach * 2, 2.dp.toPx()),
                    )
                    val at = Offset(middle, y)
                    if (now || paid) drawCircle(if (now) l.text else l.pos, dot / 2, at)
                    else drawCircle(l.borderInput, dot / 2 - 0.75.dp.toPx(), at, style = Stroke(1.5.dp.toPx()))
                }.padding(top = 18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    shortMonthWord(monthAfter(p.first, i)),
                    color = if (now) l.text else l.muted,
                    fontWeight = if (now) FontWeight.SemiBold else null,
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
    }
}

/** Under a plan's name in its sheet: `Nubank · parcela 5 de 10`; the row said this side's part, the head what the bank charges. */
internal fun planMeta(p: ParcelPlan) = capitalize(
    listOfNotNull(
        p.card,
        if (p.installment == 0) "primeira em ${monthYear(p.first)}" else "parcela ${p.installment} de ${p.installments}",
        "valor inteiro".takeIf { p.part != p.amount },
    ).joinToString(" · "),
)

/** One plan in its sheet: its timeline, what was paid and what is left, and whose it is. */
@Composable
internal fun ParcelDetail(
    p: ParcelPlan,
    side: String?,
    month: String,
    people: List<String>,
    onSave: (person: String?, share: Long?, after: (Boolean) -> Unit) -> Unit,
    onCard: () -> Unit,
    onDone: () -> Unit,
) {
    val l = LocalLedger.current
    PlanLine(p)
    val left = p.installments - maxOf(1, p.installment) + 1
    val lines = listOfNotNull(
        if (p.part != p.amount) (if (side == null) "Sua parte por mês" else "$side paga por mês") to money(p.part) else null,
        if (p.installment > 1) countOf(p.installment - 1, "parcela paga", "parcelas pagas") to money(p.paid) else null,
        when {
            p.installment == 0 -> countOf(left, "parcela a pagar", "parcelas a pagar")
            left == 1 -> "Falta só a de ${monthWord(month)}"
            else -> "$left a pagar, com a de ${monthWord(month)}"
        } to money(p.left),
        "Última parcela" to monthYear(p.last),
    )
    Column {
        lines.forEach { (label, value) ->
            Box(Modifier.padding(vertical = 11.dp)) { LedgerLine(label, value) }
            HorizontalDivider(color = l.border)
        }
    }
    if (p.theirCard) Text(
        if (p.person != null && p.person != p.card) "Está no ${p.card}, e a fatura desse cartão já é toda de ${p.person}."
        else "A fatura desse cartão já é toda de outra pessoa.",
        color = l.muted,
        style = MaterialTheme.typography.bodySmall,
    ) else if (p.key != null) OwnerForm(
        amount = p.amount,
        current = p.person?.let { OwnerNow(it, p.share) },
        installment = p.installment,
        installments = p.installments,
        monthly = false,
        people = people,
        onSave = onSave,
        onDone = onDone,
    )
    if (p.installment > 0) TextAction("Ver na fatura de ${monthWord(month)} ›", onCard, color = l.text)
}
