package dev.johnlaff.neko

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.requestFocus
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalView
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.ParaLancar
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** What a screen reader hears on a Para lançar choice, that the choice holds while paging and where the focus goes next (as on the site). */
@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class)
class QueueSemanticsTest {
    @get:Rule val compose = createComposeRule()

    @After fun show() {
        Format.hidden = false
    }

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())

    /** As the first touch on a phone does: the window enters touch mode (Robolectric starts in keyboard mode). */
    private fun touchMode(host: android.view.View) = compose.runOnIdle {
        val root = host.rootView.parent
        root.javaClass.getDeclaredMethod("ensureTouchModeLocally", Boolean::class.javaPrimitiveType)
            .apply { isAccessible = true }.invoke(root, true)
    }

    private fun role(r: Role) = SemanticsMatcher.expectValue(SemanticsProperties.Role, r)

    @Test fun choiceIsNamedReadAsRadiosAndHoldsWhilePaging() {
        // The item with a choice first, the rest of the queue after it.
        val queue = view.queue.orEmpty().sortedByDescending { it.options.size > 1 }
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = queue), Fakes.launcher) {} } }
        compose.onNodeWithText("O que lançar").assertExists()
        compose.onNodeWithText("Ignorar").assert(role(Role.Button))
        compose.onNodeWithText("Ver o dia na planilha").assert(role(Role.Button))
        compose.onNodeWithText("Só a fatura").assert(role(Role.RadioButton)).performClick()
        compose.onNodeWithContentDescription("Próximo").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Anterior").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Só a fatura").assertIsSelected()
        // Answered, the item goes and the next one's first answer takes the focus, as on the site.
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused()).assert(role(Role.Button)).assertTextContains("Guarda", substring = true)
    }

    // Items Lançar would write, so the first answer is Lançar and nothing else.
    private val launches = view.queue.orEmpty().filter { item -> item.options.any { it.draft != null } }

    @Test fun withWritingOffTheFocusWaitsOnTheTitle() {
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = launches.take(2), writing = false), Fakes.launcher) {} } }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused()).assertTextEquals("Para lançar")
    }

    @Test fun aBankTotalToCheckNeverTakesTheFocus() {
        // Cartão Azul adds up; Cartão Verde's purchases don't, so its total waits for a look first.
        val bills = view.queue.orEmpty().filter { it.title.startsWith("Fatura Cartão") }
        check(bills.map { it.title } == listOf("Fatura Cartão Azul", "Fatura Cartão Verde")) { bills.map { it.title }.toString() }
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = bills), Fakes.launcher) {} } }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        // A single bill: Lançar names the bank's figure it writes.
        compose.onNodeWithText("Lançar R\$\u00a02.000,00").assertIsEnabled()
        compose.onNode(isFocused()).assertTextEquals("Para lançar")
    }

    @Test fun withTheLastItemGoneTheFocusWaitsOnTheTitle() {
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = launches.take(1)), Fakes.launcher) {} } }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused()).assertTextEquals("Para lançar")
    }

    @Test fun onAPhoneInTouchModeTheTitleTakesTheFocus() {
        // A finger keeps buttons out of focus, so the next Lançar can't take it (TalkBack runs here too).
        lateinit var input: InputModeManager
        lateinit var host: android.view.View
        compose.setContent {
            input = LocalInputModeManager.current
            host = LocalView.current
            NekoTheme { ParaLancar(view.copy(queue = launches.take(2)), Fakes.launcher) {} }
        }
        touchMode(host)
        compose.runOnIdle { check(input.inputMode == InputMode.Touch) { "not in touch mode: ${input.inputMode}" } }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused()).assertTextEquals("Para lançar")
    }

    @Test fun theCountKeepsItsPlaceWhenHojeIsReadAgain() {
        val queue = launches.take(3)
        var shown by mutableStateOf(view.copy(queue = queue))
        compose.setContent { NekoTheme { ParaLancar(shown, Fakes.launcher) {} } }
        compose.onNodeWithText("1 de 3").assertExists()
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("2 de 3").assertExists()
        // The next read no longer lists the item set aside.
        shown = view.copy(queue = queue.drop(1))
        compose.waitForIdle()
        compose.onNodeWithText("2 de 3").assertExists()
    }

    @Test fun atTheEndTheArrowKeepsTheFocus() {
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = launches.take(2)), Fakes.launcher) {} } }
        val next = compose.onNodeWithContentDescription("Próximo")
        next.requestFocus()
        next.performClick()
        compose.waitForIdle()
        compose.onNodeWithText("2 de 2").assertExists()
        next.assertIsFocused().assertIsNotEnabled()
    }

    @Test fun theCountHoldsAcrossATurnOfThePhone() {
        val queue = launches.take(3)
        var shown by mutableStateOf(view.copy(queue = queue))
        val restore = StateRestorationTester(compose)
        restore.setContent { NekoTheme { ParaLancar(shown, Fakes.launcher) {} } }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        shown = view.copy(queue = queue.drop(1))
        compose.waitForIdle()
        restore.emulateSavedInstanceStateRestore()
        compose.onNodeWithText("2 de 3").assertExists()
    }

    @Test fun anAnsweredItemStaysOutOnTheWayBackFromAnotherTabUntilANewReading() {
        val queue = launches.take(2)
        var shown by mutableStateOf(view.copy(queue = queue))
        var tab by mutableStateOf("hoje")
        compose.setContent {
            val tabs = androidx.compose.runtime.saveable.rememberSaveableStateHolder()
            NekoTheme { tabs.SaveableStateProvider(tab) { if (tab == "hoje") ParaLancar(shown, Fakes.launcher) {} } }
        }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("2 de 2").assertExists()
        // The read that followed failed: Mês and back finds the same old reading, still listing it.
        tab = "mes"
        compose.waitForIdle()
        tab = "hoje"
        compose.waitForIdle()
        compose.onNodeWithText("2 de 2").assertExists()
        // A later reading decides by itself: it lists the item again, so it is back.
        shown = view.copy(queue = queue, readAt = "2099-01-01T00:00:00.000Z")
        compose.waitForIdle()
        compose.onNodeWithText("1 de 2").assertExists()
    }

    // A tall screen, so Outro valor is in view to tap.
    @Config(qualifiers = "w400dp-h1400dp")
    @Test fun theCountOpensTheListAndGoesStraightToAnItem() {
        val bills = view.queue.orEmpty().filter { it.title.startsWith("Fatura Cartão") }
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = bills), Fakes.launcher) {} } }
        compose.onNodeWithContentDescription("Escolher item, 1 de 2").assert(role(Role.Button)).performClick()
        compose.waitForIdle()
        // Each item with its amount; the one in front marked.
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.Selected, true))
            .assertTextContains("Fatura Cartão Azul", substring = true).assertTextContains("R\$\u00a03.259,11", substring = true)
        compose.onNodeWithText("Fatura Cartão Verde").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("2 de 2").assertExists()
        // While Outro valor is open the deck holds still: no arrows, no count.
        compose.onNodeWithText("Outro valor").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Anterior").assertDoesNotExist()
        compose.onNodeWithText("Cancelar").performClick()
        compose.waitForIdle()
        compose.onNodeWithContentDescription("Anterior").assertExists()
    }

    @Config(qualifiers = "w400dp-h1400dp")
    @Test fun atualizarBlamesABankOnlyWhenNekoAnsweredAndABankDidNot() {
        var down = true
        val launcher = object : dev.johnlaff.neko.ui.Launcher by Fakes.launcher {
            override suspend fun refreshBanks() = if (down) error("500") else dev.johnlaff.neko.ui.Banks.Failed
        }
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = emptyList()), launcher) {} } }
        compose.onNodeWithText("Atualizar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("O Neko não conseguiu atualizar os bancos.", substring = true).assertExists()
        compose.onNodeWithText("Algum banco não respondeu", substring = true).assertDoesNotExist()
        down = false
        compose.onNodeWithText("Atualizar").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Algum banco não respondeu ao Meu Pluggy.", substring = true).assertExists()
    }

    // A tall screen, so the whole card is in view to tap.
    @Config(qualifiers = "w400dp-h1400dp")
    @Test fun outroValorSendsTheBankValueAndCancelGivesTheFocusBack() {
        val sent = mutableListOf<Pair<String, Long>?>()
        val launcher = object : dev.johnlaff.neko.ui.Launcher by Fakes.launcher {
            override suspend fun launch(draft: kotlinx.serialization.json.JsonObject, key: String?, adjust: Pair<String, Long>?): String {
                sent += adjust
                return "e"
            }
        }
        var toast = ""
        val green = view.queue.orEmpty().filter { it.title == "Fatura Cartão Verde" }
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = green), launcher, onToast = { toast = it }) {} } }
        compose.onNodeWithText("Lançar R\$\u00a02.000,00").assertExists()
        compose.onNodeWithText("Outro valor").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("O banco informou R\$\u00a02.000,00.", substring = true).assertExists()
        // While typing, nothing else on the card argues with the value: no receipt, no Ignorar.
        compose.onNodeWithText("Ignorar").assertDoesNotExist()
        compose.onNodeWithText("Cancelar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused()).assertTextContains("Outro valor", substring = true)
        compose.onNodeWithText("Outro valor").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Valor da fatura no app do banco").performTextInput("1950,00")
        // Done moves to Lançar, which says the figure it read; only its tap writes.
        compose.onNodeWithText("Valor da fatura no app do banco").performImeAction()
        compose.waitForIdle()
        check(sent.isEmpty()) { sent.toString() }
        compose.onNodeWithText("Lançar R\$\u00a01.950,00").performClick()
        compose.waitForIdle()
        check(sent == listOf("2026-11-12" to 195000L)) { sent.toString() }
        check(toast == "Lançado: Fatura Cartão Verde, R\$\u00a01.950,00") { toast }
    }

    // A tall screen, so the whole card is in view to tap.
    @Config(qualifiers = "w400dp-h1400dp")
    @Test fun hidingTheValuesCoversTheAmountInAnOpenFormUntilTheOwnerGoesIntoIt() {
        val item = view.queue.orEmpty().first { it.title.contains("Feira", ignoreCase = true) }
        lateinit var host: android.view.View
        compose.setContent {
            host = LocalView.current
            NekoTheme { ParaLancar(view.copy(queue = listOf(item)), Fakes.launcher) {} }
        }
        touchMode(host)
        compose.onNodeWithText("Ajustar").performClick()
        compose.waitForIdle()
        val value = compose.onNode(hasText("Valor") and hasSetTextAction())
        value.performClick()
        value.assertIsFocused().assertTextContains("42,50")
        // The form stays, with what was typed under the dots.
        Format.hidden = true
        compose.waitForIdle()
        value.assertIsNotFocused().assertTextContains(Format.DOTS)
        value.performClick()
        value.assertTextContains("42,50")
        Format.hidden = false
        compose.waitForIdle()
        value.assertTextContains("42,50")
    }

    @Test fun todaysLaunchesWaitBehindATapWithDesfazer() {
        compose.setContent { NekoTheme { ParaLancar(view, Fakes.launcher) {} } }
        compose.onNodeWithText("2 lançados hoje", substring = true).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Sorveteria · R\$\u00a023,50").assertExists()
        compose.onNodeWithContentDescription("Desfazer Sorveteria").assert(role(Role.Button))
        // Changed in the sheet since: nothing to undo here.
        compose.onNodeWithText("Mudou na planilha · desfaça lá").assertExists()
    }
}
