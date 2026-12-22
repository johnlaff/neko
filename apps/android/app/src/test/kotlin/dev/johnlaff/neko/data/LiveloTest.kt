package dev.johnlaff.neko.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The top of Livelo's statement, with invented numbers. */
class LiveloTest {
    private fun page(balance: String, points: String, from: String = "A partir de 31/01/2027") =
        "Total de pontos\n\n$balance\n\nAtualizado em 05/10/2026, às 08:20\n\nPontos a expirar\n\n$points\n\n$from\n\nVer detalhes"

    @Test fun readsTheBalanceAndWhatExpires() {
        assertEquals(PointsReading(48_250, PointsReading.Expiring(1_200, "2027-01-31")), liveloReading(page("48.250", "1.200")))
        assertEquals(PointsReading(1_048_250, PointsReading.Expiring(9, "2027-01-31")), liveloReading(page("1.048.250 pontos", "9 pts")))
    }

    @Test fun nothingToExpireIsAnAnswerToo() {
        assertEquals(PointsReading(48_250, null), liveloReading(page("48.250", "0", from = "")))
    }

    /** Never a guess: with a piece missing or out of its place, there is no reading. */
    @Test fun aPageNotWholeSaysNothing() {
        listOf(
            "",
            "Preparando...",
            page("0", "0"),
            page("••••", "1.200"),
            page("48.250", "•••"),
            page("48.25", "1.200"),
            page("48.250", "1.200", from = ""),
            page("48.250", "1.200", from = "A partir de 31/02/2027"),
            "Total de pontos\n48.250\nAtualizado em 05/10/2026, às 08:20",
        ).forEach { assertNull(it, liveloReading(it)) }
    }
}
