package dev.johnlaff.neko.data

import java.time.LocalDate

/** What the owner's statement on Livelo's own site says of their points, and all Neko takes from it. */
data class PointsReading(
    val balance: Long,
    /** Null when Livelo says there is nothing to expire. */
    val expiring: Expiring?,
) {
    /** How many points expire, the first day some do (`2027-01-31`), and each day when the list was read too. */
    data class Expiring(val points: Long, val date: String, val dates: List<Lapse>? = null)

    /** A day, and how many points expire on it. */
    data class Lapse(val date: String, val points: Long)
}

/** A reading on its way to Neko: the same [id] each time it is sent, and how many seconds ago it was made. */
data class SentReading(val read: PointsReading, val id: String, val ago: Long)

private const val NUMBER = """(\d{1,3}(?:\.\d{3})+|\d+)"""
private const val DAY = """(\d{2})/(\d{2})/(\d{4})"""
private val COUNT = Regex("""$NUMBER(?: (?:pontos?|pts))?""")
private val FROM = Regex("""A partir de $DAY""", RegexOption.IGNORE_CASE)
private val ROW = Regex("""\D*$DAY\D+$NUMBER\D*""")

private fun numberOf(said: String) = said.replace(".", "").toLongOrNull()

/** `31/01/2027` as `2027-01-31`; null when there is no such day. */
private fun dayOf(day: String, month: String, year: String) =
    runCatching { LocalDate.of(year.toInt(), month.toInt(), day.toInt()).toString() }.getOrNull()

/**
 * Reads the top of that page, one thing a line: "Total de pontos", the balance, when it was updated,
 * "Pontos a expirar", how many, "A partir de 31/01/2027". Null while any of it is missing, and with a
 * balance of 0, which is how the page looks before it loads.
 */
internal fun liveloReading(page: String): PointsReading? {
    val lines = page.lines().map { it.trim() }.filter { it.isNotEmpty() }
    fun after(label: String) = lines.dropWhile { !it.equals(label, ignoreCase = true) }.drop(1)
    fun count(line: String?) = line?.let(COUNT::matchEntire)?.groupValues?.get(1)?.let(::numberOf)
    val balance = count(after("Total de pontos").firstOrNull())?.takeIf { it > 0 } ?: return null
    val expiring = after("Pontos a expirar")
    val points = count(expiring.firstOrNull()) ?: return null
    if (points == 0L) return PointsReading(balance, null)
    val (day, month, year) = expiring.getOrNull(1)?.let(FROM::matchEntire)?.destructured ?: return null
    return PointsReading(balance, PointsReading.Expiring(points, dayOf(day, month, year) ?: return null))
}

/** The days of that page's "Ver detalhes" (res/raw/livelo.js), one a line: `31/01/2027 - 1.200`. Null when one is not that. */
internal fun liveloLapses(rows: String): List<PointsReading.Lapse>? = rows.lines().map { row ->
    val (day, month, year, points) = ROW.matchEntire(row)?.destructured ?: return null
    PointsReading.Lapse(dayOf(day, month, year) ?: return null, numberOf(points) ?: return null)
}

/** With each day of the list, once; as it was when they do not make its sum from its first day on. */
internal fun PointsReading.Expiring.with(rows: List<PointsReading.Lapse>): PointsReading.Expiring {
    val dates = rows.groupBy { it.date }.map { (day, of) -> PointsReading.Lapse(day, of.sumOf { it.points }) }
        .filter { it.points > 0 }.sortedBy { it.date }
    return if (dates.firstOrNull()?.date == date && dates.sumOf { it.points } == points) copy(dates = dates) else this
}
