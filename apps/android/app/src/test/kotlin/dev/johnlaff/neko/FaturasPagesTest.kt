package dev.johnlaff.neko

import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.SubscriptionMark
import dev.johnlaff.neko.ui.FaturasActions
import dev.johnlaff.neko.ui.FaturasScreen
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.ScreenState
import java.io.File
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

    /** Hidden, no page shows or says an amount: not a figure, a bar's words, a card nor a button's name. */
    @Test fun hiddenValuesStayHiddenOnEveryPage() {
        Format.hidden = true
        var page by mutableStateOf<String?>(null)
        compose.setContent {
            androidx.compose.runtime.key(page) {
                NekoTheme { FaturasScreen(ScreenState(invoices), {}, {}, startMonth = "2026-11", startPage = page) }
            }
        }
        val amount = Regex("""\d,\d{2}\b""")
        listOf(null, "cartao:Cartão Azul", "pessoa:Bia", "parcelas", "assinaturas", "revisar").forEach { p ->
            page = p
            compose.waitForIdle()
            val said = compose.onAllNodes(isRoot(), useUnmergedTree = true).fetchSemanticsNodes().flatMap { root ->
                fun all(n: androidx.compose.ui.semantics.SemanticsNode): List<androidx.compose.ui.semantics.SemanticsNode> = listOf(n) + n.children.flatMap(::all)
                all(root).flatMap { n ->
                    n.config.getOrNull(SemanticsProperties.Text).orEmpty().map { it.text } +
                        n.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty()
                }
            }
            assertTrue("$p has words", said.size > 3)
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
}
