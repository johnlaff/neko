package dev.johnlaff.neko.data

import java.time.LocalDate
import kotlinx.serialization.Serializable

/** One card of the owner's on Alelo's own site, and all Neko takes from its statement there. */
@Serializable
data class VoucherCard(
    /** `refeicao` or `alimentacao`. */
    val kind: String,
    val last4: String,
    /** Cents, as every amount here. */
    val balance: Long,
    /** What Alelo suggests spending a day; null when it suggests nothing. */
    val daily: Long?,
    /** The day the last benefit came in (`2026-09-30`). */
    val latest: String?,
    /** The day Alelo expects the next one; null while it has not said. */
    val next: String?,
    /** As far back as the site shows, newest first. */
    val moves: List<Move>,
) {
    /** A purchase takes from the card; a benefit or a refund adds to it. */
    @Serializable
    data class Move(val date: String, val who: String, val amount: Long)
}

/** A reading on its way to Neko: how many seconds ago it was made. */
data class SentVouchers(val cards: List<VoucherCard>, val ago: Long)

private val KIND = Regex("""(?:Alelo )?(Refeição|Alimentação)""", RegexOption.IGNORE_CASE)
private val NUMBER = Regex("""[•*]{4}\s*(\d{4})$""")
private val DAY = Regex("""(\d{2})/(\d{2})/(\d{4})""")
private val MONEY = Regex("""([-−–]?)\s*R\$\s*(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})""")

/** What the site calls the list and each period it can show. */
private val PERIOD = Regex("""Extrato|Exibindo:?|Últim[oa]s?(?: \d+)? (?:transações|dias|mês|meses)""", RegexOption.IGNORE_CASE)

/** The words of [lines] with every letter and number covered: what a page looks like, and nothing it says. */
private fun shape(lines: List<String>) = lines.joinToString(" / ") { it.take(40).replace(Regex("\\p{L}"), "x").replace(Regex("\\d"), "9") }

private fun cents(line: String?): Long? {
    val (sign, whole, part) = line?.let(MONEY::matchEntire)?.destructured ?: return null
    val amount = "${whole.replace(".", "")}$part".toLongOrNull() ?: return null
    return if (sign.isEmpty()) amount else -amount
}

private fun day(text: String?): String? {
    val (day, month, year) = text?.let(DAY::find)?.destructured ?: return null
    return runCatching { LocalDate.of(year.toInt(), month.toInt(), day.toInt()).toString() }.getOrNull()
}

/**
 * Reads the words of one statement, one thing a line: the card's number, "Alelo Refeição", "Saldo
 * disponível", the balance, "Gasto diário sugerido" on a meal card only, "Último benefício",
 * "Próximo benefício" ("A confirmar" before Alelo knows the day), then each movement: the store, the
 * day, the amount. When something is not where it should be, it throws an [IllegalStateException] that
 * says what, with nothing of the card's, instead of giving a number half read.
 */
internal fun aleloCard(statement: String): VoucherCard {
    val lines = statement.replace('\u00A0', ' ').lines().map { it.trim() }.filter { it.isNotEmpty() }
    fun after(label: String) = lines.indexOfLast { it.equals(label, ignoreCase = true) }.takeIf { it >= 0 }?.let { lines.getOrNull(it + 1) }
    val kind = when (lines.firstNotNullOfOrNull(KIND::matchEntire)?.groupValues?.get(1)?.lowercase()) {
        "refeição" -> "refeicao"
        "alimentação" -> "alimentacao"
        else -> error("no kind")
    }
    val last4 = lines.firstNotNullOfOrNull(NUMBER::find)?.groupValues?.get(1) ?: error("no number")
    val balance = cents(after("Saldo disponível"))?.takeIf { it >= 0 } ?: error("no balance")
    val next = after("Próximo benefício") ?: error("no next benefit")
    // Its value is a line, so the movements start two lines on, and every day there is a movement's.
    val rest = lines.drop(lines.indexOfLast { it.equals("Próximo benefício", ignoreCase = true) } + 2)
    fun around(i: Int) = shape(rest.subList(maxOf(i - 2, 0), minOf(i + 3, rest.size)))
    val moves = rest.indices.filter { DAY.matches(rest[it]) }.map { i ->
        val amount = cents(rest.getOrNull(i + 1)) ?: error("no amount: ${around(i)}")
        // With no store of its own, the line before is the amount of the movement above, or the period
        // over the first one. The day and the amount are still what they are.
        val who = rest.getOrNull(i - 1)?.takeUnless { l -> listOf(MONEY, DAY, PERIOD).any { it.matches(l) } }
        VoucherCard.Move(day(rest[i]) ?: error("no such day"), who ?: if (amount > 0) "Crédito" else "Compra", amount)
    }
    // An amount that is of no movement is one whose day did not come.
    rest.indices.find { MONEY.matches(rest[it]) && !DAY.matches(rest.getOrElse(it - 1) { "" }) }?.let { error("no day: ${around(it)}") }
    return VoucherCard(
        kind, last4, balance,
        daily = cents(after("Gasto diário sugerido"))?.takeIf { it > 0 },
        latest = day(after("Último benefício")),
        next = day(next),
        moves,
    )
}
