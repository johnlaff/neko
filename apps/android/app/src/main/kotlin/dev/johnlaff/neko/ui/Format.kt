package dev.johnlaff.neko.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.johnlaff.neko.data.BillAsk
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

    private const val S = """[\s\u00A0\u202F]"""
    private const val DAY = """(?:3[01]|[12]?\d)"""
    private const val MONTH = """(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?!\p{L})"""

    /** What a number may be without telling an amount. Money is here because `hideMoneyIn` hides it. */
    private val TELLS_NOTHING = listOf(
        MONEY_IN_TEXT.pattern,
        // The number of a list's item, and a name with digits, like C6.
        """^$S*\d{1,2}[.)](?=$S)""",
        """\p{L}+\d[\p{L}\d]*""",
        // Dates: `dia 12`, `12/04`, `3 e 4 out`, `abril de 2027`, `em 2026.`
        """(?<!\p{L})dias?$S+$DAY(?!\d|[.,]\d)""",
        """\d{1,2}/(?:20\d\d|\d{1,2}(?:/\d{2,4})?)(?!\d)""",
        """${DAY}º?(?:$S+[ea]$S+$DAY)?(?:$S+de$S+|$S+|/)$MONTH""",
        """(?<!\p{L})$MONTH(?:$S+de$S+|$S+|/)20\d\d(?!\d|[.,]\d)""",
        """(?<!\p{L})(?:de|em|até|desde)$S+20\d\d(?=$S+[^\s\u00A0\u202Fp\d]|[.,](?!\d)|[;:!?)])""",
        // Percentages and everyday counts.
        """\d{1,3}(?:,\d+)?$S?%""",
        """\d{1,3}(?:x|$S+(?:dias?|semanas?|m[eê]s|meses|anos?|horas?|vez|vezes|parcelas?|compras?|faturas?))(?!\p{L})""",
    ).joinToString("|")
    private val COUNTS_IN_TEXT = Regex(
        """($TELLS_NOTHING)|[−+-]?\d(?:[\d.,]*\d)?(?:$S+mil(?!\p{L}))?([ \t\u00A0\u202F]+pontos?(?!\p{L}))?""",
        setOf(RegexOption.IGNORE_CASE, RegexOption.MULTILINE),
    )

    /**
     * Mia's words with every number hidden but the ones known to tell nothing. Points say what they
     * are only after the number, or not at all ("dos 48.250, 800 vencem"), so nothing waits for it.
     */
    fun hideCountsIn(text: String): String = COUNTS_IN_TEXT.replace(text) { m ->
        // The word stays plural, or a single point would show.
        m.groups[1]?.value ?: if (m.groups[2] != null) "$DOTS pontos" else DOTS
    }

    /** Words of Mia's, or the owner's to her, as they are or with every amount hidden. */
    fun maskMia(text: String): String = if (hidden) hideMoneyIn(hideCountsIn(text)) else text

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

    /**
     * Whole reais for a small widget, never better than it is: what still fits rounds down, what went
     * past rounds [up].
     */
    fun wholeMoney(cents: Long, up: Boolean): String =
        if (cents in 1..99) money(cents) else roundMoney((if (up) (cents + 99) / 100 else cents / 100) * 100)

    /** `+R$ 10,00` or `−R$ 10,00`; no sign at zero. */
    fun signed(cents: Long, sign: Char): String = if (cents == 0L) money(0) else "$sign${money(abs(cents))}"

    /** Today in São Paulo, whatever the phone's own time zone. */
    fun today(): String = LocalDate.now(java.time.ZoneId.of("America/Sao_Paulo")).toString()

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

    /** "Inter", "Caixa e Itaú", "Bradesco, Inter e Itaú". */
    private fun listed(names: List<String>): String =
        if (names.size > 1) "${names.dropLast(1).joinToString(", ")} e ${names.last()}" else names.firstOrNull().orEmpty()

    /** Names a sentence calls "a": the rest of the banks are "o" (shared/text.ts). */
    private val SHE = Regex("""^(?:caixa|xp)\b""", RegexOption.IGNORE_CASE)

    private fun article(name: String) = if (SHE.containsMatchIn(name)) "a" else "o"

    /**
     * Banks Meu Pluggy stopped reading, on their card over Para lançar: which and since when, then
     * what is missing because of it. Word for word with the site (web/format.ts stalledTitle).
     */
    fun stalledTitle(stalled: List<StalledBank>): String {
        val names = capitalize(listed(stalled.map { "${article(it.label)} ${it.label}" }))
        return if (stalled.size == 1) "$names não atualiza desde ${shortDate(stalled[0].since)}" else "$names não atualizam"
    }

    fun stalledText(stalled: List<StalledBank>): String {
        val missing = "O que você gastou depois disso ainda não aparece em Para lançar."
        return if (stalled.size == 1) missing else "${listed(stalled.map { "${it.label} desde ${shortDate(it.since)}" })}. $missing"
    }

    /**
     * On a closed day, the planned lines the bank does not show yet: "Aulas Inglês (R$ 199,00, 29
     * out) ainda não aparece no banco." Word for word with the site (web/format.ts waitingText).
     */
    fun waitingText(waiting: List<SaldoWaiting>): String {
        val list = listed(waiting.map { "${it.description} (${money(it.amount)}, ${shortDate(it.date)})" })
        return "$list ainda não ${if (waiting.size > 1) "aparecem" else "aparece"} no banco."
    }

    /** Under a bill's new total that no purchase explains: "R$ 1.637,81 acima do valor da planilha" (web/format.ts billGap). */
    fun billGap(change: Long): String = "${money(abs(change))} ${if (change < 0) "abaixo" else "acima"} do valor da planilha"

    /** The question such a bill asks before Lançar: "No app do Itaú, a fatura é R$ 2.000,00?" (web/format.ts billQuestion). */
    fun billQuestion(ask: BillAsk): String = "No ${ask.app}, a ${ask.bill} é ${money(ask.amount)}?"

    /** Outro valor, when the bill has a payback: where it goes, and what already came back (web/format.ts paybackFollows). */
    fun paybackFollows(ahead: Long): String =
        "Como o cartão é de outra pessoa, o reembolso vai para o mesmo valor" +
            if (ahead > 0) ", menos ${money(ahead)} que já voltou." else "."

    /**
     * What the owner told Mia, in quotes. With the values hidden, null: a value said in words
     * ("cento e vinte reais") has no digits to cover (web/format.ts saidText).
     */
    fun saidText(said: String): String? = if (hidden) null else "“$said”"

    /** What Lançar says, with the value it launches: "Lançar R$ 42,50". Hidden, only the word (web/format.ts goText). */
    fun goText(text: String, amount: Long?): String = if (amount == null || hidden) text else "$text ${money(amount)}"

    /** Under Para lançar: "Bancos lidos às 06:00", or with the day when it was not today (web/format.ts banksRead). */
    fun banksRead(iso: String?, today: String): String {
        val at = iso?.let(::readAtText).orEmpty()
        return when {
            at.isEmpty() -> "Bancos ainda não lidos"
            at.startsWith("${shortDate(today)}, ") -> "Bancos lidos às ${at.substringAfter(", ")}"
            else -> "Bancos lidos em $at"
        }
    }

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

    /** What a toast is about: "Lançado: Sorveteria, R$ 23,50" → "Sorveteria, R$ 23,50". */
    private fun toastSubject(said: String) =
        Regex("""^(?:Lançado|Ignorado|Não desfez): (.+)$""").find(said)?.groupValues?.get(1)

    /** Desfazer on the toast says what came back: "Lançado: Sorveteria, R$ 23,50" → "Desfeito: Sorveteria, R$ 23,50". */
    fun undoneText(said: String): String = toastSubject(said)?.let { "Desfeito: $it" } ?: "Desfeito"

    /** The same when it failed and only gets to say so after another launch: which one it was. */
    fun notUndoneText(said: String): String = toastSubject(said)?.let { "Não desfez: $it" } ?: "Não desfez"

    /** On a launch another one came after in the same cell: "Desfaça antes: Sorveteria, R$ 23,50". */
    fun undoFirstText(title: String, amount: Long): String = "Desfaça antes: $title, ${money(amount)}"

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
