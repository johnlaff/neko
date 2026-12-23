@file:OptIn(ExperimentalLayoutApi::class)

package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.PointsDetail
import dev.johnlaff.neko.data.PointsExpiry
import dev.johnlaff.neko.data.PointsMonth
import dev.johnlaff.neko.data.PointsRow
import dev.johnlaff.neko.data.PointsView

/**
 * Faturas › Pontos Livelo, as the site draws it (web/faturas/Points.tsx, specs/011-pontos): how many
 * points there are and where that comes from, what expires next, then what came in and went out, month
 * by month.
 */

/** Livelo's own colour, deepened until white holds 4.5:1 on the whole card. */
private val LIVELO = listOf(Color(0xFFDF0979), Color(0xFFC2086A), Color(0xFF8A0A4C))

/** What a movement was: a card's bill, a ride, a purchase, an exchange, a difference. */
@Composable
internal fun PointsIcon(icon: String, size: Int = 36, warn: Boolean = false) = RoundIcon(
    rememberVectorPainter(
        when (icon) {
            "cartao" -> CardIcon
            "viagem" -> CarIcon
            "troca" -> GiftIcon
            "ajuste" -> DiffIcon
            else -> BagIcon
        },
    ),
    warn = warn,
    size = size,
)

/** The balance as the bills are drawn, a card in Livelo's colour, white on it in both themes. */
@Composable
internal fun PointsCard(v: PointsView) {
    val small = MaterialTheme.typography.labelMedium.copy(color = Color.White)
    Column(
        Modifier.fillMaxWidth().cardGround(LIVELO).semantics(mergeDescendants = true) {}.heightIn(min = 184.dp).padding(18.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Box(Modifier.heightIn(min = 28.dp), contentAlignment = Alignment.CenterStart) {
            Icon(painterResource(R.drawable.livelo_mark), contentDescription = "Livelo", tint = Color.White, modifier = Modifier.width(93.7.dp).height(20.dp))
        }
        Column(Modifier.padding(vertical = 12.dp)) {
            Text("Seu saldo", style = small.copy(fontSize = 14.sp, fontWeight = FontWeight.Medium), modifier = Modifier.semantics { heading() })
            // The site's min(2.875rem, 12vw): a large system text never pushes it past the card's edge.
            val density = LocalDensity.current
            val window = LocalWindowInfo.current.containerSize.width
            val size = with(density) { minOf(46.sp.toPx(), window * 0.12f).toSp() }
            val figure = MaterialTheme.typography.displayLarge.copy(color = Color.White, fontWeight = FontWeight.SemiBold)
            val spoken = if (Format.hidden) "valor escondido" else pointsText(v.balance)
            FlowRow(
                Modifier.clearAndSetSemantics { contentDescription = spoken },
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    points(v.balance),
                    style = figure.copy(fontSize = size, lineHeight = size * 1.1f, letterSpacing = (-0.04).em),
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.alignByBaseline(),
                )
                Text(
                    pointsWord(v.balance),
                    style = figure.copy(fontSize = 19.sp, lineHeight = 24.sp, letterSpacing = (-0.01).em),
                    modifier = Modifier.alignByBaseline(),
                )
            }
        }
        Text(v.source, style = small)
    }
}

/**
 * What expires next, as last read on Livelo's page. Only that page says it, so [onSee] opens it: from
 * the button before the first reading, and from the row to read it again.
 */
@Composable
internal fun PointsExpiryCard(e: PointsExpiry?, onSee: () -> Unit) {
    val clock = rememberVectorPainter(ClockIcon)
    if (e != null) return RowsPanel(listOf(e), id = { i, _ -> i }) {
        BuyRow(
            name = e.title,
            value = if (e.points > 0) points(e.points) else "",
            meta = e.note,
            onClick = onSee,
            label = "ler de novo na Livelo",
        ) { RoundIcon(clock, warn = e.soon) }
    }
    Panel(gap = 14.dp) {
        Row(
            Modifier.semantics(mergeDescendants = true) {},
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RoundIcon(clock)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(EXPIRY, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                Text("A Livelo só mostra isso depois do login.", color = LocalLedger.current.muted, style = MaterialTheme.typography.labelMedium)
            }
        }
        Answer("Ver na Livelo", Modifier.fillMaxWidth(), raised = true, onClick = onSee)
    }
}

/** Over a month of a statement: its name, and what came in and went out of it. */
@Composable
internal fun MonthHead(name: String, sums: String) = FlowRow(
    Modifier.fillMaxWidth().padding(horizontal = 4.dp),
    horizontalArrangement = Arrangement.SpaceBetween,
    itemVerticalAlignment = Alignment.Bottom,
) {
    Text(
        name,
        style = MaterialTheme.typography.bodyLarge,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(end = 12.dp).semantics { heading() },
    )
    Text(sums, color = LocalLedger.current.muted, style = MaterialTheme.typography.labelMedium)
}

/** A month: its name, what came in and went out of it, and each movement. */
@Composable
internal fun PointsMonthRows(m: PointsMonth, onPick: (PointsRow) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        MonthHead(m.name, pointsSums(m.entered, m.left))
        RowsPanel(m.rows, id = { i, _ -> i }) { r ->
            BuyRow(
                name = r.title,
                value = signedPoints(r.points),
                meta = r.note,
                onClick = if (r.detail != null) ({ onPick(r) }) else null,
                label = "abrir",
                chevronRoom = m.rows.any { it.detail != null },
            ) { PointsIcon(r.icon) }
        }
    }
}

/** Under the oldest month: from which day the history is. */
@Composable
internal fun HistorySince(day: String, today: String) = HistoryFoot(historySince(day, today))

@Composable
internal fun HistoryFoot(text: String) = Text(
    text,
    color = LocalLedger.current.faint,
    style = MaterialTheme.typography.bodySmall,
    modifier = Modifier.padding(horizontal = 4.dp),
)

/** A partner's month in its sheet: each credit it gave, the newest first. */
@Composable
internal fun PointsCredits(d: PointsDetail, today: String) {
    val l = LocalLedger.current
    Column {
        d.each.forEach { c ->
            Box(Modifier.padding(vertical = 11.dp)) { LedgerLine(buyDay(c.date, today), signedPoints(c.points)) }
            HorizontalDivider(color = l.border)
        }
    }
}
