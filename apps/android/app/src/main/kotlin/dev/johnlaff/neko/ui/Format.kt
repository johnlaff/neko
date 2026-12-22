package dev.johnlaff.neko.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.johnlaff.neko.data.SaldoWaiting
import dev.johnlaff.neko.data.StalledBank
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.sign

/**
 * The site's formatting (apps/neko/src/web/format.ts), so both show the same text: `R$ 1.234,56`
 * with a typographic minus, `13 out`, `Amanhã`. Formatting only: no figure is computed here.
 */
object Format {
    private val MONTHS = listOf(
        "janeiro", "fevereiro", "março", "abril", "maio", "junho",
        "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
    )
    private val WEEKDAYS = listOf("segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo")

    /** Shown in place of every amount while values are hidden, as on the site. */
    /** What stands for a number while values are hidden, where the R$ is already on screen. */
    const val DOTS = "••••"
    const val HIDDEN_MONEY = "R$\u00A0$DOTS"

    /** Any amount written into a sentence by the Worker or Mia: `R$ 64,00`, `−R$ 1.234,56`, `R$ 3 mil`. */
    private val MONEY_IN_TEXT = Regex("""(?:[−+-][\s\u00A0]?)?R\$[\s\u00A0]?[−+-]?[\s\u00A0]?[\d.,]*\d(?:[\s\u00A0]+mil\b)?""")

    /** A sentence with its amounts hidden, so text that comes ready (Mia's line) hides like the rest. */
    fun hideMoneyIn(text: String): String = MONEY_IN_TEXT.replace(text) { HIDDEN_MONEY }

    /** The sentence as it is, or with its amounts hidden while values are hidden. */
    fun maskMoney(text: String): String = if (hidden) hideMoneyIn(text) else text

    private val MONEY_PART = Regex("""(?:[−+-][\s\u00A0]?)?R\$[\s\u00A0]?(?:[−+-]?[\s\u00A0]?[\d.,]*\d|••••)""")

    /** Where a sentence says amounts, hidden or not: the site sets them in bold (moneyParts). */
    fun moneyIn(text: String): List<IntRange> = MONEY_PART.findAll(text).map { it.range }.toList()

    /**
     * The "Esconder valores" switch of this phone (security/Privacy), read while drawing: every
     * amount on screen and on the widget follows it at once. Every amount reads the same while
     * hidden, so nothing leaks through its length.
     */
    var hidden by mutableStateOf(false)

    fun money(cents: Long): String = if (hidden) HIDDEN_MONEY else plainMoney(cents)

    /** The amount even while values are hidden: for what the owner chose to send (a message). */
    fun plainMoney(cents: Long): String {
        val a = abs(cents)
        val reais = (a / 100).toString().reversed().chunked(3).joinToString(".").reversed()
        val sign = if (cents < 0) "−" else ""
        return "${sign}R$\u00A0$reais,${(a % 100).toString().padStart(2, '0')}"
    }

    /** Whole reais, for what has not happened (Simular): `R$ 12.400`, rounded as the site does. */
    fun roundMoney(cents: Long): String {
        if (hidden) return HIDDEN_MONEY
        // Under a real either way, whole reais would read R$ 0 or R$ 1 and lose what it is: the cents stay.
        if (cents != 0L && abs(cents) < 100) return money(cents)
        // Half a real rounds away from zero both ways, so +R$ 1,50 and −R$ 1,50 read R$ 2 and −R$ 2.
        val r = cents.sign * Math.round(abs(cents) / 100.0)
        val reais = abs(r).toString().reversed().chunked(3).joinToString(".").reversed()
        return "${if (r < 0) "−" else ""}R$\u00A0$reais"
    }

    /** `+R$ 10,00` or `−R$ 10,00`; no sign at zero. */
    fun signed(cents: Long, sign: Char): String = if (cents == 0L) money(0) else "$sign${money(abs(cents))}"

    fun monthName(m: Int): String = MONTHS.getOrElse(m - 1) { "" }

    /** `2026-10-13` → `13 out`. */
    fun shortDate(iso: String): String {
        val d = LocalDate.parse(iso)
        return "${d.dayOfMonth} ${monthName(d.monthValue).take(3)}"
    }

    /** `15 nov`, or `10 fev 2027` outside today's year. */
    fun dayLabel(iso: String, today: String): String =
        if (iso.take(4) == today.take(4)) shortDate(iso) else "${shortDate(iso)} ${iso.take(4)}"

    fun days(n: Int): String = if (n == 1) "1 dia" else "$n dias"

    /** Banks Meu Pluggy stopped reading, under Para lançar, word for word with the site (web/format.ts). */
    fun stalledText(stalled: List<StalledBank>): String {
        val names = stalled.map { "${it.label} desde ${shortDate(it.since)}" }
        val list = if (names.size > 1) "${names.dropLast(1).joinToString(", ")} e ${names.last()}" else names.firstOrNull().orEmpty()
        return "Sem atualizar: $list. O que mudou depois ainda não aparece aqui."
    }

    /**
     * The same banks, short, at the foot of Para lançar in place of "Bancos lidos …" (whose time is
     * the oldest bank's, so the stalled one's), in the panel's words: "Banco Azul sem atualizar desde
     * 28 set", "Inter e Itaú sem atualizar". Word for word with the site (web/format.ts stalledShort).
     */
    fun stalledShort(stalled: List<StalledBank>): String = when (stalled.size) {
        0 -> ""
        1 -> "${stalled[0].label} sem atualizar desde ${shortDate(stalled[0].since)}"
        else -> stalled.map { it.label }.let { "${it.dropLast(1).joinToString(", ")} e ${it.last()} sem atualizar" }
    }

    /**
     * Under the Saldo, the planned lines the bank does not show yet: "Aulas Inglês (R$ 199,00, 29
     * out) ainda não aparece no banco." Word for word with the site (web/format.ts waitingText).
     */
    fun waitingText(waiting: List<SaldoWaiting>): String {
        val names = waiting.map { "${it.description} (${money(it.amount)}, ${shortDate(it.date)})" }
        val list = if (names.size > 1) "${names.dropLast(1).joinToString(", ")} e ${names.last()}" else names.firstOrNull().orEmpty()
        return "$list ainda não ${if (waiting.size > 1) "aparecem" else "aparece"} no banco."
    }

    /** A bill's change on Para lançar, before its amount: "Subiu", "Caiu" (web/format.ts billMove). */
    fun billMove(change: Long): String = if (change < 0) "Caiu" else "Subiu"

    private fun count(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

    /**
     * What a bill's change is made of: "17 compras de 11 a 14 dez", "2 compras e 1 estorno em 3
     * out". Word for word with the site (web/format.ts purchasesText).
     */
    fun purchasesText(buys: Int, refunds: Int, from: String?, to: String?): String {
        val what = listOfNotNull(
            if (buys > 0) count(buys, "compra", "compras") else null,
            if (refunds > 0) count(refunds, "estorno", "estornos") else null,
        ).joinToString(" e ")
        if (from == null || to == null || what.isEmpty()) return what
        val span = when {
            from == to -> "em ${shortDate(to)}"
            from.take(7) == to.take(7) -> "de ${from.substring(8, 10).toInt()} a ${shortDate(to)}"
            else -> "de ${shortDate(from)} a ${shortDate(to)}"
        }
        return "$what $span"
    }

    /** The row that opens the rest of a bill's purchases (web/format.ts morePurchases). */
    fun morePurchases(hidden: Int, shown: Int): String =
        if (shown > 0) "Mais ${count(hidden, "compra", "compras")}" else count(hidden, "compra", "compras")

    /** What opens the newest purchases when none add up, with the newest day (web/format.ts latestPurchases). */
    fun latestPurchases(n: Int, to: String?): String {
        val head = count(n, "compra recente", "compras recentes")
        return if (to == null) head else "$head, ${if (n == 1) "em" else "até"} ${shortDate(to)}"
    }

    /** When the bank's purchases explain none of a bill's change: the figure to check, and what if it is not (web/format.ts unmatchedText). */
    fun unmatchedText(due: String, bill: Long, other: Boolean): String =
        "As compras do banco não somam essa diferença. Confira no app do banco se a fatura de ${shortDate(due)} é ${money(bill)}. Se não for, use ${if (other) "Outro valor" else "Ignorar"}."

    /** Outro valor's field: what the bank said (web/format.ts bankSaid). */
    fun bankSaid(bill: Long): String = "O banco informou ${money(bill)}"

    /** Under Outro valor's field, when the bill has a payback (web/format.ts paybackFollows). */
    fun paybackFollows(ahead: Long): String =
        if (ahead > 0) "O reembolso segue o valor que você escrever, menos ${money(ahead)} que já voltou."
        else "O reembolso segue o valor que você escrever."

    /**
     * Under Para lançar, one quiet line: today's launches, still to undo, and what Ignorar set aside
     * ("2 lançados hoje · 1 ignorado"; web/format.ts historyCount). Empty when there is neither.
     */
    fun historyCount(launched: Int, ignored: Int): String = listOfNotNull(
        when (launched) { 0 -> null; 1 -> "1 lançado hoje"; else -> "$launched lançados hoje" },
        when (ignored) { 0 -> null; 1 -> "1 ignorado"; else -> "$ignored ignorados" },
    ).joinToString(" · ")

    /** "5 de 6", read aloud as the button it is (web/format.ts jumpLabel). */
    fun jumpLabel(at: Int, total: Int): String = "Escolher item, $at de $total"

    /** What a queue item's Detalhes holds, the sheet's cells named by their distinct days (web/format.ts detailsLabel). */
    fun detailsLabel(bank: Int, days: List<String>): String = when {
        bank > 0 || days.isEmpty() -> "Detalhes"
        days.size == 1 -> "Ver o dia na planilha"
        else -> "Ver os ${days.size} dias na planilha"
    }

    private val smallWords = setOf("a", "as", "o", "os", "e", "de", "da", "das", "do", "dos", "em", "na", "no", "para")

    /**
     * A bank's description as people write it: banks send "PIX FEIRA DO BAIRRO" in capitals, read as
     * "Pix Feira do Bairro". Text that already has lowercase, and words with digits, stay as sent.
     */
    fun bankText(text: String): String {
        if (text.any { it.isLowerCase() }) return text
        val br = java.util.Locale.forLanguageTag("pt-BR")
        return text.split(" ").mapIndexed { i, word ->
            val lower = word.lowercase(br)
            when {
                word.any { it.isDigit() } -> word
                i > 0 && lower in smallWords -> lower
                else -> lower.replaceFirstChar { it.titlecase(br) }
            }
        }.joinToString(" ")
    }

    private val acquirer = Regex("""^(dl|pg|pag|pags|mp|ifd|ec|pp|paypal|sumup|zp|ebn|ebanx)\s*\*\s*""", RegexOption.IGNORE_CASE)

    /**
     * Who sold it, as a bank app shows a card line: one space between words, and without the
     * payment company the charge went through ("DL *UberRides", "MP*MERCADOLIVRE"; web merchantName).
     */
    fun merchantName(text: String): String {
        val spaced = text.trim().replace(Regex("""\s+"""), " ")
        return spaced.replace(acquirer, "").ifEmpty { spaced }
    }

    /**
     * The usual card's closing, from the API's `closesInDays`, which counts today: 1 is today,
     * 2 tomorrow.
     */
    /** An estimated closing day carries "≈", as every estimated day in the app does. */
    fun closesIn(closesInDays: Int, estimated: Boolean = false): String {
        // An estimated closing day says so in words, as on the site: "≈" reads well before a date only.
        val verb = if (estimated) "Deve fechar" else "Fecha"
        return when {
            closesInDays <= 1 -> "$verb hoje"
            closesInDays == 2 -> "$verb amanhã"
            else -> "$verb em ${days(closesInDays - 1)}"
        }
    }

    /** `Hoje`, `Amanhã` or `Quinta, 9 out`, relative to the sheet's today. */
    fun relativeDay(iso: String, today: String): String {
        val diff = ChronoUnit.DAYS.between(LocalDate.parse(today), LocalDate.parse(iso))
        return when (diff) {
            0L -> "Hoje"
            1L -> "Amanhã"
            else -> {
                val name = WEEKDAYS[LocalDate.parse(iso).dayOfWeek.value - 1]
                "${name.replaceFirstChar { it.uppercase() }}, ${shortDate(iso)}"
            }
        }
    }

    /** Hoje's day at the head of its top: `2026-10-05` → `Segunda, 5 de outubro`. */
    fun longDay(iso: String): String {
        val d = LocalDate.parse(iso)
        return "${capitalize(WEEKDAYS[d.dayOfWeek.value - 1])}, ${d.dayOfMonth} de ${monthName(d.monthValue)}"
    }

    fun capitalize(s: String): String = s.replaceFirstChar { it.uppercase() }

    /** Desfazer on the toast says what came back: "Lançado: Sorveteria, R$ 23,50" → "Desfeito: Sorveteria, R$ 23,50". */
    fun undoneText(said: String): String =
        Regex("""^(?:Lançado|Ignorado): (.+)$""").find(said)?.groupValues?.get(1)?.let { "Desfeito: $it" } ?: "Desfeito"

    /** Digits with dots every three, or none, then a comma and its cents: `1.234,56`, `1234`, `12,`. */
    private val MONEY = Regex("""(?:\d{1,3}(?:\.\d{3})+|\d*)(?:,\d*)?""")

    /** What was typed in a money field, `1.234,56`, as cents; null when empty or not a value. */
    fun toCents(s: String): Long? {
        val raw = s.trim()
        // "42,50", "1.950,00" and "2.000" as written here; with no comma, a final ".5" or ".50" is
        // the cents ("42.50" from a keypad with only a dot). Anything else ("42.50.", "1.950.5") is no
        // value, so a stray mark never turns into 100 times the amount (web/format.ts toCents).
        val dot = Regex("""\d*\.\d{1,2}""").matches(raw)
        if (raw.none { it.isDigit() } || !(dot || MONEY.matches(raw))) return null
        val t = if (dot) raw else raw.replace(".", "").replace(",", ".")
        val n = t.toBigDecimalOrNull() ?: return null
        if (n.signum() < 0) return null
        return n.movePointRight(2).setScale(0, java.math.RoundingMode.HALF_UP).toLong()
    }

    /** Cents back into a field, `177,00`; empty for none. */
    fun fromCents(c: Long?): String = c?.let { "${it / 100},${(it % 100).toString().padStart(2, '0')}" } ?: ""
}
