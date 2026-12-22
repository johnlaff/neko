package dev.johnlaff.neko.ui

import dev.johnlaff.neko.data.Insight
import dev.johnlaff.neko.data.Installment
import dev.johnlaff.neko.data.MonthFall
import dev.johnlaff.neko.data.MonthItem
import dev.johnlaff.neko.data.Outflow
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.shortDate
import java.time.YearMonth
import kotlin.math.abs

/**
 * What the Mês screen says, word for word with the site (web/mesText.ts); CopyContractTest
 * compares the two.
 */
internal object MesText {
    private fun dayIn(year: Int, month: Int, day: Int) =
        shortDate("%04d-%02d-%02d".format(java.util.Locale.ROOT, year, month, day))

    /**
     * Over the big figure. The sheet's own balance on the month's last day is a date, not a guess:
     * before that day it still counts lines the sheet only plans, and says whose number it is.
     */
    fun topLabel(year: Int, month: Int, past: Boolean) =
        if (past) "${capitalize(monthName(month))} terminou com"
        else "Saldo em ${dayIn(year, month, YearMonth.of(year, month).lengthOfMonth())}, pela planilha"

    fun topLabel(m: MonthItem) = topLabel(m.year, m.month, m.past)

    /** The month's performance in words: "Saldo caiu R$ 2.219,81"; a month ahead has not done it yet. */
    fun resultLabel(result: Long, ahead: Boolean) = when {
        result == 0L -> "Saldo igual ao começo"
        result > 0 -> if (ahead) "Saldo sobe" else "Saldo subiu"
        else -> if (ahead) "Saldo cai" else "Saldo caiu"
    }

    /** Under the figure, when some day from today on ends below zero. */
    fun belowText(year: Int, month: Int, day: Int) = "Fica negativo em ${dayIn(year, month, day)}"

    /** What the top's colour says, for TalkBack when the month or a new reading changes it. */
    fun toneSaid(tone: String, past: Boolean) = when (tone) {
        "good" -> if (past) "Mês no azul" else "Saldo positivo até o fim do mês"
        "attention" -> "Saldo negativo em parte do mês"
        "negative" -> if (past) "Mês no vermelho" else "Saldo negativo no fim do mês"
        else -> ""
    }

    /** Under the year's bars, on a year with months still to come. */
    const val AHEAD = "Meses à frente: o que a planilha já tem"

    /** Under what was kept: its share of the income, against the low end of the method's goal. */
    fun keptNote(share: Int?) = if (share == null) "Meta 20%" else "$share% · meta 20%"

    /** The run of months in the blue, the closed one included: "2 meses", "seguidos". */
    fun blueRun(months: Int) =
        if (months == 1) "1 mês" to "até aqui" else "$months meses" to "seguidos"

    /** The reserve reached a goal in this month: a title and the line under it. */
    fun reserveReached(months: Int, month: Int) =
        "A reserva já cobre $months ${if (months == 1) "mês" else "meses"}" to "de custo de vida, desde ${monthName(month)}"

    /** Over the balance's line, at its left end: what the sheet held before the month's first day. */
    fun startLabel(past: Boolean) = if (past) "Começou com" else "Começa com"

    /** A day of the line, read: a day ahead is the sheet's, and says so. */
    fun dayLabelIn(year: Int, month: Int, day: Int, now: Int?, ahead: Boolean) =
        if (day == now) "Hoje" else "${dayIn(year, month, day)}${if (ahead) ", pela planilha" else ""}"

    /** The line's two strokes, on the month they both show in. */
    const val KEY_UNTIL = "Até hoje"
    const val KEY_AHEAD = "Próximos dias, pela planilha"

    /** Under a destination's name: what kind of line it is in the sheet. */
    fun outflowKind(o: Outflow): String? = when {
        o.others -> "De outra pessoa"
        o.kind == "card" -> "Fatura"
        o.fixed?.installment != null -> installmentLine(o.fixed.installment)
        o.fixed != null -> "Conta fixa"
        else -> null
    }

    /** "7 de 48 · Faltam R$ 36.490,00 até mar 2030", under an installment's name. */
    private fun installmentLine(i: Installment) =
        "${i.paid} de ${i.total}" +
            if (i.left > 0) " · Faltam ${money(i.left)} até ${monthName(i.ends.month).take(3)} ${i.ends.year}" else ""

    private val PARCEL = Regex("""^(.*?)\s*(\d{1,3})\s*/\s*(\d{1,3})$""")

    /** A big fall's name on the line. */
    fun fallName(f: MonthFall) = when (f.kind) {
        "cards" -> if (f.cards > 1) "Faturas" else "Fatura"
        "diario" -> "Diário"
        else -> {
            val name = PARCEL.find(f.label.trim())?.groupValues?.get(1)?.takeIf { it.isNotEmpty() } ?: f.label
            capitalize(name.substringBefore('#').trim().ifEmpty { "Sem detalhe" })
        }
    }

    /** Beside a destination's amount: what changed since the month before; null when it was not there. */
    fun changeText(change: Long?) = when {
        change == null -> null
        change == 0L -> "Igual"
        else -> "${money(abs(change))} ${if (change > 0) "a mais" else "a menos"}"
    }

    /** One of Mês's warnings: whose month, what happens, why, and the way to that month. */
    data class News(
        val about: String,
        val title: String,
        val detail: String,
        /** "Ver novembro"; null for one about the month in every place, as a bill that went up. */
        val go: String?,
    )

    fun monthNews(i: Insight, months: List<MonthItem>): News? {
        val year = i.year ?: 0
        val month = i.month ?: 0
        val about = "${capitalize(monthName(month))}, pela planilha"
        val go = "Ver ${monthName(month)}"
        val amount = i.amount ?: 0L
        return when (i.kind) {
            "month-negative" -> {
                val m = months.firstOrNull { it.year == year && it.month == month }
                // The month's own fall: the warning's amount leaves out what is kept, which also leaves
                // the account, so the title never says less than the balance really loses.
                val falls = m?.result?.takeIf { it < 0 }?.let { -it } ?: amount
                val below = m?.state?.below
                News(
                    about,
                    "O saldo cai ${money(falls)}",
                    "Sai mais do que entra. " +
                        if (below != null) "Ele fica negativo em ${dayIn(year, month, below)}." else "Ele continua positivo.",
                    go,
                )
            }
            "income-committed" -> News(
                about,
                "${i.share}% da renda já tem destino",
                if (amount > 0) "Sobram ${money(amount)} para o Diário." else "Faltam ${money(-amount)} antes do Diário.",
                go,
            )
            "no-spending-ahead" -> News(
                about,
                "Ainda sem gastos previstos",
                "Sem Diário nem fatura lançados, esse saldo ainda está alto.",
                go,
            )
            "fixed-up" -> News(
                "Conta fixa",
                "${capitalize(i.label ?: "")} subiu ${money(i.change ?: 0L)}",
                "${money(amount)} este mês.",
                null,
            )
            else -> null
        }
    }
}
