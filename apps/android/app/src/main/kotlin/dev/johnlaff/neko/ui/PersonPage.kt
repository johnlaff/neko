package dev.johnlaff.neko.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.BankLine
import dev.johnlaff.neko.data.Owed
import dev.johnlaff.neko.data.OwedCard
import dev.johnlaff.neko.data.OwedItem
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate

internal fun itemName(i: OwedItem) = bankLineName(BankLine(i.description, i.amount, i.date, i.installment, i.installments, i.key))

private fun isPlan(i: OwedItem) = i.installment != null && (i.installments ?: 1) > 1

/** `parcela 3 de 6`, or the day of the purchase. */
internal fun itemWhen(i: OwedItem): String? =
    if (isPlan(i)) "parcela ${i.installment} de ${i.installments}" else i.date?.let(::shortDate)

/** `Parcela 3 de 6 · metade`, `2 out · inteira`: which charge it is, and how much of it. */
private fun itemMeta(i: OwedItem) = capitalize(
    listOfNotNull(
        itemWhen(i),
        when {
            i.part >= i.amount -> "inteira"
            i.part == Math.round(i.amount / 2.0) -> "metade"
            else -> "parte de ${money(i.amount)}"
        },
    ).joinToString(" · "),
)

/**
 * What the owner sends the person, word for word with the site: each line of the month with its
 * value, and the total. Plain amounts even while the screen hides them: he chose to send it.
 */
internal fun messageOf(o: Owed, month: String): String = (
    listOf("Oi, ${o.person}! Sua parte nas faturas de ${monthWord(month)}:") +
        o.bills.map { "• ${it.card}: ${Format.plainMoney(it.amount)} (vence ${slashDate(it.due)})" } +
        o.items.map { i ->
            val what = when {
                isPlan(i) -> " (parcela ${i.installment} de ${i.installments})"
                i.part < i.amount -> " (sua parte de ${Format.plainMoney(i.amount)})"
                else -> ""
            }
            "• ${itemName(i)}$what: ${Format.plainMoney(i.part)}"
        } +
        "Total: ${Format.plainMoney(o.total)}"
    ).joinToString("\n")

/** What the send came to when Android had nothing to share with. */
private enum class Sent { Copied, ByHand }

/** The words on the white button of the person's card, dark ink (the site's). */
private val SEND_INK = Color(0xFF0D2B28)

/**
 * One person's month on the owner's bills (the site's Person, web/faturas/Person.tsx), as Splitwise
 * shows a friend's balance: what they owe on top, in their own colour, and the message to send them.
 * Neko sends nothing by itself: WhatsApp (when their phone is in Ajustes) or Android's share sheet
 * does, on the owner's tap.
 */
@Composable
internal fun PersonHead(o: Owed, month: String) {
    val page = LocalLedger.current
    val context = LocalContext.current
    var sent by remember { mutableStateOf<Sent?>(null) }
    val who = LocalPeople.current.of(o.person)
    val color = PersonColor.of(who?.color)
    // White on their colour, as inside a top: the figure's currency and cents too.
    CompositionLocalProvider(LocalLedger provides page.copy(text = Color.White, muted = Color.White, faint = Color.White)) {
        Column(
            Modifier.fillMaxWidth().background(color.ground, RoundedCornerShape(Radii.sheet)).padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val words = MaterialTheme.typography.bodyMedium.copy(color = Color.White)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PersonAvatar(o.person, onOwn = true)
                Text("Nas faturas de ${monthWord(month)}", style = words, modifier = Modifier.semantics { heading() })
            }
            BigMoney(o.total, secondary = true)
            if (o.later > 0) Text(
                // A word joiner after the slash: Android would break the line inside `fev/27`.
                "Depois de ${monthWord(month)} ainda vêm ${money(o.later)} em parcelas" +
                    (o.until?.let { ", até ${monthYear(it).replace("/", "/\u2060")}" } ?: "") + ".",
                style = words,
            )
            Button(
                onClick = {
                    val text = messageOf(o, month)
                    // Their own conversation, with the message written and nothing sent.
                    val chat = who?.phone?.let { Intent(Intent.ACTION_VIEW, "https://wa.me/$it?text=${Uri.encode(text)}".toUri()) }
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_TEXT, text)
                    }
                    sent = null
                    runCatching { context.startActivity(chat!!) }.recoverCatching {
                        context.startActivity(Intent.createChooser(send, "Mandar a conta para ${o.person}"))
                    }.onFailure {
                        sent = runCatching {
                            val board = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            board.setPrimaryClip(ClipData.newPlainText("Conta de ${o.person}", text))
                        }.fold({ Sent.Copied }, { Sent.ByHand })
                    }
                },
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                shape = CircleShape,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = SEND_INK),
            ) {
                Icon(painterResource(R.drawable.ic_share), contentDescription = null, tint = SEND_INK, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                    "Mandar a conta para ${o.person}",
                    style = MaterialTheme.typography.bodyLarge.copy(color = SEND_INK, fontWeight = FontWeight.SemiBold),
                    textAlign = TextAlign.Center,
                )
            }
            sent?.let { how ->
                Text(
                    if (how == Sent.Copied) "Mensagem copiada. Cole no WhatsApp ou onde preferir."
                    else "Não deu para abrir o compartilhar. Copie a mensagem abaixo.",
                    style = words,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
                // Only when the share failed: the text to copy by hand, amounts and all.
                if (how == Sent.ByHand) androidx.compose.foundation.text.selection.SelectionContainer {
                    Text(
                        messageOf(o, month),
                        style = words,
                        modifier = Modifier.fillMaxWidth().background(Color.Black.copy(alpha = 0.3f), RoundedCornerShape(Radii.inner)).padding(horizontal = 14.dp, vertical = 12.dp),
                    )
                }
            }
        }
    }
}

/** Their own cards' bills on top, then their purchases on the owner's cards; a tap asks whose it is. */
@Composable
internal fun PersonLines(o: Owed, onCard: (String) -> Unit, onPick: (OwedItem) -> Unit) {
    if (o.bills.isEmpty() && o.items.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionHead(
            if (o.items.isNotEmpty()) "Nos seus cartões" else "${if (o.bills.size > 1) "Nos cartões" else "No cartão"} de ${o.person}",
            if (o.items.isNotEmpty()) countOf(o.items.size, "compra", "compras") else null,
        )
        RowsPanel(
            o.bills + o.items,
            id = { n, i -> if (i is OwedItem) "${i.key}|${i.card}|${i.description}|${i.date}|$n" else "card|$n" },
        ) { i ->
            if (i is OwedItem) BuyRow(
                name = itemName(i),
                value = money(i.part),
                meta = itemMeta(i),
                onClick = { onPick(i) },
                label = "de quem é",
            ) { CardMark(i.card) }
            else if (i is OwedCard) BuyRow(
                name = i.card,
                value = money(i.amount),
                meta = "Fatura inteira · vence ${shortDate(i.due)}",
                onClick = { onCard(i.card) },
                label = "abrir a fatura",
            ) { CardMark(i.card) }
        }
    }
}

/** When their part goes into the sheet: on the due day, or when their Pix lands. */
@Composable
internal fun PersonEnters(o: Owed, actions: FaturasActions) {
    // The tap shows at once; the screen read again with the choice takes over.
    var pending by remember(o.onArrival) { mutableStateOf<Boolean?>(null) }
    // The choice that did not save, to send again.
    var failed by remember { mutableStateOf<Boolean?>(null) }
    val pick = { k: Boolean ->
        pending = k
        failed = null
        actions.person(o.person, k) { ok ->
            if (!ok) {
                pending = null
                failed = k
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Segments(
            "A parte de ${o.person} entra na planilha",
            listOf(Segment(false, "No vencimento"), Segment(true, "Quando o Pix cair")),
            pending ?: o.onArrival,
            // Being saved: another pick waits for it.
            { k -> if (pending == null) pick(k) },
            headed = true,
        )
        failed?.let { k -> FailedRetry("Não salvou.") { pick(k) } }
    }
}
