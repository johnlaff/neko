@file:OptIn(ExperimentalLayoutApi::class)

package dev.johnlaff.neko.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.BaselineShift
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.VoucherCardView
import dev.johnlaff.neko.data.VoucherMonth
import dev.johnlaff.neko.data.VoucherRow
import dev.johnlaff.neko.data.VouchersView
import dev.johnlaff.neko.ui.Format.money

/**
 * Faturas › Alelo, as the site draws it (web/faturas/Vouchers.tsx, specs/012-alelo): what the VR and
 * the VA have, when the next benefit comes and where the money went, month by month.
 */

/** Each card in Alelo's own colour for it, the same in both themes; the ink holds 4.5:1 on all of it. */
private val LIME = listOf(Color(0xFFCBE267), Color(0xFFBDD753), Color(0xFFAECB42))
private val LIME_INK = Color(0xFF00382A)
private val GREEN = listOf(Color(0xFF0B6B51), Color(0xFF00503C), Color(0xFF003A2B))

private fun iconOf(kind: String) = if (kind == "refeicao") MealIcon else CartIcon

/** The cards side by side, one under the other where two do not fit, and how to read them again. */
@Composable
internal fun VoucherCards(v: VouchersView, onRead: () -> Unit) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // Room for the longest name whole, whatever the system's text size.
        val least = with(LocalDensity.current) { maxOf(152.dp, 14.sp.toDp() * 6 + PAD * 2) }
        BoxWithConstraints {
            val abreast = ((maxWidth + GAP) / (least + GAP)).toInt().coerceIn(1, v.cards.size)
            val room = (maxWidth + GAP) / abreast - GAP - PAD * 2
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(GAP),
                verticalArrangement = Arrangement.spacedBy(GAP),
                maxItemsInEachRow = abreast,
            ) { v.cards.forEach { VoucherCard(it, room, Modifier.weight(1f).fillMaxRowHeight()) } }
        }
        FlowRow(
            Modifier.fillMaxWidth().padding(horizontal = 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            Text(v.source, Modifier.padding(end = 12.dp), color = l.muted, style = MaterialTheme.typography.labelMedium)
            Row(
                Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClickLabel = "abrir a Alelo", role = Role.Button, onClick = onRead).heightIn(min = 48.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(RefreshIcon, contentDescription = null, tint = l.text, modifier = Modifier.size(16.dp))
                Text("Ler de novo", color = l.text, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

private val GAP = 10.dp
private val PAD = 16.dp

/** [room] is how wide what it says can be. */
@Composable
private fun VoucherCard(c: VoucherCardView, room: Dp, modifier: Modifier) {
    val meal = c.kind == "refeicao"
    val ink = if (meal) LIME_INK else Color.White
    Column(
        modifier.cardGround(if (meal) LIME else GREEN).semantics(mergeDescendants = true) {}.heightIn(min = 128.dp).padding(PAD),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
            AleloMark(24)
            Icon(iconOf(c.kind), contentDescription = null, tint = ink, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.padding(top = 14.dp)) {
            Text(
                c.name,
                Modifier.semantics { heading() },
                style = MaterialTheme.typography.labelMedium.copy(color = ink, fontSize = 14.sp, fontWeight = FontWeight.Medium),
            )
            CardMoney(c.balance, ink, room)
        }
    }
}

/** `R$ 802,00` with the reais large: as the system's text size asks, up to what thousands have room for. */
@Composable
private fun CardMoney(cents: Long, ink: Color, room: Dp) {
    val density = LocalDensity.current
    fun capped(size: TextUnit, share: Float) = with(density) { minOf(size.toPx(), room.toPx() * share).toSp() }
    val large = capped(27.sp, 0.174f)
    val text = money(cents)
    val from = text.indexOfFirst { it.isDigit() || it == '•' }
    val to = text.indexOf(',').takeIf { it > 0 } ?: text.length
    val small = SpanStyle(fontSize = capped(14.sp, 0.09f), letterSpacing = 0.em)
    Text(
        buildAnnotatedString {
            withStyle(small) { append(text.substring(0, from)) }
            // The dots sit at the height of R$'s middle, not of digits that are not there.
            withStyle(SpanStyle(baselineShift = if (Format.hidden) BaselineShift(-0.14f) else null)) { append(text.substring(from, to)) }
            withStyle(small.copy(fontSize = capped(16.sp, 0.103f))) { append(text.substring(to)) }
        },
        // Its own height: lower, the dots would make the line taller and move the card.
        modifier = Modifier.padding(top = 2.dp).height(with(density) { (large * 1.2f).toDp() }).semantics { if (Format.hidden) contentDescription = "valor escondido" },
        style = MaterialTheme.typography.displayLarge.copy(color = ink, fontSize = large, lineHeight = large * 1.2f, letterSpacing = (-0.03).em, fontWeight = FontWeight.SemiBold),
        maxLines = 1,
        softWrap = false,
    )
}

/** Alelo's own mark, [tall] dp high; next to its name, it says nothing more. */
@Composable
private fun AleloMark(tall: Int) = Image(
    painterResource(R.drawable.alelo_mark),
    contentDescription = null,
    modifier = Modifier.height(tall.dp).width((tall * 61f / 40f).dp),
)

/** When the next benefit comes and what Alelo suggests a day, each as Alelo says it. */
@Composable
internal fun VoucherNext(v: VouchersView) {
    val calendar = rememberVectorPainter(StreakIcon)
    val meal = rememberVectorPainter(MealIcon)
    val rows = v.benefits.map { b -> @Composable { BuyRow(b.title, "", b.note) { RoundIcon(calendar, warn = b.late) } } } +
        v.daily.map { d -> @Composable { BuyRow(voucherDaily(d), "", d.note) { RoundIcon(meal) } } }
    RowsPanel(rows, id = { i, _ -> i }) { it() }
}

/** A month: its name, what came in and went out of the cards on screen, and each movement. */
@Composable
internal fun VoucherMonthRows(m: VoucherMonth, filter: VoucherFilter) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MonthHead(m.name, voucherSums(filter.sums(m)))
        RowsPanel(m.rows.filter(filter::shows), id = { i, _ -> i }) { Move(it, filter) }
    }
}

/** The older months, each on a line with the same sums, that opens its movements. */
@Composable
internal fun VouchersOlder(months: List<VoucherMonth>, filter: VoucherFilter) = OlderMonths(months, { it.key }) { m ->
    MonthLine(m.name, "", voucherSums(filter.sums(m))) { Rows(m.rows.filter(filter::shows), id = { i, _ -> i }) { Move(it, filter) } }
}

@Composable
private fun Move(r: VoucherRow, filter: VoucherFilter) = BuyRow(Format.maskMoney(r.title), voucherAmount(r.amount), voucherNote(r, filter)) {
    RoundIcon(rememberVectorPainter(if (r.amount > 0) PlusIcon else iconOf(r.kind)))
}

/** Before the first reading: what the page will have, and the way to it. */
@Composable
internal fun VouchersUnread(onSee: () -> Unit) = Panel(gap = 14.dp) {
    AleloMark(34)
    Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("Seu VR e seu VA aqui", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
        Text(
            "Saldo, extrato e a data do próximo benefício, lidos no site da Alelo depois do seu login.",
            color = LocalLedger.current.muted,
            style = MaterialTheme.typography.bodyMedium,
        )
    }
    Answer("Ver na Alelo", Modifier.fillMaxWidth(), filled = true, onClick = onSee)
}
