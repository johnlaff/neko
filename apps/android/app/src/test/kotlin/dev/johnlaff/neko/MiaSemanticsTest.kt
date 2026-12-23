package dev.johnlaff.neko

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import dev.johnlaff.neko.data.Mia2Ask
import dev.johnlaff.neko.data.Mia2Grafico
import dev.johnlaff.neko.data.Mia2Limite
import dev.johnlaff.neko.data.Mia2Line
import dev.johnlaff.neko.data.Mia2Serie
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.Mia2Chat
import dev.johnlaff.neko.ui.Mia2Desenho
import dev.johnlaff.neko.ui.Mia2Screen
import dev.johnlaff.neko.ui.Mia2Texto
import dev.johnlaff.neko.ui.Mia2Turno
import dev.johnlaff.neko.ui.MiaTalks
import dev.johnlaff.neko.ui.NekoTheme
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What a screen reader hears in Mia's conversation and pages, and where the focus and the reading go next (as on the site). */
@RunWith(RobolectricTestRunner::class)
@org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
@Config(application = android.app.Application::class, qualifiers = "w400dp-h800dp")
class MiaSemanticsTest {
    @get:Rule val compose = createComposeRule()

    @After fun show() {
        Format.hidden = false
    }

    private val chart = Mia2Grafico(
        titulo = "Entradas e Saídas", tipo = "linhas", rotulos = listOf("jun", "jul"),
        series = listOf(Mia2Serie("Entradas", listOf(5000.0, 5200.0)), Mia2Serie("Saídas", listOf(4100.5, 4300.0))),
    )

    private fun mia(chat: Mia2Chat, talk: Fakes.Mia2Fake = Fakes.mia2Talk) = compose.setContent {
        NekoTheme { Mia2Screen(Fakes.mia2On, talk, chat, rememberCoroutineScope(), onBack = {}, onScreen = {}) }
    }

    @Test fun aRowOfTheTableSaysWhoseEachValueIs() {
        val chat = Mia2Chat().apply { turns = listOf(Mia2Turno(1, "Como foi?", listOf(Mia2Desenho("g", chart)))) }
        mia(chat)
        compose.onNodeWithText("Ver em tabela").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Jun: Entradas R\$\u00a05.000,00, Saídas R\$\u00a04.100,50").assertExists()
        Format.hidden = true
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Jun: Entradas R\$\u00a05.000,00, Saídas R\$\u00a04.100,50").assertDoesNotExist()
    }

    @Test fun pointsHideWithTheValuesAndNeverShowTheirNumberAlone() {
        val texto = "São **48.250 pontos**, e 3.100 pontos vencem em abril."
        val ok = dev.johnlaff.neko.data.Mia2Valor(true, "faturas")
        // Checked, stopped before the check, and still coming at reading pace.
        val checked = Mia2Turno(1, "Quantos pontos?", listOf(Mia2Texto("m1", texto, mapOf("48.250 pontos" to ok, "3.100 pontos" to ok))))
        val stopped = Mia2Turno(2, "E agora?", listOf(Mia2Texto("m2", texto, null)), "parou")
        val coming = Mia2Turno(3, "E depois?", listOf(Mia2Texto("m3", texto, null)))
        val chat = Mia2Chat().apply { turns = listOf(checked, stopped, coming) }
        Format.hidden = true
        mia(chat)
        compose.onAllNodes(hasText("48.250", substring = true)).assertCountEquals(0)
        compose.onAllNodes(hasText("3.100", substring = true)).assertCountEquals(0)
        compose.onAllNodes(hasText("•••• pontos", substring = true)).assertCountEquals(3)
        Format.hidden = false
        compose.waitForIdle()
        compose.onAllNodes(hasText("48.250", substring = true)).assertCountEquals(3)
    }

    @Test fun pointsStillComingHideBeforeTheirWordIsShown() {
        val turn = Mia2Turno(1, "Quantos pontos?", listOf(Mia2Texto("m1", "Na Livelo você tem **48.250 pontos** hoje. Desses, 80 vencem em abril.", null)))
        val chat = Mia2Chat().apply { turns = listOf(turn); pending = 1 }
        Format.hidden = true
        compose.mainClock.autoAdvance = false
        mia(chat)
        repeat(60) {
            compose.mainClock.advanceTimeByFrame()
            // Unmerged: a text still coming is not read aloud, but it is on the screen.
            compose.onAllNodes(hasText("48", substring = true), useUnmergedTree = true).assertCountEquals(0)
        }
        compose.onAllNodes(hasText("•••• pontos", substring = true), useUnmergedTree = true).assertCountEquals(1)
    }

    @Test fun hiddenValuesHideInTheNamesOfAChartToo() {
        Format.hidden = true
        val named = Mia2Grafico(
            titulo = "Contra R\$ 3.500,00", tipo = "barras", rotulos = listOf("até R\$ 10,00"),
            series = listOf(Mia2Serie("Com R\$ 100,00", listOf(3200.0)), Mia2Serie("Com R\$ 200,00", listOf(3900.0))),
            nota = "Menos R\$ 50,00", limite = Mia2Limite("Meta de R\$ 3.600,00", 3600.0),
        )
        val chat = Mia2Chat().apply { turns = listOf(Mia2Turno(1, "Como foi?", listOf(Mia2Desenho("g", named)))) }
        mia(chat)
        compose.onNodeWithText("Ver em tabela").performScrollTo().performClick()
        compose.onNodeWithText("Meta de", substring = true).assertExists()
        for (money in listOf("3.500", "3.600", "100,00", "200,00", "50,00", "10,00")) {
            compose.onAllNodes(hasText(money, substring = true)).assertCountEquals(0)
            compose.onAllNodes(hasContentDescription(money, substring = true)).assertCountEquals(0)
        }
    }

    @Test fun stoppedAfterHerChartItsNumbersStillOpenInATable() {
        val chat = Mia2Chat().apply { turns = listOf(Mia2Turno(1, "Como foi?", listOf(Mia2Desenho("g", chart)), "parou")) }
        mia(chat)
        compose.onNodeWithText("Ver em tabela").performScrollTo().performClick()
        assertTrue(1 in chat.tables)
    }

    @Test fun cancellingADeletionGivesTheFocusBackAndDeletingGivesItToThePagesName() {
        val chat = Mia2Chat()
        compose.setContent { NekoTheme { MiaTalks(chat, Fakes.mia2Talk, {}, {}, today = "2026-10-05") } }
        val title = Fakes.mia2Telas.talks.conversas.first().titulo
        val row = hasText(title)
        fun ask() {
            val actions = compose.onNode(row).fetchSemanticsNode().config[androidx.compose.ui.semantics.SemanticsActions.CustomActions]
            compose.runOnIdle { actions.single().action() }
        }
        ask()
        // Which one: the row that said it gave its place to the question.
        compose.onNode(hasText("Apagar esta conversa?") and hasText(title)).assertIsDisplayed()
        compose.onNodeWithText("Cancelar").performClick()
        compose.onNode(row).assertIsFocused()
        ask()
        compose.onNodeWithText("Apagar").performClick()
        compose.waitForIdle()
        compose.onNode(row).assertDoesNotExist()
        compose.onNodeWithText("Conversas").assertIsFocused()
    }

    @Test fun comingBackToAConversationIsWhereItWasLeft() {
        val chat = Mia2Chat().apply {
            turns = (1..8).map { Mia2Turno(it, "Pergunta $it", listOf(Mia2Texto("t$it", "Resposta $it. ".repeat(40), valores = emptyMap()))) }
            at = 5 to 0
        }
        var open by mutableStateOf(true)
        compose.setContent { NekoTheme { if (open) Mia2Screen(Fakes.mia2On, Fakes.mia2Talk, chat, rememberCoroutineScope(), onBack = {}, onScreen = {}) } }
        compose.onNodeWithText("Pergunta 6").assertIsDisplayed()
        open = false
        compose.waitForIdle()
        assertEquals(5, chat.at.first)
        open = true
        compose.onNodeWithText("Pergunta 6").assertIsDisplayed()
    }

    @Test fun aLongQuestionGrowsTheFieldAndTheKeyboardSendsIt() {
        val asked = mutableListOf<String>()
        val talk = object : Fakes.Mia2Fake() {
            override fun ask(ask: Mia2Ask): Flow<Mia2Line> = emptyFlow<Mia2Line>().also { asked += ask.pergunta }
        }
        mia(Mia2Chat(), talk)
        val field = compose.onNode(hasSetTextAction() and hasContentDescription("Pergunta para a Mia"))
        val one = field.fetchSemanticsNode().size.height
        val long = "Posso comprar uma geladeira de R\$ 3.000 no Pix ou em 5x no cartão, sem passar do teto?"
        field.performTextInput(long)
        compose.waitForIdle()
        assertTrue(field.fetchSemanticsNode().size.height > one)
        field.performImeAction()
        compose.waitForIdle()
        assertEquals(listOf(long), asked)
    }
}
