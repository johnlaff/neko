package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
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
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.ui.Format.money
import kotlinx.serialization.Serializable

/** Whose a purchase is now, and their part of each charge when split (null: all of it). */
@Serializable
internal data class OwnerNow(val person: String, val share: Long?)

private enum class Whose { Mine, Split, Theirs }

/** How far the choice reaches, after the amount: `, nesta e nas próximas 3 parcelas`. */
private fun reach(installment: Int?, installments: Int?, monthly: Boolean): String {
    if (monthly) return ", todo mês"
    if (installment == null || installments == null || installments <= 1) return ""
    // A plan whose first parcel is on a later bill.
    if (installment == 0) return ", nas $installments parcelas"
    val next = installments - installment
    return when {
        next <= 0 -> ", nesta última parcela"
        next == 1 -> ", nesta e na próxima parcela"
        else -> ", nesta e nas próximas $next parcelas"
    }
}

/**
 * Whose a purchase is (the site's OwnerForm, web/faturas/Owner.tsx): the owner's, split with
 * someone, or all theirs. The person is the one named last until changed, and a split starts at
 * half, as Splitwise and Monarch open. A parcel takes its whole plan along and a subscription every
 * month of the same value, so later bills follow. Only the owner's part counts in the ceiling; the
 * other part waits in Para lançar as an Entrada.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun OwnerForm(
    /** One charge, in cents. */
    amount: Long,
    current: OwnerNow?,
    /** Which parcel this is, of how many: 0 before the first one. */
    installment: Int?,
    installments: Int?,
    /** A subscription: the mark holds for every month it charges this value. */
    monthly: Boolean,
    people: List<String>,
    onSave: (person: String?, share: Long?, after: (Boolean) -> Unit) -> Unit,
    onDone: () -> Unit,
) {
    val l = LocalLedger.current
    val half = Math.round(amount / 2.0)
    val known = current?.share?.takeIf { it < amount }
    // A subscription is opened here to be split ("Dividir com alguém"), so it starts there.
    var whose by rememberSaveable {
        mutableStateOf(if (current != null) (if (known == null) Whose.Theirs else Whose.Split) else if (monthly) Whose.Split else Whose.Mine)
    }
    var person by rememberSaveable { mutableStateOf(current?.person ?: people.firstOrNull()) }
    var picking by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var halved by rememberSaveable { mutableStateOf(known == null || known == half) }
    var typed by rememberSaveable { mutableStateOf(known?.let(Format::fromCents) ?: "") }
    var saving by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }

    // Nobody named yet, or a new name asked for: the field in the person's place.
    val naming = person == null
    val who = person ?: name.trim().ifEmpty { null }
    val typedCents = Format.toCents(typed)
    val part = when (whose) {
        Whose.Mine -> 0
        Whose.Theirs -> amount
        Whose.Split -> if (halved) half else typedCents
    }
    val tooBig = whose == Whose.Split && !halved && typedCents != null && typedCents >= amount
    val valid = whose == Whose.Mine ||
        (who != null && part != null && part > 0 && (whose == Whose.Theirs || part < amount))
    val far = reach(installment, installments, monthly)
    val says = when {
        whose == Whose.Theirs -> "Fica fora do seu teto$far."
        part == null || tooBig || (whose == Whose.Split && part <= 0) -> null
        else -> "${money(amount - part)} no seu teto$far."
    }
    val save = { p: String?, s: Long? ->
        saving = true
        failed = false
        onSave(p, s) { ok ->
            saving = false
            if (ok) onDone() else failed = true
        }
    }
    val submit = submit@{
        if (!valid || saving) return@submit
        if (whose == Whose.Mine) {
            if (current == null) onDone() else save(null, null)
            return@submit
        }
        val share = if (whose == Whose.Split) part else null
        if (current != null && who == current.person && share == known) onDone() else save(who, share)
    }
    val field = OutlinedTextFieldDefaults.colors(focusedBorderColor = l.text, unfocusedBorderColor = l.borderInput)

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Segments(
            "De quem é?",
            listOf(Segment(Whose.Mine, "Minha"), Segment(Whose.Split, "Dividida"), Segment(Whose.Theirs, "Outra pessoa")),
            whose, { whose = it }, headed = true, onSheet = true,
        )
        if (whose != Whose.Mine) {
            val chosen = person
            if (chosen == null) {
                val focus = remember { FocusRequester() }
                LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    OutlinedTextField(
                        value = name,
                        onValueChange = { name = it.take(40) },
                        singleLine = true,
                        placeholder = { Text("Nome da pessoa", color = l.faint) },
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Done),
                        colors = field,
                        modifier = Modifier.weight(1f).focusRequester(focus).semantics { contentDescription = "Nome da pessoa" },
                    )
                    if (people.isNotEmpty()) TextAction("Voltar", { person = current?.person ?: people.first() }, color = l.text)
                }
            } else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PersonAvatar(chosen)
                Text(chosen, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                TextAction("Trocar", { picking = !picking }, modifier = Modifier.semantics { stateDescription = if (picking) "Aberto" else "Fechado" })
            }
        }
        if (whose != Whose.Mine && !naming && picking) FlowRow(
            Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = "Com quem" },
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            (listOfNotNull(current?.person) + people).distinct().forEach { p -> Choice(p, person == p, outlined = true) { person = p } }
            // A new name takes the field's place: not one of the answers, so it is never the picked one.
            Choice("Novo nome", false, outlined = true) {
                picking = false
                person = null
            }
        }
        if (whose == Whose.Split) {
            FlowRow(
                Modifier.fillMaxWidth().selectableGroup().semantics { contentDescription = "Quanto ${who ?: "a outra pessoa"} paga" },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Choice("Metade", halved, outlined = true) { halved = true }
                Choice("Outro valor", !halved, outlined = true) { halved = false }
            }
            if (!halved) {
                val cover = amountCover()
                OutlinedTextField(
                    visualTransformation = cover.shown,
                    value = typed,
                    onValueChange = { t -> typed = t.filter { it.isDigit() || it == ',' || it == '.' }.take(12) },
                    singleLine = true,
                    label = { Text("${who ?: "A pessoa"} paga") },
                    prefix = { Text("R$ ", color = l.muted) },
                    placeholder = { Text("0,00", color = l.faint) },
                    isError = tooBig,
                    // Said as it happens: Salvar only goes quiet.
                    supportingText = if (tooBig) ({
                        Text("A parte precisa ser menor que ${money(amount)}.", Modifier.semantics { liveRegion = LiveRegionMode.Assertive })
                    }) else null,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { submit() }),
                    colors = field,
                    modifier = Modifier.fillMaxWidth().then(cover.watch),
                )
            }
            if (part != null && part > 0 && part < amount) SplitBar(Part("Você", amount - part), listOf(Part(who ?: "A pessoa", part)))
        }
        says?.let { Text(it, color = l.faint, style = MaterialTheme.typography.bodySmall) }
        Small(
            if (saving) "Salvando…" else "Salvar", filled = true, enabled = valid && !saving, spinning = saving,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp), answer = true, onClick = submit,
        )
        if (failed) Failed("Não salvou. Tente Salvar de novo.")
    }
}
