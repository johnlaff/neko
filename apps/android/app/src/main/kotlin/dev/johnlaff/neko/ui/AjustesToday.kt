package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.CanSpend
import dev.johnlaff.neko.ui.Format.money
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

/** Hoje's top as it is with what is chosen now, small and in the colour of its state (web/ajustes/Today.tsx). */
@Composable
private fun Preview(cs: CanSpend?) {
    val l = LocalLedger.current
    val a = cs?.let(::answerOf)
    val tone = l.tone(a?.tone ?: HeroState.Neutral)
    val shape = RoundedCornerShape(22.dp)
    val edge = if (l.bg.luminance() < 0.5f) Color.White.copy(alpha = 0.08f) else Color.Unspecified
    CompositionLocalProvider(LocalLedger provides l.onHero(tone)) {
        val white = LocalLedger.current
        Column(
            Modifier.fillMaxWidth().clip(shape).heroGround(tone).topEdge(shape, edge)
                .padding(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 18.dp).semantics(mergeDescendants = true) {},
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text("Assim fica o topo de Hoje", color = white.muted, style = MaterialTheme.typography.bodySmall)
            if (cs == null || a == null) Text("Nenhum cartão para acompanhar ainda", color = white.text, style = MaterialTheme.typography.bodySmall)
            else {
                TwoEnds(
                    first = { Text(a.title, color = white.text, style = MaterialTheme.typography.bodyMedium) },
                    second = {
                        Text(
                            money(a.amount), color = white.text, softWrap = false,
                            style = MaterialTheme.typography.headlineSmall.copy(fontSize = 22.sp, lineHeight = 28.sp, letterSpacing = (-0.02).em),
                        )
                    },
                )
                val bar = barOf(cs)
                SpentBar(bar.of, bar.first, bar.second, bar.past, Modifier.padding(top = 8.dp))
            }
        }
    }
}

/** One of two ways to follow the month, with what it does and its own value under it. */
@Composable
private fun Way(
    title: String,
    text: String,
    chosen: Boolean,
    /** The Diário previsto goes first: picked, but not what Hoje shows. */
    waiting: Boolean,
    onChoose: () -> Unit,
    extra: (@Composable ColumnScope.() -> Unit)? = null,
) {
    val l = LocalLedger.current
    val lit = chosen && !waiting
    val shape = RoundedCornerShape(20.dp)
    Column(
        Modifier.fillMaxWidth().clip(shape)
            .background(if (lit) l.accent.copy(alpha = 0.07f).compositeOver(l.surface) else l.surface)
            .border(1.5.dp, if (lit) l.accent else if (chosen) l.borderInput else l.border, shape),
    ) {
        Row(
            Modifier.fillMaxWidth().selectable(chosen, role = Role.RadioButton, onClick = onChoose)
                .padding(start = 14.dp, end = 14.dp, top = 14.dp, bottom = if (extra == null) 14.dp else 0.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                Modifier.padding(top = 1.dp).size(22.dp).border(2.dp, if (lit) l.accent else if (chosen) l.text else l.faint, CircleShape),
                contentAlignment = Alignment.Center,
            ) { if (chosen) Box(Modifier.size(11.dp).background(if (lit) l.accent else l.text, CircleShape)) }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                Text(text, color = l.muted, style = MaterialTheme.typography.bodyMedium)
            }
        }
        extra?.let { Column(Modifier.fillMaxWidth().padding(start = 48.dp, end = 14.dp, bottom = 6.dp), content = it) }
    }
}

/** Ajustes › Cálculo de Hoje: what Hoje's large figure follows, with a picture of its top. */
@Composable
internal fun TodayPage(v: AjustesView, a: Ajustes) {
    val l = LocalLedger.current
    val s = v.settings
    var asking by rememberSaveable { mutableStateOf<String?>(null) }
    val mode = rememberChange(a.actions.patch)
    val card = rememberChange(a.actions.patch)
    val on = v.previsto?.on == true
    val ceiling = if (mode.busy) null else s.cycleBudget
    val usual = card.asked?.get("usualCard")?.let { if (it is JsonNull) "" else it.jsonPrimitive.contentOrNull }
        ?: s.usualCard?.takeIf { !card.busy }.orEmpty()

    Preview(v.canSpend)
    if (on) SetNote("O Diário previsto está ligado e passa na frente do que você escolher aqui.", "Ver Planilha") { a.open("planilha") }
    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            if (on) "Com o Diário previsto desligado, Hoje mostra" else "O que o número grande de Hoje mostra",
            color = l.muted,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(horizontal = 4.dp).semantics { heading() },
        )
        Way(
            "Quanto ainda cabe no teto",
            "Conta as suas faturas do mês seguinte e os Pix e débitos do mês que não estavam na planilha, e mostra quanto falta para o teto.",
            chosen = ceiling != null, waiting = on,
            onChoose = { if (!mode.busy) asking = "teto" },
            extra = ceiling?.let {
                {
                    ValueLine("Teto de ${money(it)}", strong = true) { SetAction("Trocar", "Trocar o teto") { asking = "teto" } }
                }
            },
        )
        Way(
            "A fatura do cartão principal",
            "Sem teto. Hoje acompanha só a fatura aberta de um cartão.",
            chosen = ceiling == null, waiting = on,
            onChoose = {
                if (ceiling != null && !mode.busy) {
                    a.lastCeiling.value = s.cycleBudget
                    mode.run(patch("cycleBudget", null))
                }
            },
        ) {
            ValueLine("Cartão principal") {
                SelectMenu(
                    usual, listOf("" to (v.autoCard?.let { "Automático ($it)" } ?: "Automático")) + v.cards.map { it.name to it.name }, "Cartão principal",
                    busy = card.busy, empty = usual,
                ) { card.run(patch("usualCard", it.ifEmpty { null })) }
            }
        }
    }
    if (mode.failed != null || card.failed != null) Hint(NOT_SAVED, bad = true)
    if (!on) {
        SetRows({
            SetLine(
                "Gasto por dia",
                "${money(s.dailyForecast ?: v.dailyAuto)}, ${if (s.dailyForecast == null) "da planilha" else "escolhido por você"}. É o ritmo do cartão principal",
            ) { SetAction("Trocar", "Trocar o gasto por dia") { asking = "diario" } }
        })
        SetNote("Se você ligar o Diário previsto, ele passa na frente do teto.", "Ver Planilha") { a.open("planilha") }
    }
    when (asking) {
        "teto" -> AmountSheet(
            "Teto do mês",
            "Para cartões, Pix e débito do mês. As contas da planilha ficam de fora.",
            "2.500,00", "por mês", s.cycleBudget ?: a.lastCeiling.value, a.actions.patch, { patch("cycleBudget", it) },
        ) { asking = null }
        "diario" -> AmountSheet(
            "Gasto por dia",
            "Quanto um dia seu costuma custar. Sem um valor seu, o Neko usa o da planilha.",
            "177,00", "por dia", s.dailyForecast, a.actions.patch, { patch("dailyForecast", it) },
            clear = "Usar o da planilha".takeIf { s.dailyForecast != null },
        ) { asking = null }
    }
}

/** A choice's own value and what changes it, under its words. */
@Composable
private fun ValueLine(label: String, strong: Boolean = false, end: @Composable () -> Unit) {
    val l = LocalLedger.current
    androidx.compose.foundation.layout.FlowRow(
        Modifier.fillMaxWidth().heightIn(min = 48.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            label, color = if (strong) l.text else l.muted, style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (strong) FontWeight.SemiBold else null,
        )
        end()
    }
}
