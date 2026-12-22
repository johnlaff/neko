package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.CardConfig
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Ajustes › Cartões (web/ajustes/Cards.tsx): when each one closes, and whose it is. */
internal fun Panels.cards(v: AjustesView, a: Ajustes) {
    if (v.cards.isEmpty()) return page {
        Panel { Text("Nenhum cartão na planilha. Eles aparecem aqui quando uma nota de Saída tiver uma fatura.", color = LocalLedger.current.muted) }
    }
    lead { GroupTitle("Seus cartões") }
    v.cards.forEachIndexed { i, c ->
        if (i == (v.cards.size + 1) / 2) column()
        item(key = c.name) { CardSet(c, v, a) }
    }
}

@Composable
private fun CardSet(c: CardConfig, v: AjustesView, a: Ajustes) {
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    val whose = rememberChange(a.actions.patch)
    val saved = c.name in v.settings.othersCards
    val others = if (whose.busy) !saved else saved
    val owner = v.people.firstOrNull { saved && c.name in it.cards }?.name
    Panel(padding = PaddingValues(horizontal = 18.dp, vertical = 4.dp), gap = 0.dp) {
        SetLine(
            c.name,
            if (c.closingEstimated) "Vence dia ${c.dueDay}" else "Vence dia ${c.dueDay} · fecha dia ${c.closingDay}",
            lead = { CardMark(c.name) }, heads = true,
        ) {
            if (c.closingEstimated) AskChip("A confirmar")
            else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(CheckIcon, contentDescription = "Fechamento confirmado", tint = l.pos, modifier = Modifier.size(18.dp))
                TextAction(
                    if (open) "Fechar" else "Trocar", { open = !open }, color = l.text,
                    modifier = Modifier.semantics {
                        contentDescription = if (open) "Fechar sem trocar o dia do ${c.name}" else "Trocar o dia em que o ${c.name} fecha"
                        stateDescription = if (open) "Aberto" else "Fechado"
                    },
                )
            }
        }
        if (c.closingEstimated || open) key(c.closingEstimated) { Closing(c, a) { open = false } }
        SwitchLine(
            "Cartão de outra pessoa",
            if (owner != null) "De $owner. Fica fora do teto e do Diário" else "Fica fora do teto e do Diário",
            others,
            { on -> whose.run(patch("card", buildJsonObject { put("name", c.name); put("others", on) })) },
            busy = whose.busy,
            error = NOT_SAVED.takeIf { whose.failed != null },
        )
    }
}

/** The day a bill closes: Neko guesses it from the due day until the owner says. */
@Composable
private fun Closing(c: CardConfig, a: Ajustes, onDone: () -> Unit) {
    val l = LocalLedger.current
    var typed by rememberSaveable { mutableStateOf(c.closingDay.toString()) }
    var tried by rememberSaveable { mutableStateOf(false) }
    val save = rememberChange(a.actions.patch)
    val day = typed.trim().toIntOrNull()?.takeIf { it in 1..31 }
    val bad = tried && day == null
    fun send(closing: Int?) = save.run(
        patch("card", buildJsonObject { put("name", c.name); put("dueDay", c.dueDay); put("closingDay", closing) }), onDone,
    )
    val submit = {
        tried = true
        day?.let(::send)
        Unit
    }
    Column(
        Modifier.fillMaxWidth().padding(bottom = 4.dp).background(l.surface2, RoundedCornerShape(Radii.inner)).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Em que dia a fatura do ${c.name} fecha?", style = MaterialTheme.typography.bodyLarge)
        FlowRow(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            BoxField(
                "Dia", typed, { typed = it.filter(Char::isDigit) }, Modifier.weight(1f).widthIn(min = 96.dp), max = 2,
                bad = "Use um dia de 1 a 31".takeIf { bad }, raised = true,
                keyboard = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                onLeave = { tried = true }, onDone = submit,
            )
            SaveButton(if (c.closingEstimated) "Confirmar" else "Salvar", save.busy, modifier = Modifier.heightIn(min = 56.dp), onClick = submit)
        }
        val flat = Modifier
        if (bad) Hint("Use um dia de 1 a 31", bad = true, modifier = flat)
        if (save.failed != null) Hint(NOT_SAVED, bad = true, modifier = flat)
        Hint(
            if (c.closingEstimated) "Até você confirmar, este cartão não aparece no Lançar à mão."
            else "Está na fatura, como data de fechamento ou melhor dia de compra.",
            modifier = flat,
        )
        if (!c.closingEstimated) TextAction("Não sei, usar um dia estimado", { send(null) }, color = l.text)
    }
}

/** Ajustes › Planilha e lançamentos (web/ajustes/SheetPage.tsx): what Neko may write to the sheet. */
@Composable
internal fun SheetPage(v: AjustesView, a: Ajustes) {
    val save = rememberChange(a.actions.patch)
    val on = if (save.busy) !v.writes else v.writes
    val previsto = v.previsto?.let { rememberPrevisto(it, on, a) }
    SetRows(
        {
            SwitchLine(
                "Lançar pelo Neko",
                if (on) "Grava só quando você escolhe Lançar" else "Desligado, o Neko só mostra e não grava",
                on, { save.run(patch("writing", it)) }, busy = save.busy,
                error = NOT_SAVED.takeIf { save.failed != null },
                lead = { SetTile(TableIcon, Tint.Amber) },
            )
        },
        previsto?.let { p -> { PrevistoSwitch(p) } },
        previsto?.takeIf { it.view.on && on }?.let { p -> { PrevistoValue(p) } },
    )
    previsto?.let { PrevistoSheets(it) }
    Footnote("O Neko nunca muda a data, o saldo nem outra aba da planilha.")
}
