package dev.johnlaff.neko.data

import dev.johnlaff.neko.data.VoucherCard.Move
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test

/** The words of a statement on Alelo's site, as raw/alelo.js brings them, with invented numbers. */
class AleloTest {
    private fun page(
        name: String = "Alelo Refeição",
        balance: String = "R$ 802,00",
        daily: String = "Gasto diário sugerido\nR$ 32,08",
        latest: String = "30/09/2026 - R$ 880,00",
        next: String = "30/10/2026",
        moves: String = "PADARIA AURORA\n05/10/2026\n- R$ 18,50\nSeu Benefício Caiu\n30/09/2026\nR$ 1.880,00",
    ) = "•••• •••• •••• 2222\n$name\nSaldo disponível\n$balance\n$daily\nÚltimo benefício\n$latest\nPróximo benefício\n$next\nExtrato\nÚltimos 4 meses\n$moves\nVer mais"

    @Test fun readsACardWithItsStatement() {
        assertEquals(
            VoucherCard(
                "refeicao", "2222", 802_00, 32_08, "2026-09-30", "2026-10-30",
                listOf(Move("2026-10-05", "PADARIA AURORA", -18_50), Move("2026-09-30", "Seu Benefício Caiu", 1_880_00)),
            ),
            aleloCard(page()),
        )
        val groceries = aleloCard(page(name = "ALELO ALIMENTAÇÃO", balance = "R$\u00A00,00", daily = "", latest = "-", next = "A confirmar", moves = ""))
        assertEquals(VoucherCard("alimentacao", "2222", 0, null, null, null, emptyList()), groceries)
    }

    /** Never a guess: with a piece missing or out of its place, there is no reading. */
    @Test fun aStatementNotWholeSaysNothing() {
        listOf(
            "",
            "Carregando...",
            page(name = "Alelo Combustível"),
            page(balance = "R$ ••••"),
            page(balance = "- R$ 10,00"),
            page(moves = "PADARIA AURORA\n05/10/2026"),
            page(moves = "PADARIA AURORA\n31/02/2026\n- R$ 18,50"),
            page(moves = "PADARIA AURORA\n05/10/2026\n- R$ ••••"),
            // A movement with no day, and a number no card has.
            page(moves = "PADARIA AURORA\n05/10/2026\n- R$ 18,50\nCANTINA\n- R$ 5,00"),
            page(balance = "R$ 99999999999999999999,00"),
            page().replace("•••• •••• •••• 2222", "Cartão"),
            page().substringBefore("Próximo"),
        ).forEach { assertThrows(it, IllegalStateException::class.java) { aleloCard(it) } }
    }

    /** The day and the amount are the site's; only the store has no name. */
    @Test fun aMovementWithNoStoreIsStillOne() {
        val moves = "05/10/2026\n- R$ 18,50\nCANTINA\n04/10/2026\n- R$ 5,00\n03/10/2026\nR$ 7,00"
        assertEquals(
            listOf(Move("2026-10-05", "Compra", -18_50), Move("2026-10-04", "CANTINA", -5_00), Move("2026-10-03", "Crédito", 7_00)),
            aleloCard(page(moves = moves)).moves,
        )
    }

    /** What the owner copies when it fails shows the shape of the page, and nothing it says. */
    @Test fun whatIsWrongIsSaidWithNothingOfTheCard() {
        val why = assertThrows(IllegalStateException::class.java) { aleloCard(page(moves = "PADARIA AURORA\n05/10/2026\n- R$ 18,50\nCANTINA\n- R$ 5,00")) }.message.orEmpty()
        assertEquals("no day: - x$ 99,99 / xxxxxxx / - x$ 9,99 / xxx xxxx", why)
        assertFalse(why, Regex("[A-Z0-8]").containsMatchIn(why))
    }
}
