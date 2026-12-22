package dev.johnlaff.neko.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.PrevistoView
import dev.johnlaff.neko.ui.Format.days
import dev.johnlaff.neko.ui.Format.fromCents
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.plainMoney
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.toCents
import kotlinx.coroutines.launch

/**
 * The Diário previsto (specs/005-lancamentos, Fase 3), as on the site (web/Previsto.tsx): the value
 * to fill the days ahead with, in Ajustes, and the review on Hoje every 3 months. The values come
 * from the Worker; nothing here computes one.
 */

/** Ajustes › Planilha e lançamentos: the forecast as it stands, and which of its two sheets is open. */
internal class Previsto(
    val view: PrevistoView,
    val can: Boolean,
    /** "on" to fill (or change the value), "off" to take it out; null with none open. */
    val open: MutableState<String?>,
    val action: Action,
    val set: (Long) -> Unit,
)

@Composable
internal fun rememberPrevisto(p: PrevistoView, writing: Boolean, a: Ajustes): Previsto {
    val open = rememberSaveable { mutableStateOf<String?>(null) }
    // Not of the sheet nor of the page: closed halfway, the write goes on and the bar says how it went.
    return Previsto(p, writing && a.launcher != null, open, a.filling) { value ->
        val go = a.launcher ?: return@Previsto
        a.filling.run(onFail = { if (open.value == null) a.say(Toast(it)) }) {
            val id = go.previsto(value)
            a.say(Toast(if (value > 0) "Diário previsto: ${plainMoney(value)} por dia" else "Diário previsto desligado", id))
            open.value = null
        }
    }
}

@Composable
internal fun PrevistoSwitch(p: Previsto) = SwitchLine(
    "Diário previsto",
    when {
        !p.can && p.view.on -> "Ligado. Para mudar, ligue Lançar pelo Neko"
        !p.can -> "Ligue Lançar pelo Neko para usar"
        p.view.on -> "Preenche os dias que vêm até dezembro de ${p.view.lastYear}"
        else -> "Preenche os dias que vêm com o que você costuma gastar"
    },
    p.view.on,
    { on ->
        p.action.reset()
        p.open.value = if (on) "on" else "off"
    },
    enabled = p.can, busy = p.action.busy, error = p.action.error.takeIf { p.open.value == null },
    lead = { SetTile(TodayIcon, Tint.Amber) },
)

@Composable
internal fun PrevistoValue(p: Previsto) = SetLine("Valor por dia", money(p.view.value)) {
    SetAction("Trocar", "Trocar o valor por dia", busy = p.action.busy) {
        p.action.reset()
        p.open.value = "on"
    }
}

@Composable
internal fun PrevistoSheets(p: Previsto) {
    when (p.open.value) {
        "on" -> Sheet("Diário previsto", { p.open.value = null }) { Fill(p) }
        "off" -> Sheet("Desligar o Diário previsto?", { p.open.value = null }) {
            Text("O previsto sai dos dias que vêm. O que você escreveu no Diário fica como está.", color = LocalLedger.current.muted)
            p.action.error?.let { Failed(it) }
            val l = LocalLedger.current
            Answers {
                Ghost("Cancelar", l.text) { p.open.value = null }
                Ghost(if (p.action.busy) "Apagando…" else "Apagar o previsto", l.neg) { p.set(0L) }
            }
        }
    }
}

/** The value per day: what the bank says a day costs, what will be written and where. */
@Composable
private fun Fill(p: Previsto) {
    val l = LocalLedger.current
    val v = p.view
    val s = v.suggestion
    val start = if (v.on) v.value else s?.perDay ?: 0L
    var typed by rememberSaveable { mutableStateOf(if (start > 0) fromCents(start) else "") }
    // A wrong value is pointed out once you leave the field, not while typing.
    var left by rememberSaveable { mutableStateOf(false) }
    var formula by rememberSaveable { mutableStateOf(false) }
    val amount = toCents(typed)?.takeIf { it > 0 }
    val bad = left && typed.isNotBlank() && amount == null
    val submit = {
        left = true
        amount?.let(p.set)
        Unit
    }
    Text(
        if (s != null) "Pelo banco, você gastou em média ${money(s.perDay)} por dia."
        else "A sugestão aparece quando o Neko tiver 4 semanas dos seus bancos. Até lá, digite o valor.",
        color = l.muted,
    )
    AmountBox("Valor por dia", "por dia", typed, bad, { typed = it }, { left = true }, submit)
    if (bad) Hint("Use um valor como 95,00", bad = true)
    s?.let {
        Column {
            TextAction("Como é calculado", { formula = !formula }, open = formula)
            Reveal(formula) {
                Text(
                    "Desde ${shortDate(it.from)}: ${money(it.cards)} em compras nos seus cartões e ${money(it.pix)} em Pix e " +
                        "débito, sem o que a planilha já planeja, divididos por ${days(it.days)}. Compra parcelada conta " +
                        "inteira no dia em que foi feita.",
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
    val value = amount?.let(::money) ?: "esse valor"
    Column(Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(horizontal = 14.dp, vertical = 4.dp)) {
        Happens(
            MonthIcon, "De hoje até dezembro de ${v.lastYear}",
            if (v.on) "Os dias com a nota Previsto passam a $value" else "Os dias vazios do Diário recebem $value, com a nota Previsto",
        )
        HorizontalDivider(color = l.border)
        Happens(CheckIcon, "O que você já escreveu fica", if (v.on) "Só o previsto muda" else "Só os dias vazios são preenchidos")
    }
    p.action.error?.let { Failed(it) }
    SaveButton(if (v.on) "Trocar o valor" else "Preencher os dias vazios", p.action.busy, enabled = amount != null, saving = "Gravando…", onClick = submit)
}

/** What the write will do, before it is chosen. */
@Composable
private fun Happens(icon: ImageVector, title: String, text: String) = Row(
    Modifier.fillMaxWidth().padding(vertical = 12.dp).semantics(mergeDescendants = true) {},
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(14.dp),
) {
    val l = LocalLedger.current
    Icon(icon, contentDescription = null, tint = l.text, modifier = Modifier.size(18.dp))
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
        Text(text, color = l.muted, style = MaterialTheme.typography.bodySmall)
    }
}

/**
 * Hoje, every 3 months: what a day really cost beside the value, and whether to change it. Using
 * the real cost writes the days ahead, so it needs writing on; keeping writes nothing (as on the site).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PrevistoReview(
    p: PrevistoView?,
    writing: Boolean,
    launcher: Launcher?,
    /** Kept: the panel leaves with the next read, and the bar says why. */
    onKept: () -> Unit = {},
    /** With writing off, the line under the title says where to turn it on. */
    onAjustes: () -> Unit = {},
    onLaunched: (String) -> Unit = {},
) {
    val l = LocalLedger.current
    val r = p?.review
    if (p == null || !p.on || r == null) return
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    fun act(what: String, block: suspend (Launcher) -> Unit) {
        val go = launcher ?: return
        busy = what
        error = null
        scope.launch {
            runCatching { block(go) }.onFailure { error = reasonOf(it) }
            busy = null
        }
    }

    Panel {
        // The fact first, then why it asks and what Usar does before it is tapped (as on the site).
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            FactTile(TodayIcon, l.text, l.surface2)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text("Diário previsto · a cada 3 meses", color = l.muted, style = MaterialTheme.typography.bodySmall)
                Text(
                    "Seu dia tem custado ${money(r.real)}",
                    Modifier.semantics { heading() },
                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                )
                val link = TextLinkStyles(SpanStyle(color = l.text, textDecoration = TextDecoration.Underline))
                Text(
                    buildAnnotatedString {
                        if (r.real == p.value) append("Desde ${shortDate(r.from)}, igual ao previsto.")
                        else {
                            append("Desde ${shortDate(r.from)}. O previsto é ${money(p.value)}. ")
                            if (writing) append("Usar grava o novo valor nos dias que vêm${if (p.lastYear > 0) ", até dezembro de ${p.lastYear}" else ""}.")
                            else {
                                append("Para usar o gasto real, ligue ")
                                withLink(LinkAnnotation.Clickable("ajustes", link) { onAjustes() }) { append("Lançar pelo Neko em Ajustes") }
                                append(".")
                            }
                        }
                    },
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
        // With large text the two take a line each, as on the site.
        val large = largeText()
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val keep: () -> Unit = {
                act("keep") {
                    it.keepPrevisto()
                    onKept()
                }
            }
            if (writing && r.real != p.value) {
                val wide = if (large) Modifier.fillMaxWidth() else Modifier.weight(1f)
                Answer(if (busy == "change") "Trocando…" else "Usar ${money(r.real)}", wide, filled = true, enabled = busy == null) {
                    act("change") { onLaunched(it.previsto(r.real)) }
                }
                SoftButton("Manter", if (large) Modifier.fillMaxWidth() else Modifier, enabled = busy == null, onClick = keep)
            } else SoftButton("Manter", Modifier.weight(1f), enabled = busy == null, onClick = keep)
        }
        error?.let { Failed(it) }
    }
}
