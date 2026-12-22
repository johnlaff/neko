package dev.johnlaff.neko.data

import java.time.LocalDate

/** What the owner's statement on Livelo's own site says of their points, and all Neko takes from it. */
data class PointsReading(
    val balance: Long,
    /** Null when Livelo says there is nothing to expire. */
    val expiring: Expiring?,
) {
    /** How many points expire, and the first day some do (`2027-01-31`). */
    data class Expiring(val points: Long, val date: String)
}

/** A reading on its way to Neko: the same [id] each time it is sent, and how many seconds ago it was made. */
data class SentReading(val read: PointsReading, val id: String, val ago: Long)

private val COUNT = Regex("""(\d{1,3}(?:\.\d{3})+|\d+)(?: (?:pontos?|pts))?""")
private val FROM = Regex("""A partir de (\d{2})/(\d{2})/(\d{4})""", RegexOption.IGNORE_CASE)

/**
 * Reads the top of that page, one thing a line: "Total de pontos", the balance, when it was updated,
 * "Pontos a expirar", how many, "A partir de 31/01/2027". Null while any of it is missing, and with a
 * balance of 0, which is how the page looks before it loads.
 */
internal fun liveloReading(page: String): PointsReading? {
    val lines = page.lines().map { it.trim() }.filter { it.isNotEmpty() }
    fun after(label: String) = lines.dropWhile { !it.equals(label, ignoreCase = true) }.drop(1)
    fun count(line: String?) = line?.let(COUNT::matchEntire)?.groupValues?.get(1)?.replace(".", "")?.toLongOrNull()
    val balance = count(after("Total de pontos").firstOrNull())?.takeIf { it > 0 } ?: return null
    val expiring = after("Pontos a expirar")
    val points = count(expiring.firstOrNull()) ?: return null
    if (points == 0L) return PointsReading(balance, null)
    val (day, month, year) = expiring.getOrNull(1)?.let(FROM::matchEntire)?.destructured ?: return null
    val date = runCatching { LocalDate.of(year.toInt(), month.toInt(), day.toInt()) }.getOrNull() ?: return null
    return PointsReading(balance, PointsReading.Expiring(points, date.toString()))
}
