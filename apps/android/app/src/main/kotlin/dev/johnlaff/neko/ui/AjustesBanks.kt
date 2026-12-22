package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.BankAccount
import dev.johnlaff.neko.data.BankCard
import dev.johnlaff.neko.data.BankItem
import dev.johnlaff.neko.data.BankLink
import dev.johnlaff.neko.data.BanksView

/** Ajustes › Bancos e contas (specs/003-open-finance); null until read. */
data class BanksList(
    val view: BanksView? = null,
    /** The last reading of the list did not come. */
    val failed: Boolean = false,
    val onRetry: () -> Unit = {},
    val onSaveItems: (List<BankLink>, (Throwable?) -> Unit) -> Unit = { _, _ -> },
    val onSaveCards: (List<BankCard>, (Throwable?) -> Unit) -> Unit = { _, _ -> },
    val onAccountUse: (String, String, (Throwable?) -> Unit) -> Unit = { _, _, _ -> },
)

private const val MAX_BANKS = 5
private val UUID = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

/**
 * The banks linked in Meu Pluggy (web/ajustes/Banks.tsx): when each was read, which card of the
 * sheet each bank card is, and whether each account keeps savings.
 */
internal fun Panels.banks(sheetCards: List<String>, a: Ajustes) {
    val list = a.banks
    val view = list.view ?: return page {
        Panel { NotRead(if (list.failed) null else "Procurando os bancos…", "Os bancos não abriram.", list.onRetry) }
    }
    view.items.filterIndexed { i, _ -> i % 2 == 0 }.forEach { b -> item(key = b.itemId) { Bank(b, view, sheetCards, list) } }
    if (view.items.size % 2 == 0 && view.items.isNotEmpty()) item(key = "ligar") { More(view, list) }
    column()
    view.items.filterIndexed { i, _ -> i % 2 == 1 }.forEach { b -> item(key = b.itemId) { Bank(b, view, sheetCards, list) } }
    if (view.items.size % 2 == 1 || view.items.isEmpty()) item(key = "ligar") { More(view, list) }
}

/** A list on its way ([waiting]), or that did not open, with the way to read it again. */
@Composable
internal fun NotRead(waiting: String?, failed: String, onRetry: () -> Unit) {
    val l = LocalLedger.current
    if (waiting != null) return Text(waiting, color = l.muted)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
        Text(failed, color = l.muted, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        TextAction("Tentar de novo", onRetry, color = l.text)
    }
}

@Composable
private fun Bank(b: BankItem, view: BanksView, sheetCards: List<String>, list: BanksList) {
    val l = LocalLedger.current
    // One tie of a card at a time: each one sends them all, and two at once would lose one.
    val ties = rememberChange<List<BankCard>> { cards, after -> list.onSaveCards(cards, after) }
    val unlink = rememberChange<List<BankLink>> { items, after -> list.onSaveItems(items, after) }
    var tying by rememberSaveable { mutableStateOf<String?>(null) }
    Panel(padding = PaddingValues(horizontal = 18.dp, vertical = 4.dp), gap = 0.dp) {
        SetLine(
            b.label,
            when {
                b.error != null -> null
                b.syncedAt != null -> "Lido ${readAtText(b.syncedAt)} · pelo Meu Pluggy"
                else -> "Ainda sem leitura · pelo Meu Pluggy"
            },
            error = "Não leu da última vez".takeIf { b.error != null },
            lead = { CardMark(b.label, 44.dp) }, heads = true,
        ) {
            if (b.error != null) Icon(AlertIcon, contentDescription = null, tint = l.neg, modifier = Modifier.size(20.dp))
            else if (b.syncedAt != null) Icon(CheckIcon, contentDescription = null, tint = l.pos, modifier = Modifier.size(20.dp))
        }
        if (b.accounts.isNotEmpty()) {
            Text("Cada conta entra na planilha como", color = l.muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp, bottom = 4.dp))
            b.accounts.forEachIndexed { i, x ->
                if (i > 0) HorizontalDivider(color = l.border)
                if (!x.card) AccountUse(x, list)
                // One line for the card account, and one per physical card when it has more.
                else (listOf<String?>(null) + if (x.cardNumbers.size > 1) x.cardNumbers else emptyList()).forEachIndexed { k, n ->
                    if (k > 0) HorizontalDivider(color = l.border)
                    val id = "${x.id}|$n"
                    CardTie(
                        x, n, view, sheetCards,
                        asked = ties.asked?.takeIf { tying == id }, busy = ties.busy, failed = ties.failed?.takeIf { tying == id },
                    ) { cards ->
                        tying = id
                        ties.run(cards)
                    }
                }
            }
        }
        HorizontalDivider(color = l.border)
        Column(Modifier.padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            DangerAction(
                "Desconectar o ${b.label}", "Desconectar o ${b.label}?",
                "Para ligar de novo, é preciso o código da conexão no Meu Pluggy.",
                "Desconectar", UnlinkIcon, busy = unlink.busy,
            ) { unlink.run(view.items.filterNot { it.itemId == b.itemId }.map { BankLink(it.itemId, it.label) }) }
            Hint("Apaga do Neko o que veio deste banco. A planilha não muda.")
            unlink.failed?.let { Hint(reasonOf(it), bad = true) }
        }
    }
}

/** The answer to "guarda ou dia a dia", changeable here after Para lançar asked it. */
@Composable
private fun AccountUse(x: BankAccount, list: BanksList) {
    val save = rememberChange<String> { use, after -> list.onAccountUse(x.id, use, after) }
    val use = save.asked ?: x.use
    SetLine(
        x.name, if (use == "guardado") "O que vai para ela fica guardado" else "Pix e débito",
        error = save.failed?.let(::reasonOf), lead = { PlainTile(BankIcon) },
    ) {
        SelectMenu(use, listOf("corrente" to "Diário", "guardado" to "Economia"), x.name, busy = save.busy, empty = "Escolher") { it?.let { u -> save.run(u) } }
    }
}

/** Which card of the sheet a bank card is, or one physical card on it. */
@Composable
private fun CardTie(
    x: BankAccount,
    number: String?,
    view: BanksView,
    sheetCards: List<String>,
    asked: List<BankCard>?,
    busy: Boolean,
    failed: Throwable?,
    onTie: (List<BankCard>) -> Unit,
) {
    fun tied(cards: List<BankCard>, n: String?) = cards.firstOrNull { it.accountId == x.id && it.cardNumber == n }?.card.orEmpty()
    val account = tied(view.cards, null)
    val name = if (number != null) "Final $number" else x.name
    // A physical card left untied counts as its card account does.
    val none = if (number != null && account.isNotEmpty()) "Como $account" else "Não entra"
    SetLine(
        name, if (number != null) "Titular ou adicional" else "Cartão de crédito",
        error = failed?.let(::reasonOf), lead = { PlainTile(CardIcon) },
    ) {
        SelectMenu(tied(asked ?: view.cards, number), listOf("" to none) + sheetCards.map { it to cardText(it) }, name, busy = busy) { card ->
            onTie(
                view.cards.filterNot { it.accountId == x.id && it.cardNumber == number } +
                    if (card.isEmpty()) emptyList() else listOf(BankCard(x.id, number, card)),
            )
        }
    }
}

@Composable
private fun More(view: BanksView, list: BanksList) {
    var linking by rememberSaveable { mutableStateOf(false) }
    val title = if (view.items.isEmpty()) "Ligar um banco" else "Ligar outro banco"
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (view.items.size < MAX_BANKS) RowsPanel(listOf(Unit), id = { i, _ -> i }, lead = 50.dp) {
            NavRow(title, "Pelo Meu Pluggy, só leitura", { linking = true }) { SetTile(PlusIcon, Tint.Neutral) }
        }
        Footnote("O Neko só lê os bancos. Nada sai da sua conta por aqui.")
    }
    if (linking) Sheet(title, { linking = false }) { LinkForm(view, list) { linking = false } }
}

@Composable
private fun LinkForm(view: BanksView, list: BanksList, onDone: () -> Unit) {
    var label by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var tried by rememberSaveable { mutableStateOf(false) }
    val save = rememberChange<List<BankLink>> { items, after -> list.onSaveItems(items, after) }
    val known = UUID.matches(code.trim())
    val wrong = code.isNotBlank() && !known
    // One line saying what is missing, once Ligar was pressed or a wrong code was typed.
    val why = when {
        save.failed != null -> reasonOf(save.failed!!)
        wrong -> "Esse código não parece o da conexão. Copie do Meu Pluggy, na lista das suas conexões."
        tried && label.isBlank() -> "Falta o nome do banco"
        tried && !known -> "Falta o código da conexão, que fica no Meu Pluggy"
        else -> null
    }
    val submit = {
        tried = true
        if (known && label.isNotBlank()) save.run(view.items.map { BankLink(it.itemId, it.label) } + BankLink(code.trim(), label.trim()), onDone)
    }
    Text("Conecte o banco no Meu Pluggy e copie de lá o código da conexão. O Neko só lê.", color = LocalLedger.current.muted)
    BoxField(
        "Banco", label, { label = it }, placeholder = "Ex.: Nubank",
        bad = why?.takeIf { tried && label.isBlank() && !wrong },
        keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next),
    )
    BoxField(
        "Código da conexão", code, { code = it }, placeholder = "Do Meu Pluggy", max = 80, bad = why?.takeIf { wrong || (tried && !known && label.isNotBlank()) },
        keyboard = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Done), onDone = submit,
    )
    why?.let { Hint(it, bad = true) }
    SaveButton("Ligar", save.busy, saving = "Ligando…", onClick = submit)
}
