package dev.johnlaff.neko

import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import dev.johnlaff.neko.data.AjustesView
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.BankCard
import dev.johnlaff.neko.data.Person
import dev.johnlaff.neko.data.PersonSetting
import dev.johnlaff.neko.ui.AjustesActions
import dev.johnlaff.neko.ui.AjustesPlaces
import dev.johnlaff.neko.ui.NekoTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.performSemanticsAction
import dev.johnlaff.neko.ui.Launcher
import dev.johnlaff.neko.ui.RemindersSwitch
import kotlinx.coroutines.CompletableDeferred
import java.io.File
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Ajustes' pages: each one's way back, what a change sends, and that a failed one says so and goes back. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h1600dp-xhdpi", application = android.app.Application::class)
class AjustesPagesTest {
    @get:Rule val compose = createComposeRule()

    private val view = readJson(File("src/test/resources/ajustes.json"), AjustesView.serializer())
    private val sent = mutableListOf<String>()
    private var answer: ((Throwable?) -> Unit)? = null
    private val actions = AjustesActions(patch = { change, after ->
        sent += change.toString()
        answer = after
    })

    private fun page(page: String, v: AjustesView = view, actions: AjustesActions = this.actions) =
        compose.setContent { NekoTheme { Fakes.Ajustes(v, page, actions) } }

    /** Back goes to the page before, with the focus on the row that opened it, and only then out of Ajustes. */
    @Test fun backGoesOnePageAtATime() {
        var back: OnBackPressedDispatcher? = null
        var left = 0
        compose.setContent {
            back = LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
            NekoTheme { Fakes.Ajustes(view, onBack = { left++ }) }
        }
        compose.onNodeWithText("Segurança e acesso").performScrollTo().performClick()
        compose.onNodeWithText("Aberto em 12 dos últimos 30 dias").performScrollTo().performClick()
        compose.onNodeWithText("No app Android").assertIsDisplayed()
        compose.runOnUiThread { back!!.onBackPressed() }
        compose.onNodeWithText("Aparelhos com o Neko aberto").assertIsDisplayed()
        compose.onNodeWithContentDescription("Voltar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused() and hasText("Segurança e acesso")).assertExists()
        assertEquals(0, left)
        compose.onNodeWithContentDescription("Voltar").performClick()
        assertEquals(1, left)
    }

    /** Opened on a page from another screen, back leaves to that screen instead of the list. */
    @Test fun aPageOpenedFromAnotherScreenGoesBackThere() {
        var left = 0
        compose.setContent { NekoTheme { Fakes.Ajustes(view, places = AjustesPlaces(listOf("cartoes")), onBack = { left++ }) } }
        compose.onNodeWithContentDescription("Voltar").performClick()
        assertEquals(1, left)
    }

    /** A switch shows what was asked at once, sends only its field, and goes back when it did not save. */
    @Test fun aSwitchSavesByItselfAndAFailureGoesBack() {
        page("planilha")
        val row = compose.onNode(isToggleable() and hasText("Lançar pelo Neko"))
        row.assertIsOn().performClick()
        row.assertIsOff()
        assertEquals(listOf("""{"writing":false}"""), sent)
        compose.runOnUiThread { answer!!(IOException()) }
        row.assertIsOn()
        compose.onNodeWithText("Não salvou. Tente de novo", useUnmergedTree = true).assertExists()
    }

    /** The closing day waits for a day that exists, and goes with the card's name and due day. */
    @Test fun aClosingDayIsConfirmed() {
        page("cartoes", view.copy(cards = view.cards.take(1)))
        val field = compose.onNode(hasSetTextAction())
        field.performTextReplacement("40")
        compose.onNodeWithText("Confirmar").performClick()
        compose.onNodeWithText("Use um dia de 1 a 31").assertExists()
        assertEquals(emptyList<String>(), sent)
        field.performTextReplacement("6")
        compose.onNodeWithText("Confirmar").performClick()
        assertEquals(listOf("""{"card":{"name":"Cartão Azul","dueDay":12,"closingDay":6}}"""), sent)
    }

    /** Choosing the ceiling asks how much before anything changes; the main card takes it off at once. */
    @Test fun theCeilingAsksItsAmount() {
        page("hoje", view.copy(previsto = view.previsto?.copy(on = false)))
        compose.onNodeWithText("Quanto ainda cabe no teto").performClick()
        assertEquals(emptyList<String>(), sent)
        compose.onNode(hasSetTextAction()).performTextInput("250000")
        compose.onNodeWithText("Salvar").performClick()
        assertEquals(1, sent.size)
        assertTrue(sent.single(), sent.single().startsWith("""{"cycleBudget":"""))
    }

    /** What is hard to get back asks first, and Cancelar sends nothing. */
    @Test fun disconnectingABankAsksFirst() {
        val saved = mutableListOf<Int>()
        compose.setContent { NekoTheme { Fakes.Ajustes(view, "bancos", banks = Fakes.banks.copy(onSaveItems = { items, _ -> saved += items.size })) } }
        compose.onNodeWithText("Desconectar o Banco Azul").performScrollTo().performClick()
        compose.onNodeWithText("Cancelar").performClick()
        assertEquals(emptyList<Int>(), saved)
        compose.onNodeWithText("Desconectar o Banco Azul").performClick()
        compose.onNodeWithText("Desconectar").performClick()
        assertEquals(listOf(0), saved)
    }

    /** Each tie sends every card, so a second one waits for the first: together they would lose one. */
    @Test fun oneCardIsTiedAtATime() {
        val ties = mutableListOf<List<BankCard>>()
        compose.setContent { NekoTheme { Fakes.Ajustes(view, "bancos", banks = Fakes.banks.copy(onSaveCards = { cards, _ -> ties += cards })) } }
        compose.onNode(hasContentDescription("Final 4321", substring = true)).performClick()
        compose.onNodeWithText("Cartão Verde").performClick()
        compose.onNode(hasContentDescription("Final 8765", substring = true)).performClick()
        // Its menu stays shut: the only "Cartão Verde" is the one just picked.
        compose.onAllNodesWithText("Cartão Verde", useUnmergedTree = true).assertCountEquals(1)
        assertEquals(1, ties.size)
        assertEquals(listOf("Cartão Azul", "Cartão Verde"), ties.single().map { it.card })
    }

    /** A person already on purchases keeps the name and stays; the others can go, once they have no card. */
    @Test fun aPersonOnPurchasesKeepsTheirName() {
        page("pessoa:Bia", view.copy(people = listOf(PersonSetting("Bia", cards = emptyList(), named = true))))
        compose.onNodeWithText("O nome já está em linhas da planilha, por isso não muda nem sai da lista.").assertExists()
        compose.onNodeWithText("Remover Bia").assertDoesNotExist()
    }

    /** Someone new needs a name and a phone that is one, and starts on a colour nobody has. */
    @Test fun someoneNewIsSaved() {
        val people = mutableListOf<Pair<PersonSetting?, Person>>()
        var done: ((Throwable?) -> Unit)? = null
        page("pessoa", view.copy(people = listOf(PersonSetting("Bia", "teal"))), AjustesActions(savePerson = { was, p, _, after ->
            people += was to p
            done = after
        }))
        compose.onNodeWithText("Salvar").performClick()
        compose.onNodeWithText("Falta o nome").assertExists()
        compose.onNode(hasSetTextAction() and hasText("Nome", substring = true)).performTextInput("Davi ")
        compose.onNode(hasSetTextAction() and hasText("Celular", substring = true)).performTextInput("98765")
        compose.onNodeWithText("Salvar").performClick()
        assertEquals(0, people.size)
        compose.onNode(hasSetTextAction() and hasText("Celular", substring = true)).performTextReplacement("(11) 98765-4321")
        compose.onNodeWithText("Salvar").performClick()
        assertEquals(listOf<Pair<PersonSetting?, Person>>(null to Person("Davi", "indigo", "5511987654321")), people)
        compose.runOnUiThread { done!!(ApiException(409, "person-exists", "")) }
        compose.onNodeWithText("Já existe Davi em Pessoas. Use outro nome.").assertExists()
    }

    /** A list that did not open says so, with the way to read it again. */
    @Test fun aListThatDidNotOpenCanBeReadAgain() {
        var again = 0
        compose.setContent { NekoTheme { Fakes.Ajustes(view, "seguranca", devices = dev.johnlaff.neko.ui.DevicesList(failed = true, onRetry = { again++ })) } }
        compose.onNodeWithText("Tentar de novo").performClick()
        assertEquals(1, again)
    }

    /** While a change is saved its control keeps the focus, says it is off and takes no second press. */
    @Test fun aSwitchKeepsTheFocusWhileItSaves() {
        compose.setContent {
            val keys = LocalInputModeManager.current
            LaunchedEffect(Unit) { keys.requestInputMode(InputMode.Keyboard) }
            NekoTheme { Fakes.Ajustes(view, "planilha", actions) }
        }
        val row = compose.onNode(isToggleable() and hasText("Lançar pelo Neko"))
        row.performSemanticsAction(SemanticsActions.RequestFocus)
        compose.waitForIdle()
        row.assertIsFocused().performClick()
        row.assertIsFocused().assertIsNotEnabled().performClick()
        assertEquals(1, sent.size)
    }

    /** The evening hour is shown as asked while it is saved, and goes back when it did not save. */
    @Test fun anEveningHourThatDidNotSaveGoesBack() {
        val asked = mutableListOf<Int>()
        var after: ((Throwable?) -> Unit)? = null
        val reminders = RemindersSwitch(on = true, hour = 21, onHour = { h, done ->
            asked += h
            after = done
        })
        compose.setContent { NekoTheme { Fakes.Ajustes(view, "avisos", reminders = reminders) } }
        fun pick() {
            compose.onNodeWithContentDescription("Lembrete da noite: 21h").performClick()
            compose.onNodeWithText("22h").performClick()
        }
        pick()
        compose.onNodeWithContentDescription("Lembrete da noite: 22h").assertIsNotEnabled()
        compose.runOnUiThread { after!!(IOException()) }
        compose.onNodeWithText("Não salvou. Tente de novo", useUnmergedTree = true).assertExists()
        pick()
        assertEquals(listOf(22, 22), asked)
    }

    /** The Diário previsto goes on when its page is left halfway, and the bar says it did not write. */
    @Test fun aPrevistoThatDidNotWriteIsSaidOnAnotherPage() {
        val write = CompletableDeferred<String>()
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun previsto(value: Long) = write.await()
        }
        compose.setContent { NekoTheme { Fakes.Ajustes(view, launcher = launcher) } }
        compose.onNodeWithText("Planilha e lançamentos").performScrollTo().performClick()
        compose.onNode(isToggleable() and hasText("Diário previsto")).performClick()
        compose.onNodeWithText("Apagar o previsto").performClick()
        compose.onNodeWithText("Cancelar").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Voltar").performClick()
        write.completeExceptionally(ApiException(422, "write", "Não gravou. A planilha ficou como estava."))
        compose.waitForIdle()
        compose.onNodeWithText("Não gravou. A planilha ficou como estava.").assertIsDisplayed()
        // And on its own page too, under the switch that did not change.
        compose.onNodeWithText("Planilha e lançamentos").performScrollTo().performClick()
        compose.onNode(isToggleable() and hasText("Diário previsto")).assertIsOn()
            .assert(hasText("Não gravou. A planilha ficou como estava."))
    }

    /** What the button reads is in its name, for who asks for it by voice. */
    @Test fun aClosingDayOpenSaysFechar() {
        page("cartoes", view.copy(cards = view.cards.take(1).map { it.copy(closingEstimated = false) }))
        compose.onNodeWithContentDescription("Trocar o dia em que o Cartão Azul fecha").performClick()
        compose.onNodeWithContentDescription("Fechar sem trocar o dia do Cartão Azul").assertExists()
    }

    /** Automático says which card it is, on the list and on the page, until one is picked. */
    @Test fun automaticoSaysTheCard() {
        compose.setContent { NekoTheme { Fakes.Ajustes(view.copy(previsto = view.previsto?.copy(on = false), settings = view.settings.copy(cycleBudget = null))) } }
        compose.onNodeWithText("Fatura do cartão principal · Cartão Azul").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Cartão principal: Automático (Cartão Azul)").assertExists()
    }

    /** Salvar takes the keyboard to the first field to fix. */
    @Test fun salvarGoesToTheFieldToFix() {
        page("pessoa")
        compose.onNode(hasSetTextAction() and hasText("Celular", substring = true)).performTextInput("123")
        compose.onNodeWithText("Salvar").performClick()
        val name = compose.onNode(hasSetTextAction() and hasText("Nome", substring = true))
        name.assertIsFocused().performTextInput("Caio")
        compose.onNodeWithText("Salvar").performClick()
        compose.onNode(hasSetTextAction() and hasText("Celular", substring = true)).assertIsFocused()
    }

    /** Someone who has a card stays until it is off: the page says so instead of leaving the way out missing. */
    @Test fun someoneWithACardSaysHowToGo() {
        page("pessoa:Davi", view.copy(people = listOf(PersonSetting("Davi", cards = listOf("Cartão Verde")))))
        compose.onNodeWithText("Remover Davi").assertDoesNotExist()
        compose.onNodeWithText("Para remover Davi, desligue antes o cartão e salve.").assertExists()
    }

    /** Renamed on another device meanwhile: the page says so, and does not bring the old name back. */
    @Test fun someoneGoneMeanwhileIsNotSavedAgain() {
        var was: PersonSetting? = null
        page("pessoa:Davi", view.copy(people = listOf(PersonSetting("Davi", cards = listOf("Cartão Verde")))), AjustesActions(savePerson = { w, _, _, after ->
            was = w
            after(ApiException(409, "person-gone", ""))
        }))
        compose.onNodeWithText("Salvar").performClick()
        assertEquals(listOf("Cartão Verde"), was?.cards)
        compose.onNodeWithText("Davi não está mais em Pessoas.").assertExists()
        compose.onNodeWithText("Salvar").assertDoesNotExist()
    }

    /** Renamed, the person's row has another name: the focus goes back to it all the same. */
    @Test fun aRenamedPersonTakesTheFocusBack() {
        val v = mutableStateOf(view.copy(people = listOf(PersonSetting("Caio"))))
        val actions = AjustesActions(savePerson = { _, p, _, after ->
            v.value = v.value.copy(people = listOf(PersonSetting(p.name)))
            after(null)
        })
        compose.setContent { NekoTheme { Fakes.Ajustes(v.value, actions = actions) } }
        compose.onNodeWithText("Caio").performClick()
        compose.onNode(hasSetTextAction() and hasText("Nome", substring = true)).performTextReplacement("Caetano")
        compose.onNodeWithText("Salvar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused() and hasText("Caetano")).assertExists()
    }
}
