package dev.johnlaff.neko.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import dev.johnlaff.neko.data.Habit
import dev.johnlaff.neko.data.ReserveStep
import dev.johnlaff.neko.data.ReserveSteps
import dev.johnlaff.neko.data.SaldoWaiting
import dev.johnlaff.neko.data.SavingStep

/**
 * What Neko teaches, in its own words, word for word with the site (web/learn.ts): one tip per
 * screen the first time it has data, and the full list in Ajustes › Como funciona.
 */
object Learn {
    const val MES = "O saldo de cada dia vem da planilha. Com o gasto dos dias à frente previsto, ele fica realista."

    /** The last line of Hoje's "Como é calculado", by the month's mode (web/learn.ts TOP_COLOUR). */
    const val TOP_COLOUR_PACE = "A cor do topo diz o mesmo: verde no ritmo, âmbar acima dele, coral quando passa."
    const val TOP_COLOUR_CEILING = "A cor do topo diz o mesmo: verde até 75% do teto, âmbar depois, coral quando passa."

    /** Hoje's streak, word for word with the site (web/learn.ts HABIT). */
    const val HABIT_RULE = "Conta quando a planilha muda ou você abre o Neko com tudo lançado. Se esquecer um dia e acertar no seguinte, a sequência continua."

    /** Yesterday went without a change: today's edit is what keeps the run. */
    const val HABIT_AT_RISK = "Lance hoje para continuar"

    /** Today's edit mended yesterday. */
    const val HABIT_MENDED = "Ontem acertado"

    /** Today counts because Para lançar said "Dia fechado", with no change to the sheet. */
    const val HABIT_CHECKED_TODAY = "Hoje conferido"

    const val HABIT_EDITED_TODAY = "Hoje já lançado"

    /** The run is the longest so far. */
    const val HABIT_BEST = "É o seu recorde"

    /** From this many days a run is a record worth saying (engine habit.ts RECORD_MIN). */
    private const val RECORD_MIN = 7

    /** What each mark means; a day the sheet changed and a day checked look the same. */
    val HABIT_LEGEND = mapOf(
        "edited" to "Em dia",
        "rest" to "Acertado no dia seguinte",
        "missed" to "Sem lançar",
        "today" to "Hoje",
    )

    /** Each day's mark, as TalkBack says it. */
    val HABIT_DAYS = mapOf(
        "edited" to "lançado",
        "checked" to "conferido",
        "rest" to "acertado no dia seguinte",
        "missed" to "sem lançar",
        "today" to "hoje, em aberto",
        "future" to "ainda não chegou",
    )
    private val MILESTONES = mapOf(
        7 to "Uma semana inteira com a planilha em dia.",
        21 to "Três semanas: lançar já faz parte do seu dia.",
        66 to "66 dias é o tempo médio para um hábito se firmar.",
        100 to "Cem dias de planilha em dia.",
        200 to "Duzentos dias: o método virou rotina.",
        365 to "Um ano inteiro de planilha em dia.",
    )

    /** What a mark says the day the run reaches it; null for one this version does not know. */
    fun milestone(m: Int): String? = MILESTONES[m]

    /** The run in words; while yesterday waits to be mended the sheet is not "em dia", only the run. */
    fun streakLabel(streak: Int, atRisk: Boolean = false) = when (streak) {
        0 -> "Comece hoje"
        else -> "${if (atRisk) "Sequência de" else "Planilha em dia há"} $streak ${if (streak == 1) "dia" else "dias"}"
    }

    /**
     * What the streak's line says under the run, the news of the day first: what keeps it going, the
     * mark it reached, yesterday mended, the record, then today done. Null when there is nothing to add.
     */
    fun streakNote(h: Habit): String? = when {
        h.atRisk -> HABIT_AT_RISK
        h.milestone != null -> milestone(h.milestone)
        h.mended -> HABIT_MENDED
        h.streak >= RECORD_MIN && h.streak >= h.best -> HABIT_BEST
        h.editedToday -> HABIT_EDITED_TODAY
        h.checkedToday -> HABIT_CHECKED_TODAY
        h.best > h.streak -> "Recorde: ${h.best} dias"
        else -> null
    }

    /** What Para lançar says besides each item's own words, word for word with the site (web/learn.ts LAUNCH). */
    object Launch {
        /** Writing is off in Ajustes. */
        const val OFF = "Para lançar daqui, ligue Lançar pelo Neko."
        const val OFF_LINK = "Abrir Ajustes"

        /** The Saldo that is not the bank's: which way, over the figure, and the question under it. */
        val BANK_MORE = "O banco tem a mais" to "Entrou algo que não está na planilha?"
        val BANK_LESS = "O banco tem a menos" to "Saiu algo que não está na planilha?"

        /** Nothing waits: the Saldo matches, its difference was ignored, it is being read, or has none. */
        const val EVEN = "O saldo da planilha bate com o do banco"
        const val GAP_IGNORED = "A diferença do saldo foi ignorada"
        const val CHECKING = "Conferindo o saldo com o banco…"
        const val CHECKED_LATER = "O saldo é conferido na próxima leitura da planilha"
        const val NO_BALANCE = "Sem saldo do banco para conferir hoje"

        /** A launch whose cell the owner changed since. */
        const val CHANGED = "Mudou na planilha depois. Desfazer daqui apagaria a sua mudança."
        const val UNDO_THERE = "A planilha mudou depois. Desfaça direto na planilha."

        /** The banks asked to be read again. */
        const val BANK_SILENT = "Algum banco não respondeu ao Meu Pluggy. O que foi lido antes continua aqui; tente mais tarde."
        const val REFRESH_FAILED = "O Neko não conseguiu atualizar os bancos. O que foi lido antes continua aqui; tente mais tarde."

        /** The lines a typed value would change did not come: the launch does not depend on them. */
        const val UNSEEN = "Não deu para mostrar como fica na planilha. O valor vai como está escrito."

        /** Lançar à mão, from a sentence. */
        const val SAY = "Escreva numa frase ou preencha embaixo"
        const val NOT_UNDERSTOOD = "A Mia não entendeu. Diga o valor e o tipo."
        const val RESTING = "A Mia descansa até o mês que vem. Preencha embaixo."
        const val SILENT = "A Mia não respondeu. Preencha embaixo."
    }

    /** Why the day is closed: the Saldo matches, waits on the bank, or its difference was set aside (web/learn.ts). */
    fun closedText(diff: Long, waiting: List<SaldoWaiting>): String = when {
        waiting.isNotEmpty() -> Format.waitingText(waiting)
        diff == 0L -> Launch.EVEN
        else -> Launch.GAP_IGNORED
    }

    /** Mês's totals, the method's, word for word with the site (web/learn.ts TOTALS). */
    const val SAVED = "Guardado"

    /** The month still has Reserva lines ahead of today. */
    const val TO_SAVE = "A guardar"
    const val DAILY = "Por dia"
    const val DAILY_CAPTION = "Diário e faturas"
    const val COST = "Custo de vida"
    const val COST_NOTE =
        "Custo de vida é o que saiu sem contar o que foi guardado. A reserva de emergência do método cobre de 6 a 12 meses desse custo."

    /** The low end of the method's 20–30% kept (engine KEPT_GOAL): the share turns green from it. */
    const val KEPT_GOAL = 20

    /** Under Ver extrato, why a month that kept money can show the balance going down. */
    fun resultNote(down: Boolean) =
        "Quanto o saldo ${if (down) "caiu" else "subiu"} é a diferença entre o começo e o fim do mês. O que foi guardado também sai da conta."

    /** Mês's reserve panel, word for word with the site (web/learn.ts RESERVE). */
    const val RESERVE_TITLE = "Reserva de emergência"
    const val RESERVE_MORE = "Como funciona"
    const val RESERVE_RULE = "O método pede de 6 a 12 meses, guardados onde dá para sacar na hora."

    /** What it is, for who has none yet; the first goal follows. */
    const val RESERVE_WHAT = "Dinheiro guardado para imprevistos, como um conserto ou um mês sem salário."
    const val RESERVE_START = "Para começar, crie na planilha uma linha chamada Reserva."
    const val RESERVE_EMPTY = "Para contar aqui, lance o valor como Saída sob o título Reserva, nas notas."
    const val RESERVE_NOTHING = "Nada guardado ainda"
    const val RESERVE_KEPT = "guardados na planilha"
    const val RESERVE_DONE = "Todas as metas cumpridas"
    const val RESERVE_MINIMUM = "Já tem os 6 meses que o método pede."
    const val RESERVE_COST = "Custo de vida por mês"

    /** A goal's distance in whole reais, rounded up: the goal is a multiple of an average. */
    private fun upToReal(cents: Long) = Format.roundMoney((cents + 99) / 100 * 100)

    private fun months(n: Int) = "$n ${if (n == 1) "mês" else "meses"} de custo de vida"

    /** A step as a goal: "os primeiros R$ 3.000" or "3 meses de custo de vida". */
    fun stepGoal(s: ReserveStep): String = s.months?.let(::months) ?: "os primeiros ${Format.roundMoney(s.amount)}"

    /**
     * A goal's short name, under its part of the bar. The first one is the method's own round number,
     * the same for everyone: it stays in words while the values are hidden.
     */
    fun goalName(s: ReserveStep): String =
        s.months?.let { "$it ${if (it == 1) "mês" else "meses"}" } ?: "R$ ${s.amount / 100_000} mil"

    /** Under the panel's title: the goal being climbed to. */
    fun stepsMeta(s: ReserveSteps, kept: Long) = when {
        s.next == null -> RESERVE_DONE
        kept <= 0 -> RESERVE_NOTHING
        else -> "${if (s.reached + 1 == s.steps.size) "Última meta" else "Próxima meta"}: ${goalName(s.next)}"
    }

    /** True once the method's minimum of 6 months is kept: from there on 12 is his call. */
    private fun minimumKept(s: ReserveSteps) = s.steps.getOrNull(s.reached - 1)?.months == 6

    /** How far the next goal is, the amount in bold between the two halves. */
    data class Left(val before: String, val amount: String, val after: String)

    /** In the panel's box. */
    fun stepLeft(s: ReserveSteps, kept: Long): Left {
        val next = s.next ?: return Left("Já passou de ${s.steps.lastOrNull()?.let(::stepGoal) ?: ""}.", "", "")
        if (kept <= 0) {
            return Left("$RESERVE_WHAT A primeira meta é ", if (next.months == null) Format.money(next.amount) else stepGoal(next), ".")
        }
        val minimum = minimumKept(s)
        return Left(
            if (minimum) "$RESERVE_MINIMUM Para 12 meses, faltam " else "Faltam ",
            Format.money(s.missing),
            if (minimum) "." else " para ${stepGoal(next)}.",
        )
    }

    /** The steps in one line, before the method's rule. */
    fun stepsRule(s: ReserveSteps): String {
        val n = s.steps.mapNotNull { it.months }
        val list = "${n.dropLast(1).joinToString(", ")} e ${n.lastOrNull()} meses de custo de vida"
        val first = s.steps.firstOrNull()
        return if (first != null && first.months == null) "Metas: ${Format.roundMoney(first.amount)}, depois $list."
        else "Metas: $list."
    }

    /** Hoje's payday card: what saving it all does to the reserve. */
    fun saveStepText(s: SavingStep): String {
        val m = s.step.months
        return when {
            s.missing > 0 -> "Com isso, faltam ${upToReal(s.missing)} para ${stepGoal(s.step)}"
            m == null -> "Com isso, a reserva chega a ${Format.roundMoney(s.step.amount)}"
            m == 6 -> "Com isso, a reserva cobre 6 meses, o mínimo do método"
            else -> "Com isso, a reserva cobre ${months(m)}"
        }
    }

    fun costLabel(months: Int) =
        if (months == 1) "Custo de vida do último mês" else "Custo de vida, média de $months meses"

    data class Idea(val title: String, val body: String)

    /** Opens Ajustes › Como funciona. */
    const val INTRO = "Todas as dicas do app, num lugar só."

    /** Where cards come from, when the sheet has none: Hoje and Faturas say it the same way. */
    const val CARDS_COME_FROM = "Os cartões vêm das notas de Saída, abaixo da linha CARTÕES."

    val IDEAS = listOf(
        Idea("De onde vêm os números", "Tudo vem da sua planilha. O Neko lê e faz as contas, e só escreve nela quando você escolhe Lançar."),
        Idea(
            "A cor do topo",
            "O topo de Hoje muda com o mês: verde no ritmo, âmbar acima do ritmo ou depois de 75% do teto, coral quando passa e marrom enquanto não há número. No Mês, ela diz como o saldo termina. As palavras no topo dizem o mesmo.",
        ),
        Idea(
            "Saída ou diário",
            "Conta com data e valor certos vai em Saída. O gasto do dia a dia é diário. No cartão, a compra entra só na fatura, no dia do vencimento.",
        ),
        Idea(
            "Fatura e reembolso",
            "No cartão de outra pessoa, a fatura vai para Saída e o reembolso para Entrada, os dois no dia do vencimento. O reembolso é o total da fatura, menos o que já voltou antes desse dia. Em Só a fatura, só a Saída muda: o reembolso fica em Para lançar, para quando você decidir.",
        ),
        Idea(
            "Os dias à frente",
            "Deixe previsto o gasto de cada dia futuro e troque pelo real quando o dia passar. Sem isso, o saldo de lá parece maior.",
        ),
        Idea("O dia mais baixo", "Olhe o menor saldo daqui para frente. Se ficar abaixo de zero, você já sabe quando e quanto vai faltar."),
        Idea(
            "Guardar primeiro",
            "No dia em que o dinheiro entra, separe o que der. O saldo cai, e tudo bem: mire guardar de 20% a 30% das entradas.",
        ),
        Idea("Reserva", "Antes de investir, junte de 6 a 12 meses do seu custo de vida."),
    )
}

/** Which tips were dismissed on this phone, and the one this visit is spending its single slot on. */
object Hints {
    private const val PREFS = "hints"
    private const val SEEN = "seen"
    private var loaded = false
    private var seen by mutableStateOf(emptySet<String>())
    private var current by mutableStateOf<String?>(null)

    private fun load(context: Context) {
        if (loaded) return
        seen = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getStringSet(SEEN, emptySet()).orEmpty()
        loaded = true
    }

    internal fun showing(context: Context, id: String): Boolean {
        load(context)
        return id !in seen && (current == null || current == id)
    }

    internal fun claim(id: String) {
        if (current == null) current = id
    }

    private var busy: Boolean? = null

    /**
     * A visit that opens with something to launch keeps its first screen for that: Mia's line
     * waits under Para lançar when the top has no room for it. Latched, so clearing the queue never
     * moves it mid-visit (web Hint.tsx busyVisit).
     */
    fun busyVisit(waiting: Boolean): Boolean = busy ?: waiting.also { busy = it }

    fun dismiss(context: Context, id: String) {
        seen = seen + id
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putStringSet(SEEN, seen) }
    }

    /** Ajustes › Rever dicas: every tip comes back, one per visit as before. */
    fun reset(context: Context) {
        seen = emptySet()
        current = null
        busy = null
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { remove(SEEN) }
    }
}

/** A one-time tip under the number it explains; "Entendi" sends it away for good. */
@Composable
fun Hint(id: String, text: String) {
    val context = LocalContext.current
    if (!Hints.showing(context, id)) return
    LaunchedEffect(id) { Hints.claim(id) }
    val l = LocalLedger.current
    // Large text: "Entendi" drops under the tip instead of squeezing it into a narrow column.
    val stacked = LocalDensity.current.fontScale >= 1.3f
    Column(
        Modifier
            .fillMaxWidth()
            .background(l.surface2, RoundedCornerShape(Radii.inner))
            .padding(horizontal = 12.dp, vertical = 4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TipMark()
            Text(text, color = l.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f).padding(vertical = 8.dp))
            if (!stacked) TextAction("Entendi", { Hints.dismiss(context, id) }, l.text)
        }
        if (stacked) {
            Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
                TextAction("Entendi", { Hints.dismiss(context, id) }, l.text)
            }
        }
    }
}
