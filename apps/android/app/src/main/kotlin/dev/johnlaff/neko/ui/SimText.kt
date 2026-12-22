package dev.johnlaff.neko.ui

import dev.johnlaff.neko.data.ScenarioCanSpend
import dev.johnlaff.neko.data.ScenarioChangeEffect
import dev.johnlaff.neko.data.ScenarioEffect
import dev.johnlaff.neko.data.ScenarioPoint
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.data.SimulatedCycle
import dev.johnlaff.neko.ui.Format.capitalize
import dev.johnlaff.neko.ui.Format.dayLabel
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.monthName
import dev.johnlaff.neko.ui.Format.roundMoney
import dev.johnlaff.neko.ui.Format.shortDate
import kotlin.math.abs
import kotlin.math.sign

/**
 * What Simular says, word for word with the site (web/simText.ts); CopyContractTest compares the
 * two. Amounts that decide show their cents; the chart and the month table stay in whole reais.
 */
internal object SimText {
    val PACE_LABEL = mapOf("planilha" to "Só a planilha", "teto" to "O teto", "media" to "A média")

    /** The chart's line, named as the pace picked. */
    val PACE_LINE = mapOf("planilha" to "Simulação", "teto" to "Com o teto", "media" to "Com a média")
    val KINDS = listOf("compra", "entrada", "saida")
    val KIND_LABEL = mapOf("compra" to "Compra", "entrada" to "Entrada", "saida" to "Saída")
    val KIND_HINT = mapOf("compra" to "À vista ou parcelada", "entrada" to "Freela, 13º, bônus", "saida" to "Uma conta nova")

    /** The question each kind asks, over its fields. */
    val KIND_ASK = mapOf("compra" to "E se eu comprar…", "entrada" to "E se entrar…", "saida" to "E se sair…")

    /** One change on its own is the subject of the answer's sentence. */
    val KIND_NOUN = mapOf("compra" to "A compra", "entrada" to "A entrada", "saida" to "A saída")

    /** The purchase that goes out at once: no bill, no parcels. */
    const val PIX = "Pix"

    fun parcelLabel(n: Int) = if (n == 1) "À vista" else "${n}x"

    fun repeatLabel(n: Int) = if (n == 1) "Uma vez" else "$n meses"

    /** "dez", or "dez 2027" when it is not this year: the same month in every place on the screen. */
    fun monthLabel(year: Int, month: Int, today: String) =
        monthName(month).take(3) + if (year.toString() == today.take(4)) "" else "\u00a0$year"

    /** "12 mai 2027" in one piece: a date never breaks across lines in a sentence. */
    fun dayOf(iso: String, today: String) = dayLabel(iso, today).replace(' ', '\u00a0')

    fun monthOf(yyyyMm: String, today: String) = monthLabel(yyyyMm.take(4).toInt(), yyyyMm.substring(5, 7).toInt(), today)

    /** "novembro", or "janeiro de 2027" outside today's year. */
    private fun wholeMonth(yyyyMm: String, today: String) =
        monthName(yyyyMm.substring(5, 7).toInt()) + if (yyyyMm.take(4) == today.take(4)) "" else " de ${yyyyMm.take(4)}"

    /** Over the big figure: until when it looks. */
    fun lowestLabel(end: String, today: String) = "Menor saldo até ${dayOf(end, today)}"

    /** The premise under the figure, when it goes below zero, and what the sheet alone would say. */
    fun premiseText(pace: String, today: String, lowest: ScenarioPoint?, sheetLowest: ScenarioPoint?, firstNegative: ScenarioPoint?) =
        listOfNotNull(
            firstNegative?.let { "Fica negativo em ${dayOf(it.date, today)}." },
            when (pace) {
                "teto" -> "Se você gastar o teto todo mês."
                "media" -> "Se você gastar a média todo mês."
                else -> "Só com o que já está na planilha."
            },
            sheetLowest?.takeIf { lowest != null && lowest.balance != it.balance }?.let {
                "${if (pace == "planilha") "Sem as mudanças" else "Só com a planilha"}, seria ${money(it.balance)}."
            },
        ).joinToString(" ")

    /** Over the paces: from when they count. */
    fun paceTitle(today: String) = "Gastos de ${monthName(today.substring(5, 7).toInt() % 12 + 1)} em diante"

    /** Under them: what the pace picked spends. */
    fun paceText(pace: String, monthly: Long?) = when {
        pace == "planilha" || monthly == null -> "Só o que já está lançado, sem o gasto do dia a dia."
        pace == "teto" -> "${money(monthly)} por mês em cartões e Pix."
        else -> "${money(monthly)} por mês, a média dos últimos 3 meses."
    }

    /** Where a purchase's parcels go when the pace already fills the month. */
    private val PACE_IN = mapOf("teto" to "no teto", "media" to "na média")

    /**
     * "As mudanças tiram R$ 300,00 do menor saldo e R$ 1.800,00 do saldo final." With one change it is
     * that change, in the singular: "A compra tira…". The same amount on both reads once: "tira
     * R$ 300,00 do menor saldo e do saldo final"; nothing at all is "não mexe no saldo".
     */
    private fun deltaSentence(e: ScenarioEffect, who: String, plural: Boolean): String {
        fun verb(pl: String, sg: String) = if (plural) pl else sg
        if (e.lowest == 0L && e.end == 0L) return "$who ${verb("não mexem", "não mexe")} no saldo"
        if (e.lowest == e.end) {
            return if (e.lowest < 0) "$who ${verb("tiram", "tira")} ${money(-e.lowest)} do menor saldo e do saldo final"
            else "$who ${verb("somam", "soma")} ${money(e.lowest)} ao menor saldo e ao saldo final"
        }
        fun part(d: Long, what: String, withVerb: Boolean) = when {
            d == 0L -> "${verb("não mexem", "não mexe")} no $what"
            d < 0 -> "${if (withVerb) "${verb("tiram", "tira")} " else ""}${money(-d)} do $what"
            else -> "${if (withVerb) "${verb("somam", "soma")} " else ""}${money(d)} ao $what"
        }
        val sameWay = e.lowest.sign == e.end.sign
        return "$who ${part(e.lowest, "menor saldo", true)} e ${part(e.end, "saldo final", !sameWay)}"
    }

    /** What the changes did to the answer; `single` is the one there is. Empty without any. */
    fun effectText(pace: String, effect: ScenarioEffect?, effects: List<ScenarioChangeEffect>, single: String?): String {
        if (effect == null) return ""
        val delta = deltaSentence(effect, single?.let { KIND_NOUN.getValue(it) } ?: "As mudanças", single == null)
        // Parcels the pace holds leave the balance as it was, and the line says why.
        val held = effects.any { (it.inPace?.amount ?: 0L) > 0 }
        return if (effect.lowest == 0L && effect.end == 0L && held) "$delta: as parcelas cabem ${PACE_IN[pace] ?: ""}." else "$delta."
    }

    /** One thing a change does, over what it is about: "plan", "pace" or "lowest". */
    data class Outcome(val kind: String, val title: String, val detail: String, val bad: Boolean, val below: Boolean = false)

    /**
     * What a change does, one fact a row: what still fits in the plan it lands on, what the day to day
     * loses each month, and what the lowest balance does with that change alone: how far it falls, or
     * where it lands once that is below zero.
     */
    fun outcomes(
        today: String,
        canSpend: ScenarioCanSpend?,
        cycle: SimulatedCycle?,
        kind: String,
        count: Int,
        effect: ScenarioChangeEffect,
    ): List<Outcome> = buildList {
        val parcels = count > 1
        if (effect.onPlan && canSpend != null && cycle != null) {
            val fig = simFigure(canSpend.mode, canSpend.left, canSpend.overBy, cycle)
            val plan = if (canSpend.mode == "month") "Diário de ${monthName(today.substring(5, 7).toInt())}"
            else "${if (canSpend.mode == "cards") "teto das faturas" else "plano da fatura"} de ${monthName(canSpend.due.substring(5, 7).toInt())}"
            add(
                Outcome(
                    "plan",
                    "${if (fig.over) "Passa" else "Ainda cabem"} ${money(fig.amount)}",
                    "${if (fig.over) "do" else "no"} $plan, com ${if (parcels) "a 1ª parcela" else "a compra"}",
                    fig.over,
                ),
            )
        }
        effect.inPace?.let { held ->
            val until = wholeMonth(held.until, today)
            val each = if (held.perMonth * held.count == held.amount) "" else "até "
            add(
                if (held.count == 1) {
                    Outcome(
                        "pace",
                        "${capitalize(until)} perde ${money(held.amount)}",
                        "no dia a dia, por causa ${if (parcels) "da parcela" else "da compra"}",
                        false,
                    )
                } else {
                    Outcome("pace", "Cada mês perde $each${money(held.perMonth)}", "no dia a dia, até $until", false)
                },
            )
        }
        val below = effect.lowest < 0 && effect.lowestBalance < 0
        val what = "se for só ${when (kind) { "compra" -> "essa compra"; "entrada" -> "essa entrada"; else -> "essa saída" }}"
        add(
            Outcome(
                "lowest",
                if (below) "Menor saldo vai a ${money(effect.lowestBalance)}"
                else if (effect.lowest == 0L) "Menor saldo não muda"
                else "Menor saldo ${if (effect.lowest < 0) "cai" else "sobe"} ${money(abs(effect.lowest))}",
                if (below) "Abaixo de zero, $what" else what,
                effect.lowest < 0,
                below,
            ),
        )
    }

    /** When a purchase starts to be paid ([due] is null on Pix), or a repeated amount comes back. */
    fun whenText(kind: String, count: Int, date: String, due: String?, today: String) = when {
        kind == "compra" && due == null -> "Sai da conta hoje."
        kind == "compra" -> "${if (count > 1) "1ª parcela" else "Sai da conta"} em ${dayOf(due!!, today)}."
        count > 1 -> "Todo dia ${date.substring(8, 10).toInt()}, $count meses seguidos."
        else -> ""
    }

    /** The sheet ends before the change does. */
    fun cutText(kind: String, e: ScenarioChangeEffect, end: String, today: String) =
        if (e.counted >= e.of) ""
        else "A planilha vai até ${monthOf(end.take(7), today)}: ${e.counted} de ${e.of} ${if (kind == "compra") "parcelas entram" else "entram"} na conta."

    /** A change in the screen's list: "Compra de R$ 600,00", "3x no Nubank". */
    fun changeTitle(kind: String, amount: Long?) =
        KIND_LABEL.getValue(kind) + if (amount == null) "" else " de ${money(amount)}"

    fun changeDetail(kind: String, count: Int, date: String, pay: String, valid: Boolean, today: String) = when {
        !valid -> "Fora da conta: confira o valor e o dia"
        kind == "compra" -> if (pay == PIX) "No Pix, hoje" else "${parcelLabel(count)} no $pay"
        count > 1 -> "$count meses, desde ${if (date == today) "hoje" else shortDate(date)}"
        date == today -> "Hoje"
        else -> "Em ${shortDate(date)}"
    }

    /** Which of the paces on screen add the day to day: only those, so the text never names a missing one. */
    private fun adders(paces: List<String>): List<String> {
        val on = paces.filter { it != "planilha" }.map { PACE_LABEL[it] ?: it }
        if (on.isEmpty()) return emptyList()
        return listOf("${on.joinToString(" e ")} ${if (on.size > 1) "somam" else "soma"} esse gasto.")
    }

    /** What the bills alone already take, in the months the day to day gets nothing. */
    private val PACE_ALL = mapOf("teto" to "o teto todo", "media" to "a média toda")

    /**
     * "em nov", "em nov e jan 2027" or "em 7 meses até jul 2027": the months a premise leaves bare,
     * short enough to read at a glance and never a count that reads as wrong arithmetic.
     */
    private fun monthsSpan(months: List<String>, today: String) = when (months.size) {
        1 -> "em ${monthOf(months.first(), today)}"
        2 -> "em ${monthOf(months.first(), today)} e ${monthOf(months.last(), today)}"
        else -> "em ${months.size} meses até ${monthOf(months.last(), today)}"
    }

    /** Where the bills alone already take the pace, the answer counts nothing else that month. */
    fun bareText(v: ScenarioView): String =
        if (v.monthly == null || v.full.isEmpty()) ""
        else "${capitalize(monthsSpan(v.full, v.today))}, só as faturas já usam ${PACE_ALL[v.pace] ?: ""}. " +
            "O dia a dia desses meses fica fora da conta, então o real tende a ser pior."

    /**
     * How the premise is counted, one short idea a line so it reads at a glance even open, and which of
     * the ceiling and the average is the cautious one.
     */
    fun howText(v: ScenarioView): List<String> {
        val monthly = v.monthly
        val teto = v.spends.teto
        val media = v.spends.media
        if (v.pace == "planilha" || monthly == null) {
            return listOf(
                "Só entra o que já está lançado: salário, contas fixas, parcelas.",
                "Falta o gasto do dia a dia, então os meses parecem melhores do que vão ser.",
            ) + adders(v.paces)
        }
        return listOfNotNull(
            if (v.pace == "teto") "Teto de ${roundMoney(monthly)} por mês em cartões e Pix, definido em Ajustes."
            else "Média do diário real mais as faturas dos cartões, nos 3 últimos meses completos.",
            "As faturas já lançadas saem desses ${roundMoney(monthly)}; o resto fica para o dia a dia.",
            "Uma parcela que cabe não mexe no saldo: só deixa menos para o dia a dia.",
            "${capitalize(monthName(v.today.substring(5, 7).toInt()))} segue só a planilha.",
            if (v.pace == "teto") {
                when {
                    media == null || media == monthly -> null
                    media > monthly -> "A média dos últimos 3 meses foi ${roundMoney(media)}, acima do teto: a média é a conta mais cautelosa."
                    else -> "A média dos últimos 3 meses foi ${roundMoney(media)}, abaixo do teto: o teto é a conta mais cautelosa."
                }
            } else {
                when {
                    teto == null || teto == monthly -> null
                    monthly > teto -> "A média passa do teto de ${roundMoney(teto)}: é a conta mais cautelosa."
                    else -> "A média fica abaixo do teto de ${roundMoney(teto)}: o teto é a conta mais cautelosa."
                }
            },
        )
    }
}
