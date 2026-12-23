package dev.johnlaff.neko

import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHasNoClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import dev.johnlaff.neko.data.InvoiceRow
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.ParcelSide
import dev.johnlaff.neko.data.PointsCredit
import dev.johnlaff.neko.data.PointsExpiry
import dev.johnlaff.neko.data.VouchersView
import dev.johnlaff.neko.data.SubscriptionMark
import dev.johnlaff.neko.ui.FaturasActions
import dev.johnlaff.neko.ui.FaturasScreen
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.ScreenState
import java.io.File
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Faturas' pages: each one's way back, what a review sends, and no amount left when values are hidden. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-xhdpi", application = android.app.Application::class)
class FaturasPagesTest {
    @get:Rule val compose = createComposeRule()

    private val invoices = readJson(File("src/test/resources/invoices.json"), InvoicesView.serializer())

    @After fun showValues() {
        Format.hidden = false
    }

    private fun scrollTo(text: String) = compose.onNode(hasScrollToIndexAction()).performScrollToNode(hasText(text, substring = true))

    /** Each page goes back to the one that opened it: Parcelas opened from a card returns to that card. */
    @Test fun backGoesOnePageAtATime() {
        var back: OnBackPressedDispatcher? = null
        compose.setContent {
            back = LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
            NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11") }
        }
        compose.onNodeWithText("Saem da conta em novembro").assertIsDisplayed()
        compose.onNodeWithText("Cartão Azul").performClick()
        compose.onNodeWithText("Fatura de novembro · vence\u00A012\u00A0nov").assertExists()
        compose.onAllNodesWithText("Parcelas").onFirst().performClick()
        compose.onNodeWithText("em parcelas", substring = true).performClick()
        compose.onNodeWithText("Quando acabam").assertExists()
        // Android's own back, then the button on the page: the same step.
        compose.runOnUiThread { back!!.onBackPressed() }
        compose.onNodeWithText("Compras no banco").assertExists()
        compose.onNodeWithContentDescription("Voltar").performClick()
        compose.onNodeWithText("Saem da conta em novembro").assertIsDisplayed()
    }

    /** Buttons and swipes send the same marks, the screen is read again once, and the tabs come back at its end. */
    @Test fun aReviewSendsEachDecisionOnce() {
        val sent = mutableListOf<Pair<String, SubscriptionMark>>()
        var reviewed = 0
        val reviewing = mutableListOf<Boolean>()
        val actions = FaturasActions(
            review = { key, mark, after -> sent += key to mark; after(true) },
            reviewed = { reviewed++ },
        )
        compose.setContent {
            NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, actions = actions, startPage = "revisar", onReview = { reviewing += it }) }
        }
        val open = invoices.subscriptions!!.items.filter { !it.cancel && !it.kept }
        assertEquals(5, open.size)
        compose.onNodeWithText("1 de 5").assertExists()
        compose.onNodeWithText("Vou cancelar").performClick()
        compose.onNodeWithText("Manter").performClick()
        val card = { n: Int -> compose.onNode(hasContentDescription("$n de 5", substring = true)) }
        card(3).performTouchInput { swipeLeft(startX = 300f, endX = -300f) }
        card(4).performTouchInput { swipeRight(startX = 0f, endX = 700f) }
        compose.onNodeWithText("Pular esta").performClick()
        compose.waitForIdle()
        assertEquals(
            open.take(4).map { it.key }.zip(listOf(SubscriptionMark.Cancel, SubscriptionMark.Keep, SubscriptionMark.Cancel, SubscriptionMark.Keep)),
            sent,
        )
        compose.onNodeWithText("Pronto").assertExists()
        assertEquals(1, reviewed)
        // The month's total still is the one from before the marks: not said until it is read again.
        compose.onNodeWithText("Com todas as marcadas", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Voltar para Assinaturas").performClick()
        compose.onNodeWithText("Por mês, nos seus cartões").assertExists()
        assertEquals(listOf(true, false), reviewing)
        assertEquals(1, reviewed)
    }

    /** The screen is read again only when the last decision has arrived, and left early it is read too. */
    @Test fun aReviewReadsAfterItsDecisionsArrive() {
        val answers = mutableListOf<(Boolean) -> Unit>()
        var reviewed = 0
        val actions = FaturasActions(review = { _, _, after -> answers += after }, reviewed = { reviewed++ })
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, actions = actions, startPage = "revisar") } }
        repeat(2) { compose.onNodeWithText("Manter").performClick() }
        compose.onNodeWithContentDescription("Voltar").performClick()
        compose.onNodeWithText("Por mês, nos seus cartões").assertExists()
        assertEquals(0, reviewed)
        compose.runOnUiThread { answers[0](true) }
        assertEquals(0, reviewed)
        compose.runOnUiThread { answers[1](true) }
        assertEquals(1, reviewed)
    }

    /** What did not save is named at the end, and trying again sends only that. */
    @Test fun aReviewNamesWhatDidNotSave() {
        val sent = mutableListOf<String>()
        var fails = true
        val actions = FaturasActions(review = { key, _, after -> sent += key; after(!fails) })
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, actions = actions, startPage = "revisar") } }
        compose.onNodeWithText("Manter").performClick()
        repeat(4) { compose.onNodeWithText("Pular esta").performClick() }
        compose.onNodeWithText("Não salvou: Curso de Idiomas.").assertExists()
        fails = false
        compose.onNodeWithText("Tentar de novo").performClick()
        compose.onNodeWithText("Não salvou: Curso de Idiomas.").assertDoesNotExist()
        assertEquals(2, sent.size)
        assertEquals(1, sent.distinct().size)
    }

    /** The balance, a partner's month one credit at a time, and back to the row that opened it. */
    @Test fun pointsOpenFromTheirRowAndSayEachRide() {
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}) } }
        scrollTo("Pontos Livelo")
        compose.onNodeWithText("48.250 pontos").performClick()
        compose.onNode(hasContentDescription("48.250 pontos")).assertExists()
        compose.onNodeWithText("Entraram 1.711 · saíram 2.000").assertExists()
        compose.onNodeWithText("3 viagens, até 5 out").performClick()
        compose.onNodeWithText("3 viagens em outubro").assertExists()
        listOf("Hoje" to "+6", "Sábado, 3 out" to "+7", "Quinta, 1 out" to "+4").forEach { (day, points) ->
            compose.onNode(hasText(day) and hasText(points)).assertExists()
        }
    }

    /** What expires: said on its card, and in Faturas in the balance's place once it is close. */
    @Test fun pointsAboutToExpireSaySoInFaturasToo() {
        var expiry by mutableStateOf(invoices.points!!.expiry)
        var page by mutableStateOf<String?>("pontos")
        compose.setContent {
            androidx.compose.runtime.key(page) {
                NekoTheme { FaturasScreen(ScreenState(invoices.copy(points = invoices.points!!.copy(expiry = expiry))), {}, {}, startPage = page) }
            }
        }
        compose.onNode(hasText("Vencem em janeiro") and hasText("1.200") and hasText("Dia 31 · lido em 2 out")).assertExists()
        expiry = null
        compose.onNodeWithText("Quando os pontos vencem").assertExists()
        compose.onNodeWithText("Ver na Livelo").assertExists()
        expiry = PointsExpiry(1_200, "Vencem em 31 out", "Faltam 26 dias · lido em 2 out", soon = true, from = "em 31 out")
        page = null
        scrollTo("Pontos Livelo")
        compose.onNodeWithText("1.200 pontos vencem em 31 out").assertExists()
    }

    /** The year of what expires: a month a line, its days a tap away, and the way to read it again. */
    @Test fun whatExpiresOpensMonthByMonth() {
        var expiry by mutableStateOf(invoices.points!!.expiry)
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices.copy(points = invoices.points!!.copy(expiry = expiry))), {}, {}, startPage = "pontos") } }
        compose.onNodeWithText("Vencem em janeiro").performClick()
        compose.onNode(hasText("Pontos a vencer")).assertExists()
        compose.onNodeWithText("14.799").assertExists()
        // One day in the month: it is all on the line, and nothing opens.
        compose.onNode(hasText("Janeiro") and hasText("Dia 31") and hasText("1.200")).assertHasNoClickAction()
        val february = compose.onNode(hasText("Fevereiro") and hasText("3 datas, de 2 a 14"))
        february.assert(hasStateDescription("Fechado")).performClick()
        february.assert(hasStateDescription("Aberto"))
        compose.onNode(hasText("14 fev") and hasText("1.640")).assertExists()
        compose.onNodeWithText("Atualizar na Livelo").performScrollTo().performClick()
        compose.onNodeWithText("Entrar na Livelo").assertExists()
        compose.onNodeWithText("Pontos a vencer").assertDoesNotExist()
        compose.onNodeWithText("Fechar").performClick()
        // With the sum alone there is no year to open: the row reads it again.
        expiry = PointsExpiry(1_200, "Vencem a partir de 31 jan", "Soma de 12 meses · lido na Livelo em 2 out")
        compose.onNodeWithText("Vencem a partir de 31 jan").performClick()
        compose.onNodeWithText("Entrar na Livelo").assertExists()
    }

    /** The two newest months are whole; the ones before take a line each, and open under it. */
    @Test fun olderMonthsOpenUnderTheirLine() {
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pontos") } }
        scrollTo("Um ano de histórico, desde novembro de 2025.")
        compose.onNode(hasText("Agosto") and hasText("+1.803")).assert(hasStateDescription("Fechado"))
        compose.onNodeWithText("Troca na Amazon").assertDoesNotExist()
        compose.onNode(hasText("Junho") and hasText("−1.351") and hasText("Saíram 3.000")).performScrollTo().performClick()
        compose.onNodeWithText("Troca na Amazon").assertExists()
        compose.onNode(hasText("Uber") and hasText("6 viagens")).performScrollTo().performClick()
        compose.onNodeWithText("6 viagens em junho").assertExists()
    }

    /** A ride that arrives while its partner's month is open enters the row and the sheet. */
    @Test fun anOpenMonthFollowsTheNextReading() {
        var view by mutableStateOf(invoices)
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(view), {}, {}, startPage = "pontos") } }
        compose.onNodeWithText("3 viagens, até 5 out").performClick()
        val points = invoices.points!!
        val october = points.months.first()
        val uber = october.rows.single()
        val more = uber.copy(points = 25, detail = uber.detail!!.copy(note = "4 viagens em outubro", each = listOf(PointsCredit("2026-10-05", 8)) + uber.detail!!.each))
        view = invoices.copy(points = points.copy(months = listOf(october.copy(rows = listOf(more))) + points.months.drop(1)))
        compose.onNodeWithText("4 viagens em outubro").assertExists()
        compose.onNodeWithText("+8").assertExists()
    }

    /** From before the points reached the Worker: no row, and the page says when they come. */
    @Test fun noPointsNoRow() {
        var page by mutableStateOf<String?>(null)
        compose.setContent {
            androidx.compose.runtime.key(page) { NekoTheme { FaturasScreen(ScreenState(invoices.copy(points = null)), {}, {}, startPage = page) } }
        }
        scrollTo("Assinaturas")
        compose.onNodeWithText("Pontos Livelo").assertDoesNotExist()
        page = "pontos"
        compose.onNodeWithText("Sem pontos para mostrar agora. Eles vêm dos e-mails da Livelo.").assertExists()
    }

    /** Each card's balance, the next benefit, and the statement of the two or of one. */
    @Test fun aleloOpensFromItsRowAndShowsEachCardsStatement() {
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}) } }
        scrollTo("Alelo")
        compose.onNodeWithText("VR\u00A0R$\u00A0802,00 · VA\u00A0R$\u00A0470,55").performClick()
        compose.onNode(hasText("Refeição") and hasText("R$\u00A0802,00")).assertExists()
        compose.onNode(hasText("Próximo benefício em 30 out") and hasText("Data que a Alelo prevê · último em 30 set")).assertExists()
        compose.onNodeWithText("R$\u00A032,08 por dia na Refeição").assertExists()
        scrollTo("Outubro")
        compose.onNodeWithText("Saíram R$\u00A0363,60").assertExists()
        compose.onNode(hasText("Hortifruti Central") and hasText("−R$\u00A047,90") and hasText("4 out · Alimentação")).assertExists()
        compose.onNode(hasText("Refeição") and isSelectable()).performClick()
        compose.onNodeWithText("Saíram R$\u00A0101,40").assertExists()
        compose.onNodeWithText("Hortifruti Central").assertDoesNotExist()
    }

    /** The older months take a line each, and a reading that leaves one card leaves nothing filtered. */
    @Test fun aleloFoldsTheOlderMonthsAndForgetsAFilterThatIsGone() {
        var vouchers by mutableStateOf(invoices.vouchers!!)
        var page by mutableStateOf<String?>("alelo")
        compose.setContent {
            androidx.compose.runtime.key(page) { NekoTheme { FaturasScreen(ScreenState(invoices.copy(vouchers = vouchers)), {}, {}, startPage = page) } }
        }
        scrollTo("Agosto")
        compose.onNodeWithText("62,10", substring = true).assertDoesNotExist()
        compose.onNode(hasText("Agosto") and hasText("Entraram R$\u00A01.500,00 · saíram R$\u00A0118,00")).performClick()
        scrollTo("15 ago · Alimentação")
        compose.onNode(hasScrollToIndexAction()).performScrollToNode(isSelectable())
        compose.onNode(hasText("Alimentação") and isSelectable()).performClick()
        compose.onNodeWithText("Padaria Aurora").assertDoesNotExist()
        vouchers = vouchers.copy(cards = vouchers.cards.take(1), late = "lido em 28 set")
        compose.onNode(hasText("Alimentação") and isSelectable()).assertDoesNotExist()
        compose.onNodeWithText("Padaria Aurora").assertExists()
        page = null
        scrollTo("Alelo")
        compose.onNodeWithText("VR\u00A0R$\u00A0802,00 · lido em 28 set").assertExists()
    }

    /** Before the first reading the page leads to it; from before the Worker had it, there is no row. */
    @Test fun aleloBeforeTheFirstReading() {
        var vouchers by mutableStateOf<VouchersView?>(VouchersView())
        var page by mutableStateOf<String?>("alelo")
        compose.setContent {
            androidx.compose.runtime.key(page) { NekoTheme { FaturasScreen(ScreenState(invoices.copy(vouchers = vouchers)), {}, {}, startPage = page) } }
        }
        compose.onNodeWithText("Ver na Alelo").assertExists()
        vouchers = null
        compose.onNodeWithText("Sem VR e VA para mostrar agora. A última leitura continua guardada.").assertExists()
        page = null
        scrollTo("Assinaturas")
        compose.onNodeWithText("Alelo").assertDoesNotExist()
    }

    /** Hidden, no page shows or says an amount: not a figure, a bar's words, a card nor a button's name. */
    @Test fun hiddenValuesStayHiddenOnEveryPage() {
        Format.hidden = true
        var page by mutableStateOf<String?>(null)
        compose.setContent {
            androidx.compose.runtime.key(page) {
                NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = page) }
            }
        }
        // An amount, or points: `48.250`, `+17`.
        val amount = Regex("""\d,\d{2}\b|\d\.\d{3}|[+−]\d""")
        listOf(null, "cartao:Cartão Azul", "pessoa:Bia", "parcelas", "assinaturas", "revisar", "alelo", "pontos", "vencem").forEach { p ->
            // What the page of points opens, with a month of it open.
            if (p == "vencem") listOf("Vencem em janeiro", "Fevereiro").forEach { compose.onAllNodesWithText(it).onFirst().performClick() } else page = p
            compose.waitForIdle()
            val said = compose.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes().flatMap { root ->
                fun all(n: androidx.compose.ui.semantics.SemanticsNode): List<androidx.compose.ui.semantics.SemanticsNode> = listOf(n) + n.children.flatMap(::all)
                all(root).flatMap { n ->
                    n.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } +
                        n.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty()
                }
            }
            assertTrue("$p has words", said.size > 3)
            if (p == "vencem") assertTrue("Pontos a vencer" in said)
            said.forEach { assertFalse("$p says $it", amount.containsMatchIn(it)) }
        }
    }

    /** A page whose subject is gone says so, with the way back still there. */
    @Test fun aPageThatIsGoneSaysSo() {
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "pessoa:Leo") } }
        compose.onNodeWithText("Nada de Leo nas faturas de outubro.").assertExists()
        compose.onNodeWithContentDescription("Voltar").performClick()
        scrollTo("Assinaturas")
        compose.onNodeWithText("Saem da conta em outubro").assertExists()
    }

    /** The Worker saves the marks all together: the next decision goes only when the last one arrived. */
    @Test fun aReviewSendsOneDecisionAtATime() {
        val answers = mutableListOf<(Boolean) -> Unit>()
        val actions = FaturasActions(review = { _, _, after -> answers += after })
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, actions = actions, startPage = "revisar") } }
        repeat(3) { compose.onNodeWithText("Manter").performClick() }
        assertEquals(1, answers.size)
        compose.runOnUiThread { answers[0](true) }
        assertEquals(2, answers.size)
        // One that does not arrive does not hold the others back.
        compose.runOnUiThread { answers[1](false) }
        assertEquals(3, answers.size)
    }

    /** "Você manteve todas." only when each one was kept: skipped or not saved, nothing was decided. */
    @Test fun aReviewNeverSaysAllWereKeptWhenOneWasSkipped() {
        var skip by mutableStateOf(true)
        compose.setContent { androidx.compose.runtime.key(skip) { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startPage = "revisar") } } }
        repeat(4) { compose.onNodeWithText("Manter").performClick() }
        compose.onNodeWithText("Pular esta").performClick()
        compose.onNodeWithText("Nenhuma marcada para cancelar.").assertExists()
        compose.onNodeWithText("Você manteve todas.").assertDoesNotExist()
        skip = false
        repeat(5) { compose.onNodeWithText("Manter").performClick() }
        compose.onNodeWithText("Você manteve todas.").assertExists()
    }

    /** The phone turned in the middle of a review: what was decided and what did not save are still known. */
    @Test fun aReviewKeepsItsDecisionsWhenThePhoneTurns() {
        val turn = StateRestorationTester(compose)
        var fails = false
        val actions = FaturasActions(review = { _, _, after -> after(!fails) })
        turn.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, actions = actions, startPage = "revisar") } }
        compose.onNodeWithText("Vou cancelar").performClick()
        fails = true
        compose.onNodeWithText("Manter").performClick()
        repeat(3) { compose.onNodeWithText("Pular esta").performClick() }
        turn.emulateSavedInstanceStateRestore()
        compose.onNodeWithText("1 assinatura marcada para cancelar.", substring = true).assertExists()
        compose.onNodeWithText("Não salvou: Assistente Virtual.").assertExists()
    }

    /** An open sheet survives the phone turning, a purchase's as a plan's. */
    @Test fun anOpenSheetStaysWhenThePhoneTurns() {
        val turn = StateRestorationTester(compose)
        turn.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "cartao:Cartão Azul") } }
        scrollTo("Loja de Móveis")
        compose.onNodeWithText("Loja de Móveis").performClick()
        compose.onNodeWithText("De quem é?").assertExists()
        turn.emulateSavedInstanceStateRestore()
        compose.onNodeWithText("De quem é?").assertExists()
        compose.onNodeWithText("Cartão Azul · parcela 3 de 6").assertExists()
    }

    /** With none left on the list, the ones taken out can still be put back, and there is nothing to review. */
    @Test fun theLastSubscriptionTakenOutCanBePutBack() {
        val subs = invoices.subscriptions!!
        val view = invoices.copy(subscriptions = subs.copy(items = emptyList(), hidden = subs.items.take(1), total = 0, toCancel = 0, undecided = 0))
        val back = mutableListOf<Pair<String, Boolean?>>()
        val actions = FaturasActions(subscription = { key, _, hidden, after -> back += key to hidden; after(true) })
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(view), {}, {}, actions = actions) } }
        scrollTo("Nenhuma na lista")
        compose.onNodeWithText("Nenhuma na lista").performClick()
        compose.onNodeWithText("Nenhuma assinatura na lista.").assertExists()
        compose.onNodeWithText("Revisar", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Não são assinaturas (1)").performClick()
        compose.onNodeWithText("Voltar para a lista").performClick()
        assertEquals(listOf<Pair<String, Boolean?>>(subs.items.first().key to false), back)
    }

    /** What opened a page takes the focus back when it closes, so TalkBack goes on from there. */
    @Test fun closingAPageReturnsToWhatOpenedIt() {
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11") } }
        scrollTo("1 compra")
        compose.onNodeWithText("Parcelas").performClick()
        compose.onNodeWithContentDescription("Voltar").performClick()
        compose.waitForIdle()
        compose.onNode(hasText("Parcelas") and isFocused()).assertExists()
    }

    /** Faturas' own tab again: back to the start, on the current month. */
    @Test fun tappingTheTabAgainGoesBackToTheStart() {
        var home by mutableStateOf(0)
        compose.setContent { NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = "parcelas", home = home) } }
        compose.onNodeWithText("Quando acabam").assertExists()
        home++
        compose.waitForIdle()
        compose.onNodeWithText("Saem da conta em outubro").assertIsDisplayed()
    }

    /** A copy the previous version kept lacks the newer fields: what it does have fills them in. */
    @Test fun aCopyFromAnOlderVersionStillReadsRight() {
        val json = Json { ignoreUnknownKeys = true }
        val row = json.decodeFromString<InvoiceRow>(
            """{"card":"Azul","due":"2026-11-12","closing":"2026-11-05","amount":1,"state":"open","bank":{"amount":1,"parcels":0,"gap":0}}""",
        )
        assertTrue(row.linked)
        val side = json.decodeFromString<ParcelSide>("""{"count":1,"now":100,"left":400,"last":"2027-02"}""")
        assertEquals(300L, side.after)
    }
}
