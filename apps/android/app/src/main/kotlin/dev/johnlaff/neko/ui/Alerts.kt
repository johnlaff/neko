package dev.johnlaff.neko.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.Insight

/** What each warning is about, drawn: the one place its colour shows (the site's ALERT_ICON). */
private fun iconOf(kind: String): ImageVector = when (kind) {
    "goes-negative", "month-negative" -> TrendDownIcon
    "bill-above-average", "fixed-up" -> TrendUpIcon
    "no-spending-ahead" -> MonthIcon
    "closing-estimated" -> CardIcon
    else -> ReceiptIcon
}

/**
 * A line of a card, or a loose one: an icon's tile, the words in bold with a quiet line under them,
 * and a chevron when a tap opens something (the site's `.alert` and `.streak-line`).
 */
@Composable
internal fun FactRow(
    icon: ImageVector,
    tint: Color,
    title: String,
    detail: String?,
    onClick: (() -> Unit)?,
    padding: PaddingValues,
    modifier: Modifier = Modifier,
) {
    val l = LocalLedger.current
    Row(
        modifier.fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .semantics(mergeDescendants = true) {}
            .padding(padding),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        FactTile(icon, tint, l.surface2, size = 32.dp, glyph = 18.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, color = l.text, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
            detail?.let { Text(it, color = l.muted, style = MaterialTheme.typography.bodySmall) }
        }
        if (onClick != null) Icon(painterResource(R.drawable.ic_chevron_right), contentDescription = null, tint = l.faint, modifier = Modifier.size(16.dp))
    }
}

/**
 * Warnings in one neutral card, a row each, as the site's (web/Alerts.tsx): what it is about, how
 * much under it, and the colour only on the icon. Each opens where to look next; one already on the
 * right screen ([onOpen] gives null) is a plain row. With more than [shown], the first ones (the
 * engine sorts the worst first) and the rest behind one line.
 */
@Composable
internal fun AlertList(items: List<Insight>, shown: Int = Int.MAX_VALUE, onOpen: (Insight) -> (() -> Unit)?) {
    val l = LocalLedger.current
    val known = items.mapNotNull { i -> Copy.insight(i)?.let { i to it } }
    if (known.isEmpty()) return
    val rows = @Composable { list: List<Pair<Insight, Copy.Line>> ->
        list.forEachIndexed { n, (i, line) ->
            if (n > 0) Hairline()
            // A setup question, not a warning: colour stays for real deviations.
            val tone = if (line.tone == Copy.Tone.Bad) l.neg else if (i.kind == "closing-estimated") l.muted else l.warn
            FactRow(iconOf(i.kind), tone, line.title, line.detail, onOpen(i), PaddingValues(horizontal = 16.dp, vertical = 12.dp))
        }
    }
    Panel(padding = PaddingValues(0.dp)) {
        // Clipped to the card, so a row pressed near a corner never paints past it.
        Column(Modifier.clip(RoundedCornerShape(Radii.panel)).padding(vertical = 4.dp)) {
            rows(known.take(shown))
            val rest = known.drop(shown)
            if (rest.isNotEmpty()) {
                var more by rememberSaveable { mutableStateOf(false) }
                Hairline()
                TextAction(
                    if (rest.size == 1) "Mais 1 aviso" else "Mais ${rest.size} avisos",
                    { more = !more },
                    open = more,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
                Reveal(more) {
                    Column {
                        Hairline()
                        rows(rest)
                    }
                }
            }
        }
    }
}

@Composable
private fun Hairline() = HorizontalDivider(Modifier.padding(horizontal = 16.dp), 1.dp, LocalLedger.current.border)
