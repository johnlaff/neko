package dev.johnlaff.neko.ui

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.platform.LocalDensity
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.size
import dev.johnlaff.neko.R
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.Icon
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import kotlinx.coroutines.launch
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.johnlaff.neko.data.CanSpend
import dev.johnlaff.neko.data.HealthIssue
import dev.johnlaff.neko.data.Insight
import dev.johnlaff.neko.data.MiaNote
import dev.johnlaff.neko.data.Saving
import dev.johnlaff.neko.data.SavingStep
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.UpcomingDay
import dev.johnlaff.neko.ui.Format.days
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.relativeDay
import dev.johnlaff.neko.ui.Format.shortDate
import dev.johnlaff.neko.ui.Format.signed

@Composable
fun HojeScreen(
    state: TodayState,
    onRefresh: () -> Unit,
    onAjustes: () -> Unit,
    /** Opens Simular, its own screen; null hides the button. */
    onSimular: (() -> Unit)? = null,
    /** The widget's "N para lançar" was tapped: bring Para lançar into view, then `onQueueShown`. */
    bringQueue: Boolean = false,
    onQueueShown: () -> Unit = {},
    /** Opens another screen: "hoje", "faturas" or "mes". */
    onScreen: (String) -> Unit = {},
    /** Opens Mês on a month ("2025-10"), or on the current one for null, as the site's alerts do. */
    onMonth: (String?) -> Unit = { onScreen("mes") },
    review: Review? = null,
    launcher: Launcher? = null,
    /** Opens Lançar à mão, as the "Lançar" shortcut and the prints do. */
    launchOpen: Boolean = false,
    /** Counts a tap for Ajustes › Uso do Neko: "lancar", "simular", "calculo". */
    onUse: (String) -> Unit = {},
    /** Para lançar says "Tudo lançado" and today does not count yet: count it (AppModel.checkDay). */
    onDayChecked: () -> Unit = {},
    /** Mia's line tapped: asks her about it, or opens Faturas without her (MainActivity). */
    onNote: (MiaNote) -> Unit = {},
    /** Mia's line set aside with its cross: its id, kept seen on every device (AppModel.seeNote). */
    onNoteGone: (String) -> Unit = {},
) {
    var launching by rememberSaveable { mutableStateOf(launchOpen) }
    // What Conferência's last tap hid: kept here, so the panel stays to bring them back.
    var hidPoints by rememberSaveable { mutableStateOf<List<String>?>(null) }
    var undo by remember { mutableStateOf<String?>(null) }
    var undoText by remember { mutableStateOf("Lançado na planilha") }
    // Z presses Desfazer from anywhere on Hoje, as on the site; a field that takes the key keeps it.
    var undoAsk by remember { mutableIntStateOf(0) }
    Box(Modifier.fillMaxSize().onKeyEvent { e ->
        val z = e.type == KeyEventType.KeyDown && e.key == Key.Z && !e.isAltPressed && !e.isShiftPressed && !e.isMetaPressed
        if (z && undo != null && undo != NOTICE) { undoAsk++; true } else false
    }) {
    // A stale widget count can open Hoje with nothing waiting: the ask ends there, not on a later read.
    val nothingWaiting = !state.loading && state.view?.let { it.queue == null } == true
    LaunchedEffect(bringQueue, nothingWaiting) { if (bringQueue && nothingWaiting) onQueueShown() }
    // A quiet day is a day in order: "Tudo lançado" on screen counts it, asked once per reading
    // (as on the site); the reading after shows it counted.
    val view = state.view
    val dayDue = view != null && view.allLaunched && view.habit?.let { it.editedToday || it.checkedToday } != true
    LaunchedEffect(dayDue, view?.readAt) { if (dayDue) onDayChecked() }
    ScreenFrame("Hoje", state, { it.readAt }, onRefresh, miaTopic = "hoje") { v ->
        // What the daily watch found, or Mia's routine: one line, above the figure (as on the site).
        v.nota?.let { n -> item { MiaLine(n, { onNote(n) }, { onNoteGone(n.id) }) } }
        item { Hero(v, onUse) }
        // Writing on, Lançar opens the form here; off, it opens today's row in the sheet.
        val writes = v.writing && launcher != null
        if (v.todayUrl != null || onSimular != null || writes) {
            item {
                // Both buttons take the taller one's height when large text wraps a label.
                Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (writes) LancarButton(Modifier.weight(1f), launching) {
                        launching = !launching
                        if (launching) onUse("lancar")
                    } else v.todayUrl?.let { url -> LancarButton(url, Modifier.weight(1f)) { onUse("lancar") } }
                    if (onSimular != null) SimulateButton(Modifier.weight(1f)) {
                        onUse("simular")
                        onSimular()
                    }
                }
            }
        }
        if (writes && launching && launcher != null) item {
            Panel {
                EntryForm(launcher, v.today, { launching = false }, { undoText = "Lançado na planilha"; undo = it }, cards = v.entryCards)
            }
        }
        // What asks for a tap comes right after Lançar, as on the site: the sheet's points (none when
        // all is well), then what the bank found. What to know follows.
        if (v.issues.isNotEmpty() || hidPoints != null) item { Conference(v, review, hidPoints) { hidPoints = it } }
        if (v.queue != null) item { ParaLancar(v, launcher, bringQueue, onQueueShown, onToast = { undoText = it }) { undo = it } }
        // On payday, what to save comes next: pay yourself first. The Worker sends it on its day only.
        v.saving?.let { s -> item { SaveCard(s, v.savingStep) { onMonth(s.date.take(7)) } } }
        // A wide window's second column, as on the site: what to know. Hoje keeps three fixed panels
        // (the dial, Para lançar, the next 7 days); the rest shows only on the day it matters.
        column()
        v.habit?.takeIf { it.milestone != null || it.record != null || it.atRisk || it.mended }?.let { h -> item { Streak(h) } }
        if (v.previsto?.review != null && v.previsto.on) item { PrevistoReview(v.previsto, v.writing, launcher, { undoText = KEPT_TEXT; undo = NOTICE }, onAjustes) { undoText = "Diário previsto: ${money(v.previsto?.review?.real ?: 0L)} por dia"; undo = it } }
        // Over the plan, the red figure already says the bill is high: no second card (as on the site).
        val over = v.canSpend?.pace == "over"
        val insights = v.insights.filter { !(over && it.kind == "bill-above-average") }
        if (insights.isNotEmpty()) item { Insights(insights, onAjustes, { onScreen("faturas") }, onMonth) }
        item { Upcoming(v) }
    }
    UndoBar(
        undo, launcher, { undo = null },
        Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = 84.dp),
        done = undoText,
        ask = undoAsk,
    )
    }
}

@Composable
private fun Hero(v: TodayView, onUse: (String) -> Unit) {
    val l = LocalLedger.current
    val cs = v.canSpend
    if (cs == null) {
        Panel {
            QuietMark(64.dp)
            Text("Nenhum cartão na planilha", style = MaterialTheme.typography.headlineSmall)
            Text(Learn.CARDS_COME_FROM, color = l.muted)
        }
        return
    }
    val over = cs.pace == "over"
    // With the Diário previsto on, the dial is the month's: cards and Pix against the Diário.
    val month = cs.mode == "month"
    // With the month's ceiling, the dial is next month's bills on all his cards and this month's Pix.
    val cards = cs.mode == "cards"
    val inMonth = month || cards
    // Behind the Diário, the line under the figure says by how much: the chip would repeat it.
    val behind = month && !over && cs.daysBehind > 0
    var formula by remember { mutableStateOf(false) }
    Panel {
        // Over the plan, the figure already says so in red: the chip would repeat it.
        val monthTitle = Format.monthName(v.today.substring(5, 7).toInt())
        PanelHead(if (month) "Diário de $monthTitle" else if (cards) "Teto de $monthTitle" else cs.card) {
            when {
                over || behind -> Unit
                cards && cs.used == 100 -> Chip("No teto", ChipTone.Warn)
                cards && cs.used == 75 -> Chip("75% do teto", ChipTone.Warn)
                cards && cs.used == 50 -> Chip("Metade do teto", ChipTone.Plain)
                cards -> Chip("Dentro do teto", ChipTone.Ok)
                cs.pace == "on-pace" -> Chip("No ritmo", ChipTone.Ok)
                else -> Chip("Acima do ritmo", ChipTone.Warn)
            }
        }
        // With large text the figure no longer fits inside the arc: it goes under it instead.
        val stacked = LocalDensity.current.fontScale >= 1.25f
        val gauge = @Composable {
            Gauge(
                value = cs.accumulated,
                total = cs.budget,
                mark = cs.paceExpected,
                over = over || cs.paceGap < 0 || cs.used >= 75,
                bad = over,
                modifier = Modifier.fillMaxWidth(if (stacked) 0.6f else 0.86f).aspectRatio(2f),
            )
        }
        Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.BottomCenter) {
            if (!stacked) gauge()
            // Read as one sentence: "Ainda cabem, R$ 1.480,00, de R$ 3.500,00 de teto". What still fits,
            // never split by the days left: the diário is an average, and a day above it does not lower
            // the next ones.
            Column(Modifier.semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally) {
                if (stacked) gauge()
                Text(
                    if (!over) "Ainda cabem" else if (cards) "Passou do teto" else if (month) "Passou do previsto" else "Passou do plano",
                    color = l.muted,
                    style = MaterialTheme.typography.labelMedium,
                )
                BigMoney(if (over) cs.overBy else cs.left, if (over) l.neg else l.text)
                Text(
                    when {
                        over -> if (cards) "em cartões e Pix" else if (inMonth) "neste mês" else "neste ciclo"
                        cards -> "de ${money(cs.budget)} de teto"
                        month -> "de ${money(cs.budget)} no mês"
                        else -> "de ${money(cs.budget)} no ciclo"
                    },
                    color = l.muted,
                    style = MaterialTheme.typography.labelMedium,
                )
            }
        }
        // How far ahead of the Diário the month went, in days without spending.
        if (behind)
            Text(
                "${money(-cs.paceGap)} acima do previsto até ontem. Uns ${days(cs.daysBehind)} sem gastar e você volta ao previsto.",
                Modifier.fillMaxWidth(),
                color = l.warn,
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
            )
        // The two parts of the month's spending, so the figure is never a mystery.
        if (cards)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)) {
                Chip("Cartões ${money(cs.bills)}", ChipTone.Plain)
                Chip("Pix ${money(cs.pix)}", ChipTone.Plain)
            }
        // Under the figure, centered with it, as on the site.
        if (cs.daysLeft > 1 && !cards)
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                Chip("${if (inMonth) "Até" else "Fecha"} ${shortDate(cs.closing)} · ${days(cs.daysLeft)}", ChipTone.Plain)
            }
        // The toggle and what it opens sit together: closed, the panel spends no gap on it.
        Column {
            TextAction("Como é calculado", {
                formula = !formula
                if (formula) onUse("calculo")
            }, open = formula)
            Reveal(formula) { Formula(cs, v) }
        }
        Hint("hoje", if (month) Learn.HOJE_MES else if (cards) Learn.HOJE_CARTOES else Learn.HOJE)
    }
}

@Composable
private fun Formula(cs: CanSpend, v: TodayView) {
    val l = LocalLedger.current
    if (cs.mode == "cards") {
        val bills = Format.monthName(cs.due.substring(5, 7).toInt())
        val month = Format.monthName(v.today.substring(5, 7).toInt())
        Text(
            "${money(cs.budget)} de teto no mês menos ${money(cs.bills)} que o banco já mostra nas faturas de $bills dos seus cartões " +
                "(compras, parcelas e assinaturas) e ${money(cs.pix)} de Pix e débito de $month que a planilha não planejou. " +
                "O cartão e as compras de outra pessoa, as contas da planilha e o que vai para a reserva ficam de fora.",
            color = l.muted,
        )
        return
    }
    if (cs.mode == "month") {
        Text(
            "${money(cs.budget)} de Diário previsto no mês (${money(v.dailyForecast)} por dia) menos ${money(cs.accumulated)} " +
                "gastos até ontem nos seus cartões e no Pix, como o banco mostra.",
            color = l.muted,
        )
        Text(
            "O ponto no arco é o previsto até ontem: o mês está ${money(kotlin.math.abs(cs.paceGap))} " +
                "${if (cs.paceGap >= 0) "abaixo" else "acima"} dele.",
            color = l.muted,
        )
        return
    }
    val budget = if (cs.budgetSource == "diario")
        "de diário no ciclo (${money(v.dailyForecast)} por dia, ${Copy.dailySource(v.dailySource)})"
    else "de teto para o ciclo"
    Text(
        "${money(cs.budget)} $budget menos ${money(cs.accumulated)} na fatura.",
        color = l.muted,
    )
    Text(
        "O ponto no arco é o ritmo de hoje: a fatura está ${money(kotlin.math.abs(cs.paceGap))} " +
            "${if (cs.paceGap >= 0) "abaixo" else "acima"} dele.",
        color = l.muted,
    )
}

@Composable
private fun LancarButton(url: String, modifier: Modifier = Modifier, onOpen: () -> Unit) {
    val context = LocalContext.current
    LancarButton(modifier) {
        onOpen()
        context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
    }
}

@Composable
private fun LancarButton(modifier: Modifier = Modifier, open: Boolean? = null, onClick: () -> Unit) {
    val l = LocalLedger.current
    Button(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().fillMaxHeight().heightIn(min = 48.dp)
            .then(if (open != null) Modifier.semantics { stateDescription = if (open) "Aberto" else "Fechado" } else Modifier),
        // The one filled button on the screen, as on the site: logging is the method's daily act.
        colors = ButtonDefaults.buttonColors(containerColor = l.text, contentColor = l.bg),
        shape = RoundedCornerShape(10.dp),
        contentPadding = ButtonDefaults.ButtonWithIconContentPadding,
    ) {
        androidx.compose.material3.Icon(
            androidx.compose.ui.res.painterResource(dev.johnlaff.neko.R.drawable.ic_add),
            contentDescription = null,
            modifier = Modifier.size(ButtonDefaults.IconSize),
        )
        androidx.compose.foundation.layout.Spacer(Modifier.width(ButtonDefaults.IconSpacing))
        Text("Lançar", color = l.bg, style = MaterialTheme.typography.labelLarge, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center)
    }
}

@Composable
private fun SimulateButton(modifier: Modifier, onClick: () -> Unit) {
    val l = LocalLedger.current
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.fillMaxWidth().fillMaxHeight().heightIn(min = 48.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = androidx.compose.foundation.BorderStroke(1.dp, l.border),
        shape = RoundedCornerShape(10.dp),
    ) { Text("Simular", style = MaterialTheme.typography.labelLarge, maxLines = 2, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center) }
}

@Composable
internal fun Alert(
    title: String,
    detail: String,
    color: androidx.compose.ui.graphics.Color,
    onClick: (() -> Unit)? = null,
) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth()
            .appear()
            .semantics(mergeDescendants = true) {}
            // Calm rows: only the dot carries the status color.
            .background(l.surface, shape)
            .border(1.dp, l.border, shape)
            .clip(shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(8.dp).background(color, CircleShape))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(detail, color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
        if (onClick != null)
            Icon(painterResource(R.drawable.ic_chevron_right), null, tint = l.faint, modifier = Modifier.size(16.dp))
    }
}

/**
 * Mia's line on top of Hoje (the site's MiaLine): her mark, a small title in her amber and one
 * sentence. The row asks her (or opens Faturas without her); the cross beside it sets the line aside.
 * A row like the Avisos, never a second hero.
 */
@Composable
internal fun MiaLine(nota: MiaNote, onOpen: () -> Unit, onGone: () -> Unit) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth()
            .appear()
            .background(l.surface, shape)
            .border(1.dp, l.border, shape)
            .clip(shape),
        verticalAlignment = Alignment.Top,
    ) {
        Row(
            Modifier.weight(1f)
                .heightIn(min = 48.dp)
                .clickable(
                    onClickLabel = if (nota.abre == "faturas") "abrir Faturas" else "perguntar à Mia",
                    role = Role.Button,
                    onClick = onOpen,
                )
                .semantics(mergeDescendants = true) {}
                .padding(start = 14.dp, top = 12.dp, bottom = 12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            MiaMark(28.dp, Modifier.padding(top = 3.dp))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(nota.titulo, color = l.mia, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold)
                Text(Format.maskMoney(nota.texto), style = MaterialTheme.typography.bodyLarge)
            }
        }
        Box(
            Modifier.padding(top = 4.dp, end = 4.dp)
                .size(48.dp)
                .clip(CircleShape)
                .clickable(onClickLabel = "dispensar", role = Role.Button, onClick = onGone),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.ic_close), "Dispensar", tint = l.faint, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
private fun Insights(
    insights: List<Insight>,
    onAjustes: () -> Unit,
    onFaturas: () -> Unit,
    onMonth: (String?) -> Unit,
) {
    val l = LocalLedger.current
    // One warning in view, the rest behind one quiet line, most important first (as on the site).
    val known = insights.mapNotNull { i -> Copy.insight(i)?.let { i to it } }
    var more by rememberSaveable { mutableStateOf(false) }
    val rest = known.size - ShownAlerts
    val row = @Composable { (i, line): Pair<Insight, Copy.Line> ->
        // Each warning opens where to look next, as on the site; a guessed closing day is fixed in Ajustes.
        val open: () -> Unit = when (i.kind) {
            "closing-estimated" -> onAjustes
            "bill-above-average" -> onFaturas
            "goes-negative" -> { { onMonth(i.start?.take(7)) } }
            else -> { { onMonth(null) } }
        }
        // A setup question, not a warning: color stays for real deviations, as on the site.
        val tone = when {
            line.tone == Copy.Tone.Bad -> l.neg
            i.kind == "closing-estimated" -> l.muted
            else -> l.warn
        }
        Alert(line.title, line.detail, tone, open)
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        known.take(ShownAlerts).forEach { row(it) }
        // The toggle, then what it opens under it, as on the site.
        if (rest > 0) {
            TextAction(
                if (rest == 1) "Mais 1 aviso" else "Mais $rest avisos",
                { more = !more },
                open = more,
            )
            Reveal(more) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) { known.drop(ShownAlerts).forEach { row(it) } }
            }
        }
    }
}

private const val ShownAlerts = 1

/** A month's wins in words, on a closed Mês. */
@Composable
internal fun WinsBox(all: List<dev.johnlaff.neko.data.Win>, title: String) {
    val wins = all.mapNotNull(Copy::win)
    val share = all.mapNotNull(Copy::winShare)
    if (wins.isEmpty()) return
    val l = LocalLedger.current
    Column(
        Modifier.fillMaxWidth()
            .background(l.pos.copy(alpha = 0.10f), RoundedCornerShape(12.dp))
            .padding(horizontal = 14.dp, vertical = 6.dp),
    ) {
        Column(Modifier.fillMaxWidth().padding(top = 8.dp).semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            wins.forEach { Text(it, color = l.text, style = MaterialTheme.typography.titleSmall) }
        }
        // The picture carries the wins only, never an amount (share/WinCard.kt).
        Box(Modifier.align(Alignment.End).padding(bottom = 6.dp)) {
            ShareButton("$title fechou", share, "Compartilhar as conquistas de ${title.lowercase()}")
        }
    }
}

/** Opens the share sheet with an achievement's picture (share/WinCard.kt), one at a time. */
@Composable
private fun ShareButton(title: String, lines: List<String>, label: String) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    OutlinedButton(
        onClick = {
            busy = true
            scope.launch {
                try {
                    dev.johnlaff.neko.share.WinCard.share(context, title, lines)
                } finally {
                    busy = false
                }
            }
        },
        enabled = !busy,
        modifier = Modifier.heightIn(min = 40.dp).semantics { contentDescription = label },
        colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = androidx.compose.foundation.BorderStroke(1.dp, l.muted),
        contentPadding = PaddingValues(horizontal = 14.dp),
    ) { Text("Compartilhar", style = MaterialTheme.typography.labelLarge, maxLines = 1) }
}

@Composable
private fun SaveCard(s: Saving, step: SavingStep?, onMonth: () -> Unit) {
    val l = LocalLedger.current
    // A panel of its own on the payday, as on the site: nothing is wrong on a day to save.
    Panel {
        PanelHead("Dia de guardar")
        Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("Na conta, dá para guardar ${money(s.amount)} hoje", style = MaterialTheme.typography.titleMedium)
            step?.let { Text(Learn.saveStepText(it), color = l.text, style = MaterialTheme.typography.bodyMedium) }
            Text("Depois de guardar, menor saldo até ${shortDate(s.until)}: ${money(s.leftAtLowest)}", color = l.muted, style = MaterialTheme.typography.bodyMedium)
        }
        TextAction("Ver no mês ›", onMonth, color = l.text)
    }
}

@Composable
private fun Upcoming(v: TodayView) {
    val l = LocalLedger.current
    Panel {
        PanelHead("Próximos 7 dias") {
            if (v.upcomingCount > 0) Text("${v.upcomingCount} itens", color = l.faint, style = MaterialTheme.typography.labelMedium)
        }
        if (v.upcoming.isEmpty()) Text("Nada lançado nos próximos 7 dias.", color = l.muted)
        v.upcoming.forEach { Day(it, v.today) }
    }
}

@Composable
private fun Day(d: UpcomingDay, today: String) {
    val l = LocalLedger.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        // A band names the day, as on the site; its total only when it adds up more than one line.
        Row(
            Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(10.dp)).padding(horizontal = 10.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // The day name wraps first; the total keeps its figure on one line.
            Text(
                relativeDay(d.date, today),
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                modifier = Modifier.weight(1f),
            )
            if (d.items.size > 1) {
                Text(
                    signed(kotlin.math.abs(d.net), if (d.net > 0) '+' else '−'),
                    color = if (d.net > 0) l.pos else l.muted,
                    style = MaterialTheme.typography.labelLarge,
                    softWrap = false,
                )
            }
        }
        d.items.forEach { u ->
            val income = u.kind == "income"
            ListRow(
                name = u.description.ifBlank { "Sem descrição" },
                value = signed(u.amount, if (income) '+' else '−'),
                modifier = Modifier.semantics(mergeDescendants = true) {},
                avatar = "",
                avatarIcon = when (u.kind) {
                    "income" -> R.drawable.ic_income
                    "card" -> R.drawable.ic_card
                    else -> R.drawable.ic_receipt
                },
                // What the line is about, when its words say so (as on the site); a card keeps its mark.
                avatarVector = if (u.kind == "card") null else categoryIcon(u.description),
                card = u.description.takeIf { u.kind == "card" },
                valueColor = if (income) l.pos else l.text,
                accent = income,
            )
        }
    }
}

/** Sets Conferência points aside (hide) or brings them back; true once the settings saved. */
typealias Review = suspend (keys: List<String>, hide: Boolean) -> Boolean

/** A point's stable name, kept in settings once checked (shared/today.ts `issueKey`). */
private fun issueKey(i: HealthIssue) = "${i.kind}|${i.date}|${i.ref.tab}!${i.ref.a1}"

/**
 * Sheet points the method says should hold but do not. Ones already checked can be set aside, so
 * an old difference nobody will fix does not keep the panel yellow; a new one shows up again.
 */
@Composable
private fun Conference(v: TodayView, review: Review?, justHid: List<String>?, setJustHid: (List<String>?) -> Unit) {
    val l = LocalLedger.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    // Which save is on its way (hide or undo), so the button says so; and whether the last one failed.
    var busy by remember { mutableStateOf<Boolean?>(null) }
    var failed by remember { mutableStateOf(false) }
    // Points brought back (Ajustes › Como funciona) come in a newer Hoje: the last hide is then over.
    var seen by remember { mutableStateOf(v.issues) }
    LaunchedEffect(v.issues) {
        if (v.issues != seen) {
            seen = v.issues
            if (v.issues.any { issueKey(it.issue) in justHid.orEmpty() }) setJustHid(null)
        }
    }
    // The Worker leaves checked points out; until Hoje is read again, the ones just hidden stay out here.
    val open = v.issues.filter { issueKey(it.issue) !in justHid.orEmpty() }
    Panel {
        PanelHead("Conferência") {
            val n = open.size
            Chip(
                when (n) {
                    0 -> "Tudo certo"
                    1 -> "1 ponto"
                    else -> "$n pontos"
                },
                if (n == 0) ChipTone.Ok else ChipTone.Warn,
            )
        }
        // All clear is the title and its chip alone: a sentence saying so again only adds height.
        open.forEach { t ->
            val line = Copy.issue(t.issue)
            Column(
                Modifier.fillMaxWidth()
                    .clickable(onClickLabel = "abrir na planilha", role = Role.Button) {
                        context.startActivity(Intent(Intent.ACTION_VIEW, t.url.toUri()))
                    }
                    .padding(vertical = 4.dp),
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(line.title, modifier = Modifier.weight(1f))
                    Text(shortDate(t.issue.date), color = l.muted)
                }
                Text(line.detail, color = l.faint, style = MaterialTheme.typography.labelMedium)
            }
        }
        if (review != null && open.isNotEmpty()) {
            TextAction(
                when {
                    busy == true -> "Escondendo…"
                    open.size == 1 -> "Já conferi, esconder este"
                    else -> "Já conferi, esconder os ${open.size}"
                },
                {
                    if (busy == null) {
                        val keys = open.map { issueKey(it.issue) }
                        busy = true
                        scope.launch {
                            failed = !review(keys, true)
                            if (!failed) setJustHid(keys)
                            busy = null
                        }
                    }
                },
                l.text,
            )
        }
        val hid = justHid
        if (review != null && open.isEmpty() && hid != null) {
            Row(
                Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    if (hid.size == 1) "1 ponto escondido." else "${hid.size} pontos escondidos.",
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f, fill = false),
                )
                TextAction(if (busy == false) "Desfazendo…" else "Desfazer", {
                    if (busy == null) {
                        busy = false
                        scope.launch {
                            failed = !review(hid, false)
                            if (!failed) setJustHid(null)
                            busy = null
                        }
                    }
                }, l.text)
            }
        }
        if (failed) SaveFailed()
    }
}
