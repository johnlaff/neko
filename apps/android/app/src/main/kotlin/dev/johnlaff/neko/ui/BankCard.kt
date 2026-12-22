package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.InvoiceRow
import dev.johnlaff.neko.ui.Format.money

internal val BANK_CARD = 22.dp

/** A card's mark on a row: its bank's when the name points to a known one, else two letters. */
@Composable
internal fun CardMark(card: String) {
    val l = LocalLedger.current
    val bank = institutionOf(card)
    Box(
        Modifier.size(36.dp).background(if (bank != null) Color(bank.bg) else l.surface2, RoundedCornerShape(Radii.icon)),
        contentAlignment = Alignment.Center,
    ) {
        if (bank != null) Icon(painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(22.dp))
        else Text(monogram(card), color = l.muted, style = MaterialTheme.typography.labelMedium)
    }
}

/**
 * A bill drawn as the card it belongs to, in its bank's colours (the site's BankCard): the mark on
 * top (the name too, where the mark does not already say it), a line, what the sheet has and the
 * last digits.
 */
@Composable
internal fun BankCard(
    c: InvoiceRow,
    /** Over the amount: where the bill stands, or what the amount is. */
    line: String,
    modifier: Modifier = Modifier,
    /** At the top right, on the bill's own page: where its cycle stands. */
    pill: String? = null,
    /** On the bill's own page: a little taller. */
    page: Boolean = false,
    onOpen: (() -> Unit)? = null,
) {
    val paint = paintOf(c.card)
    val ink = Color(paint.ink)
    val ground = remember(paint) { diagonal(paint.card.map { Color(it) }, listOf(0f, 0.48f, 1f)) }
    val shape = RoundedCornerShape(BANK_CARD)
    val lift = remember(paint) {
        Shadow(radius = 24.dp, color = Color(paint.card.last()).copy(alpha = 0.4f), spread = (-6).dp, offset = DpOffset(0.dp, 14.dp))
    }
    val small = MaterialTheme.typography.labelMedium.copy(color = ink, fontWeight = FontWeight.Medium)
    Column(
        modifier.dropShadow(shape, lift).clip(shape).background(ground)
            // For the banks as dark as the page: its edge, never a second frame.
            .border(1.dp, Color.White.copy(alpha = 0.08f), shape)
            .then(
                if (onOpen != null) Modifier.clickable(onClickLabel = "abrir a fatura", role = Role.Button, onClick = onOpen)
                else Modifier.semantics(mergeDescendants = true) {},
            )
            .heightIn(min = if (page) 184.dp else 176.dp).padding(18.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 28.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val bank = institutionOf(c.card)
            val named = needsName(c.card)
            if (bank != null) Icon(
                painterResource(bank.mark),
                contentDescription = c.card.takeUnless { named },
                // A white mark on a light card would fade into it: there it takes the card's ink.
                tint = if (bank.fg == 0xFFFFFFFF) ink else Color(bank.fg),
                modifier = Modifier.size(28.dp),
            )
            if (named) Text(
                c.card,
                style = MaterialTheme.typography.titleMedium.copy(color = ink, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f, fill = pill != null),
            ) else Spacer(Modifier.weight(1f))
            pill?.let {
                // Dark glass under white words, light glass under dark ones: both keep 4.5:1.
                val glass = if (paint.ink == 0xFFFFFFFF) Color.Black.copy(alpha = 0.22f) else Color.White.copy(alpha = 0.24f)
                Text(
                    it,
                    style = MaterialTheme.typography.labelSmall.copy(color = ink, fontWeight = FontWeight.SemiBold),
                    modifier = Modifier.background(glass, CircleShape).padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
        }
        Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(line, style = small)
            // The site's min(1.75rem, 8vw): a large system text never pushes it past the card's edge.
            val density = LocalDensity.current
            val window = LocalWindowInfo.current.containerSize.width
            val size = with(density) { minOf(28.sp.toPx(), window * 0.08f).toSp() }
            Text(
                money(c.amount),
                style = MaterialTheme.typography.displayLarge.copy(color = ink, fontSize = size, lineHeight = size * 1.2f, letterSpacing = (-0.03).em),
                maxLines = 1,
                softWrap = false,
            )
        }
        // No digits known: their line stays, so amounts side by side keep one height.
        Text(
            c.last4?.let { "•••• $it" } ?: "",
            style = small.copy(letterSpacing = 0.08.em, fontWeight = null),
            modifier = if (c.last4 != null) Modifier.semantics { contentDescription = "Final ${c.last4}" } else Modifier,
        )
    }
}
