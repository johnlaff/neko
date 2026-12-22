@file:OptIn(ExperimentalLayoutApi::class)

package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.CutSubscriptions
import dev.johnlaff.neko.data.Subscription
import dev.johnlaff.neko.data.SubscriptionMark
import dev.johnlaff.neko.data.Subscriptions
import dev.johnlaff.neko.ui.Format.bankText
import dev.johnlaff.neko.ui.Format.merchantName
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate

/** The site's Assinaturas (web/faturas/Subscriptions.tsx), word for word; the review is in Review.kt. */

internal fun subName(description: String) = bankText(merchantName(description))
internal fun subDay(r: Subscription) = r.last.substring(8, 10).toInt()

/** What asks for a look first: charged after the mark, went up, or new. */
private fun flagged(r: Subscription) = r.again != null || r.before != null || r.isNew

/** Under its name: the card, the day it charges, and what there is to know about it. */
internal fun subMeta(r: Subscription) = listOfNotNull(
    r.card,
    "dia ${subDay(r)}",
    "nova".takeIf { r.isNew },
    "a cancelar".takeIf { r.cancel },
    r.split?.let { "dividida com ${it.person}" },
).joinToString(" · ")

/** How much more it charges since it went up: the colour on the icon only. */
@Composable
internal fun Rise(r: Subscription) {
    val rise = r.rise ?: return
    val l = LocalLedger.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(painterResource(R.drawable.ic_trend_up), contentDescription = null, tint = l.warn, modifier = Modifier.size(14.dp))
        Text("Subiu ${money(rise)}", color = l.muted, style = MaterialTheme.typography.labelMedium)
    }
}

/** It charged after it was marked to cancel, on the sheet and in the review (the site's `.sub-again`). */
@Composable
internal fun AgainLine(text: String, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Icon(painterResource(R.drawable.ic_repeat), contentDescription = null, tint = l.warn, modifier = Modifier.padding(top = 2.dp).size(16.dp))
        Text(text, style = MaterialTheme.typography.bodyMedium)
    }
}

/** A row that opens a subscription's sheet, and the same row on the review's end, where it opens nothing. */
@Composable
internal fun SubRow(r: Subscription, onOpen: (() -> Unit)?) {
    BuyRow(
        name = subName(r.description),
        value = money(r.amount),
        meta = if (onOpen != null) subMeta(r) else r.card,
        onClick = onOpen,
        label = "abrir",
        valueMeta = if (onOpen != null && r.rise != null) ({ Rise(r) }) else null,
    ) { Tile(r.description, subName(r.description), R.drawable.ic_repeat) }
}

/** What they take a month, with one that charged after it was marked to cancel said right under it. */
@Composable
internal fun SubscriptionsHead(subs: Subscriptions, onOpen: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        PageFigure("Por mês, nos seus cartões", subs.total)
        subs.items.forEach { r ->
            r.again?.let {
                NavNotice(
                    "${subName(r.description)} cobrou ${money(r.amount)}",
                    "Em ${shortDate(it)}. Você tinha marcado para cancelar.",
                    icon = R.drawable.ic_repeat,
                    chevron = false,
                ) { onOpen(r.key) }
            }
        }
    }
}

/** `Cancelada em setembro: App de Treino, R$ 19,90 por mês.`: what no longer charges. */
private fun cutText(cut: CutSubscriptions): String? {
    val first = cut.items.firstOrNull() ?: return null
    val one = cut.items.size == 1
    val on = first.on?.takeIf { one }?.let { " em ${monthWord(it.take(7))}" }.orEmpty()
    return "${if (one) "Cancelada$on" else "Canceladas"}: ${listed(cut.items.map { subName(it.description) })}, ${money(cut.total)} por mês."
}

@Composable
private fun Closing(text: String) {
    Text(
        text,
        color = LocalLedger.current.muted,
        style = MaterialTheme.typography.bodySmall,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
    )
}

/**
 * Charges of the same value that came back each month on the owner's cards: what asks for a look
 * first (charged after the mark, went up, new) and then the biggest. A tap opens one; deciding
 * lives there and in the review.
 */
@Composable
internal fun SubscriptionsList(
    subs: Subscriptions,
    /** The one "Não é assinatura" just took out, to put back with Desfazer. */
    gone: Subscription?,
    actions: FaturasActions,
    onOpen: (String) -> Unit,
    onUndone: () -> Unit,
    onReview: () -> Unit,
) {
    val l = LocalLedger.current
    var hiddenOpen by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var unhideFailed by remember { mutableStateOf(false) }
    val unhide = { key: String, after: () -> Unit ->
        busy = true
        unhideFailed = false
        actions.subscription(key, null, false) { ok ->
            busy = false
            if (ok) after() else unhideFailed = true
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (subs.items.isEmpty()) Text(
            "Nenhuma assinatura na lista.",
            color = l.muted,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.padding(horizontal = 4.dp),
        ) else RowsPanel(
            subs.items.filter(::flagged) + subs.items.filterNot(::flagged),
            id = { _, r -> r.key },
            modifier = Modifier.semantics { contentDescription = "Assinaturas" },
        ) { r -> SubRow(r) { onOpen(r.key) } }
        // Desfazer and its failure are announced.
        if (gone != null || unhideFailed) Column(Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
            gone?.let { g ->
                FlowRow(itemVerticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("${subName(g.description)} saiu da lista.", color = l.muted, style = MaterialTheme.typography.bodySmall)
                    TextAction("Desfazer", { unhide(g.key, onUndone) }, color = l.text, enabled = !busy)
                }
            }
            if (unhideFailed) Failed("Não voltou para a lista. Tente de novo.")
        }
        if (subs.items.isNotEmpty()) Small(
            if (subs.undecided == 0) "Revisar de novo" else "Revisar ${countOf(subs.undecided, "assinatura", "assinaturas")}",
            filled = true,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            answer = true,
            onClick = onReview,
        )
        if (subs.toCancel > 0) {
            val marked = subs.items.count { it.cancel }
            Closing("${if (marked == 1) "A marcada" else "As $marked marcadas"} para cancelar: ${money(subs.toCancel)} a menos por mês.")
        }
        cutText(subs.cut)?.let { Closing(it) }
        if (subs.hidden.isNotEmpty()) Column(Modifier.padding(horizontal = 4.dp)) {
            TextAction("Não são assinaturas (${subs.hidden.size})", { hiddenOpen = !hiddenOpen }, open = hiddenOpen)
            Reveal(hiddenOpen) {
                Rows(subs.hidden, id = { _, r -> r.key }) { r ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(subName(r.description), style = MaterialTheme.typography.bodyMedium)
                            Text("${r.card} · ${money(r.amount)}", color = l.muted, style = MaterialTheme.typography.labelMedium)
                        }
                        Small("Voltar para a lista", filled = false, enabled = !busy) { unhide(r.key) {} }
                    }
                }
            }
        }
    }
}

/** Its last charges, the latest in ink and the ones before it quieter. */
@Composable
private fun Charges(r: Subscription) {
    val l = LocalLedger.current
    val most = maxOf(1L, r.charged.maxOf { it.amount })
    Column(
        Modifier.clearAndSetSemantics {
            contentDescription = "Últimas cobranças: " + r.charged.joinToString(", ") { "${shortDate(it.date)}, ${money(it.amount)}" }
        },
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        r.charged.forEachIndexed { i, c ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(shortDate(c.date), color = l.muted, style = MaterialTheme.typography.labelMedium, modifier = Modifier.widthIn(min = 52.dp))
                Box(Modifier.weight(1f)) {
                    Box(
                        Modifier.fillMaxWidth(c.amount.toFloat() / most).height(8.dp)
                            .background(if (i == r.charged.lastIndex) l.text else l.borderInput, RoundedCornerShape(4.dp)),
                    )
                }
                Text(money(c.amount), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/** Everything about one subscription, and the decisions about it: keep, cancel, split, hide. */
@Composable
internal fun SubscriptionDetail(
    r: Subscription,
    people: List<String>,
    actions: FaturasActions,
    onHide: () -> Unit,
) {
    val l = LocalLedger.current
    // The tap shows at once; the screen read again with the mark takes over.
    var pending by remember(r.cancel, r.kept) { mutableStateOf<SubscriptionMark?>(null) }
    // What did not save, to send again.
    var retry by remember { mutableStateOf<(() -> Unit)?>(null) }
    var hiding by remember { mutableStateOf(false) }
    var owner by remember { mutableStateOf(false) }
    val choice = pending ?: if (r.cancel) SubscriptionMark.Cancel else if (r.kept) SubscriptionMark.Keep else null
    fun mark(k: SubscriptionMark) {
        pending = k
        retry = null
        actions.subscription(r.key, k, null) { ok ->
            if (!ok) {
                pending = null
                retry = { mark(k) }
            }
        }
    }
    fun hide() {
        hiding = true
        retry = null
        actions.subscription(r.key, null, true) { ok ->
            hiding = false
            if (ok) onHide() else retry = { hide() }
        }
    }
    Text(
        "${money(r.amount * 12)} em um ano." + (r.before?.let { " Antes custava ${money(it)} por mês." } ?: ""),
        color = l.muted,
        style = MaterialTheme.typography.bodyLarge,
    )
    r.again?.let { AgainLine("Cobrou em ${shortDate(it)}, depois de marcada para cancelar.") }
    if (r.charged.isNotEmpty()) Charges(r)
    val least = 144.dp * LocalDensity.current.fontScale
    FlowRow(
        Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = "O que fazer com ${subName(r.description)}" },
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        listOf(SubscriptionMark.Cancel to "Vou cancelar", SubscriptionMark.Keep to "Manter").forEach { (k, label) ->
            val on = choice == k
            // Each takes half the line, and a line of its own when large text needs it.
            Choice(
                label, on, fill = true,
                modifier = Modifier.weight(1f).widthIn(min = least).heightIn(min = 48.dp),
                icon = if (on) ({ Icon(painterResource(R.drawable.ic_check), contentDescription = null, tint = l.bg, modifier = Modifier.size(16.dp)) }) else null,
            ) { if (!on && pending == null) mark(k) }
        }
    }
    if (choice == SubscriptionMark.Cancel) Text(
        "Cancele no app ou no site dela. Quando a cobrança parar, ela sai da lista.",
        color = l.muted,
        style = MaterialTheme.typography.bodySmall,
    )
    r.splitKey?.let { splitKey ->
        HorizontalDivider(color = l.border)
        if (owner) OwnerForm(
            amount = r.amount,
            current = r.split?.let { OwnerNow(it.person, it.share) },
            installment = null,
            installments = null,
            monthly = true,
            people = people,
            onSave = { p, s, after -> actions.owner(splitKey, p, s, after) },
            onDone = { owner = false },
        ) else {
            val split = r.split
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button) { owner = true }.heightIn(min = 48.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(if (split != null) "Dividida com ${split.person}" else "Dividir com alguém", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                    Text(
                        when {
                            split == null -> "Metade todo mês, ou outro valor"
                            split.share < r.amount -> "${split.person} paga ${money(split.share)} todo mês"
                            else -> "${split.person} paga tudo todo mês"
                        },
                        color = l.muted,
                        style = MaterialTheme.typography.labelMedium,
                    )
                }
                Icon(painterResource(R.drawable.ic_chevron_right), contentDescription = null, tint = l.faint, modifier = Modifier.size(16.dp))
            }
            HorizontalDivider(color = l.border)
        }
    }
    retry?.let { FailedRetry("Não salvou.", it) }
    TextAction("Não é assinatura", { hide() }, enabled = !hiding && pending == null)
}
