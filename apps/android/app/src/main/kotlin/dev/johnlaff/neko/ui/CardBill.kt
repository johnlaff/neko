package dev.johnlaff.neko.ui

import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.InvoiceRow
import dev.johnlaff.neko.data.StatementAnswer
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * One card's bill on a page of its own (the site's CardBill): the card with what the sheet has, what
 * the bank has so far and how much of it is the owner's.
 */
@Composable
internal fun CardHead(c: InvoiceRow, today: String, onHoje: () -> Unit) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        BankCard(c, "Na planilha", Modifier.fillMaxWidth(), pill = closeText(c, today), page = true)
        if (c.bank != null || c.limit != null) Panel {
            c.bank?.let { b ->
                TwoEnds(
                    first = { Text(if (b.closed) "No banco, fechada" else "No banco até agora", color = l.muted, style = MaterialTheme.typography.bodyLarge) },
                    second = { Text(money(b.amount), style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold)) },
                )
            }
            c.split?.let { s ->
                SplitBar(Part("Sua", s.mine), s.theirs.map { Part(it.person, it.amount) })
                Text("Só a sua parte conta no teto.", color = l.faint, style = MaterialTheme.typography.bodySmall)
            }
            c.limit?.let { x ->
                TwoEnds(
                    first = { Text("Limite livre", color = l.muted, style = MaterialTheme.typography.bodySmall) },
                    second = { Text(money(x.available), style = MaterialTheme.typography.bodySmall) },
                )
            }
        }
        // Para lançar has the change: nothing is written without a tap.
        c.bank?.takeIf { it.disagrees }?.let { b ->
            NavNotice("O banco tem ${money(kotlin.math.abs(b.gap))} a ${if (b.gap > 0) "mais" else "menos"} que a planilha", "Corrigir em Para lançar", onClick = onHoje)
        }
    }
}

/** A purchase's line: which parcel or which day, and whose it is when someone else has a part of the bill. */
private fun lineMeta(x: BankLine, today: String, shared: Boolean): String {
    val theirs = x.person != null && x.mine == null
    val whose = if (x.person == null) "sua" else if (theirs) "de ${x.person}" else "dividida com ${x.person}"
    return capitalize(
        listOfNotNull(
            if (isParcel(x)) "${x.installment} de ${x.installments}" else x.date?.let { buyDay(it, today) },
            whose.takeIf { shared || x.person != null },
            "da fatura em PDF".takeIf { x.fromStatement },
        ).joinToString(" · "),
    )
}

/**
 * The bank's purchases on a card's bill, newest first and the parcels after, filtered by kind or by
 * person. A tap asks whose it is.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CardLines(
    c: InvoiceRow,
    today: String,
    /** When the banks were read; null before the first read. */
    readAt: String?,
    onParcels: () -> Unit,
    upload: (@Composable () -> Unit)?,
    onPick: (BankLine) -> Unit,
) {
    val l = LocalLedger.current
    val lines = c.bank?.lines.orEmpty()
    var filter by rememberSaveable { mutableStateOf("all") }
    val persons = lines.mapNotNull { it.person }.distinct()
    val filters = listOfNotNull(
        "all" to "Tudo",
        ("buys" to "Compras").takeIf { lines.any { !isParcel(it) } },
        ("parcels" to "Parcelas").takeIf { lines.any(::isParcel) },
    ) + persons.map { "p:$it" to it }
    // The person of the filter may have just lost their last purchase.
    val on = if (filters.any { it.first == filter }) filter else "all"
    val pass = { x: BankLine ->
        when (on) {
            "all" -> true
            "buys" -> !isParcel(x)
            "parcels" -> isParcel(x)
            else -> x.person == on.removePrefix("p:")
        }
    }
    val (parcels, buys) = lines.partition(::isParcel)
    val shown = (buys.sortedByDescending { it.date.orEmpty() } + parcels).filter(pass)
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        SectionHead("Compras no banco", readAt?.takeIf { c.linked }?.let { "Lido ${readAtText(it)}" })
        if (lines.isEmpty()) Text(
            if (c.linked) "O banco não mandou compras desta fatura."
            else "Este cartão não está ligado a um banco, então as compras não aparecem aqui.",
            color = l.muted,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.padding(horizontal = 4.dp),
        ) else {
            FlowRow(
                Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = "Mostrar" },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                filters.forEach { (k, label) ->
                    Choice(
                        label, on == k, outlined = true,
                        icon = if (k.startsWith("p:")) ({ PersonAvatar(label, 20) }) else null,
                    ) { filter = k }
                }
            }
            val b = c.bank
            val sum = b != null && on == "parcels" && b.parcels > 0
            RowsPanel(
                (if (sum) listOf<BankLine?>(null) else emptyList()) + shown,
                // The bank sends the same text twice for two equal purchases: the index tells them apart.
                id = { i, x -> if (x == null) "sum" else "${x.description}-${x.date}-$i" },
            ) { x ->
                if (x == null) NavRow(
                    "${money(b?.parcels ?: 0)} em parcelas",
                    "${b?.parcelsUntil?.let { "A última em ${monthYear(it)}. " }.orEmpty()}Ver todas as parcelas",
                    onParcels,
                ) { RoundIcon(R.drawable.tab_mes) }
                else BuyRow(
                    name = bankLineName(x),
                    value = money(x.amount),
                    meta = lineMeta(x, today, shared = c.split != null),
                    onClick = if (x.key != null) ({ onPick(x) }) else null,
                    label = "de quem é",
                    valueMeta = x.mine?.let { { ValueNote("Sua parte ${money(it)}") } },
                    quiet = x.person != null && x.mine == null,
                ) { Tile(x.description, bankLineName(x)) }
            }
        }
        if (c.linked) upload?.invoke()
    }
}

/** What a read of the bill PDF came to, in a sentence (the site's `statementText`). */
internal fun statementText(a: StatementAnswer): String {
    val bill = "Fatura que vence em ${shortDate(a.due ?: "")} lida"
    return when {
        a.read && a.added.isEmpty() ->
            "$bill: ${countOf(a.lines, "linha", "linhas")} em ${countOf(a.cards, "cartão", "cartões")}, e o banco já tinha mandado todas."
        a.read -> "$bill. Entraram nela ${countOf(a.added.size, "linha", "linhas")} que o banco não tinha mandado:"
        // A no-break space keeps "final" with its digits.
        a.reason == "mismatch" -> "As somas do PDF não fecharam" +
            (a.problems.firstNotNullOfOrNull { it.card }?.let { " no cartão final\u00a0$it" } ?: "") +
            ", então nada foi guardado. Envie de novo para outra leitura."
        a.reason == "account" -> "Esses cartões não aparecem nos bancos ligados. Confira os cartões em Ajustes › Bancos."
        a.reason == "paused" -> "O limite de IA do mês acabou. Volta em ${shortDate(a.pausedUntil ?: "")}."
        else -> "Esse PDF não pôde ser lido. Se ele pede senha, salve uma cópia sem senha e envie de novo."
    }
}

/** A card's page › "Ler a fatura do banco": the read on its way or its answer, kept while the app lives. */
class StatementRead(answer: StatementAnswer? = null) {
    var reading by mutableStateOf(false)
    var answer by mutableStateOf(answer)
    /** Why the last read did not come back, as `reasonOf` says it. */
    var failed by mutableStateOf<String?>(null)
}

/** Asks for a bill's PDF and hands it over in base64; one that does not open says so where the read shows. */
@Composable
internal fun rememberBillPicker(s: StatementRead, onPicked: () -> Unit = {}, onRead: (String) -> Unit): () -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        onPicked()
        scope.launch {
            val bytes = runCatching {
                withContext(Dispatchers.IO) { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }
            }.getOrNull()
            if (bytes == null) {
                s.answer = null
                s.failed = "Esse arquivo não abriu. Tente de novo."
            } else onRead(Base64.encodeToString(bytes, Base64.NO_WRAP))
        }
    }
    return { pick.launch(arrayOf("application/pdf")) }
}

/**
 * The bank's own bill, as a PDF: its lines fill in what Open Finance left out (a credit, the
 * second of two equal purchases). Optional: the bill e-mailed to the Neko address is read alone.
 */
@Composable
internal fun StatementUpload(s: StatementRead, month: String, onRead: (String) -> Unit, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    Column(Modifier.padding(horizontal = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        TextAction(
            "Ler a fatura do banco (PDF)",
            rememberBillPicker(s, onRead = onRead),
            color = if (s.reading) l.muted else l.text,
            enabled = !s.reading,
        )
        StatementStatus(s, month, onPick)
    }
}

/** How the read of a bill's PDF is going, or what came of it; [month] is the one on screen, if any. */
@Composable
internal fun StatementStatus(s: StatementRead, month: String?, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    Column(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        if (s.reading) Text("Lendo a fatura. Leva uns 2 minutos…", color = l.muted, style = MaterialTheme.typography.bodySmall)
        s.answer?.let { a ->
            Text(statementText(a), color = if (a.read) l.muted else l.warn, style = MaterialTheme.typography.bodySmall)
            a.added.forEachIndexed { i, x ->
                if (i > 0) HorizontalDivider(color = l.border)
                TwoEnds(
                    Modifier.padding(vertical = 8.dp),
                    first = {
                        Column {
                            Text(bankLineName(BankLine(x.description, x.amount)), style = MaterialTheme.typography.bodyMedium)
                            Text(x.card, color = l.faint, style = MaterialTheme.typography.labelMedium)
                        }
                    },
                    second = { Text(money(x.amount), style = MaterialTheme.typography.bodyMedium) },
                )
            }
            // The lines landed on the bill's own month, which may not be the one on screen.
            val due = a.due?.take(7)
            if (a.read && a.added.isNotEmpty() && due != null && due != month) {
                TextAction("Ver ${monthWord(due)}", { onPick(due) }, color = l.text)
            }
        }
        s.failed?.let { Text(it, color = l.warn, style = MaterialTheme.typography.bodySmall) }
    }
}
