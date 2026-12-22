package dev.johnlaff.neko

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.QueueGo
import dev.johnlaff.neko.data.QueueLine
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.UndoFirst
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Banks
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.Launcher
import dev.johnlaff.neko.ui.Launches
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.ParaLancar
import dev.johnlaff.neko.ui.RefreshBanks
import dev.johnlaff.neko.ui.UndoBar
import dev.johnlaff.neko.ui.rememberLaunches
import java.io.File
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.JsonObject
import org.junit.After
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What a screen reader hears in Para lançar, what holds while paging and where the focus goes next (as on the site). A tall screen, so a whole card is in view to tap. */
@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class, qualifiers = "w400dp-h1400dp")
class QueueSemanticsTest {
    private companion object {
        /** What the bill of Cartão Verde asks: each of its answers is read with it. */
        const val QUESTION = "No app do Cartão Verde, a fatura é R\$\u00a02.000,00?"
    }

    @get:Rule val compose = createComposeRule()

    @After fun show() {
        Format.hidden = false
    }

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())
    private val queue = view.queue.orEmpty()

    // Items whose first answer is Lançar, and nothing else.
    private val plain = queue.filter { it.ask == null }.take(3)
    private val bills = queue.filter { it.kind == "cartao" }
    private val green = bills.filter { it.ask != null }

    private lateinit var launches: Launches

    private fun show(launcher: Launcher = Fakes.launcher, view: () -> TodayView) = compose.setContent {
        launches = rememberLaunches()
        NekoTheme {
            Column {
                ParaLancar(view(), launcher, launches) {}
                UndoBar(launches.toast, launcher, launches::say, onUndone = { it.key?.let(launches::bringBack) })
            }
        }
    }

    /** As the first touch on a phone does: the window enters touch mode (Robolectric starts in keyboard mode). */
    private fun touchMode(host: android.view.View) = compose.runOnIdle {
        val root = host.rootView.parent
        root.javaClass.getDeclaredMethod("ensureTouchModeLocally", Boolean::class.javaPrimitiveType)
            .apply { isAccessible = true }.invoke(root, true)
    }

    private fun role(r: Role) = SemanticsMatcher.expectValue(SemanticsProperties.Role, r)
    private fun answer(text: String, about: String) = compose.onNodeWithContentDescription("$text, $about")
    private fun place(at: Int, total: Int) = compose.onNodeWithContentDescription(Format.jumpLabel(at, total))
    private fun focused() = compose.onNode(isFocused())

    private fun ignore(title: String) {
        answer("Mais opções", title).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
    }

    /** A finger across the card, sideways. */
    private fun swipe(from: Float, to: Float) {
        compose.onRoot().performTouchInput { swipe(Offset(from, 200f), Offset(to, 200f)) }
        compose.waitForIdle()
    }

    @Test fun theChoiceIsReadAsRadiosAndHoldsWhilePaging() {
        val items = green + plain
        show { view.copy(queue = items) }
        compose.onNodeWithContentDescription("O que lançar").assertExists()
        compose.onNodeWithText("Só a fatura").assert(role(Role.RadioButton)).performClick()
        swipe(from = 300f, to = 100f)
        place(2, 5).assertExists()
        swipe(from = 100f, to = 300f)
        compose.onNodeWithText("Só a fatura").assertIsSelected()
        // Ignorar and the day in the sheet wait behind "···"; answered, the next item's Lançar takes the focus.
        answer("Mais opções", green[0].title).assert(role(Role.Button)).performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Ver o dia na planilha").assertExists()
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        focused().assert(role(Role.Button)).assertContentDescriptionEquals("Lançar R\$\u00a042,50, Feira do Bairro")
    }

    @Test fun aQuestionAboutAnAccountTakesTheFocusOnItsFirstAnswer() {
        val question = Fakes.queueStates.getValue("question")
        show { view.copy(queue = plain.take(1) + question) }
        ignore(plain[0].title)
        focused().assert(role(Role.Button)).assertContentDescriptionEquals("Guarda, Conta Banco Verde")
    }

    @Test fun withWritingOffTheFocusWaitsOnTheTitle() {
        show { view.copy(queue = plain.take(2), writing = false) }
        ignore(plain[0].title)
        focused().assertTextEquals("Para lançar")
    }

    @Test fun aBankTotalToCheckNeverTakesTheFocus() {
        check(bills.map { it.title } == listOf("Fatura do Cartão Azul", "Fatura do Cartão Verde")) { bills.map { it.title }.toString() }
        show { view.copy(queue = bills) }
        ignore(bills[0].title)
        answer("Sim, lançar", QUESTION).assertIsEnabled()
        focused().assertTextEquals("Para lançar")
    }

    @Test fun aBankTotalToCheckIsNeverLaunchedUnderHiddenValues() {
        Format.hidden = true
        show { view.copy(queue = green) }
        answer("Sim, lançar", Format.billQuestion(green[0].ask!!)).assertDoesNotExist()
        answer("Mostrar valores para conferir", green[0].title).assertIsEnabled()
    }

    @Test fun withTheLastItemGoneTheFocusWaitsOnTheTitle() {
        show { view.copy(queue = plain.take(1), saldo = null) }
        ignore(plain[0].title)
        focused().assertTextEquals("Nada para lançar")
    }

    @Test fun onAPhoneInTouchModeTheTitleTakesTheFocus() {
        // A finger keeps buttons out of focus, so the next Lançar can't take it (TalkBack runs here too).
        lateinit var input: InputModeManager
        lateinit var host: android.view.View
        compose.setContent {
            input = LocalInputModeManager.current
            host = LocalView.current
            NekoTheme { ParaLancar(view.copy(queue = plain.take(2)), Fakes.launcher, rememberLaunches()) {} }
        }
        touchMode(host)
        compose.runOnIdle { check(input.inputMode == InputMode.Touch) { "not in touch mode: ${input.inputMode}" } }
        ignore(plain[0].title)
        focused().assertTextEquals("Para lançar")
    }

    @Test fun theCountKeepsItsPlaceWhenHojeIsReadAgain() {
        var shown by mutableStateOf(view.copy(queue = plain, saldo = null))
        show { shown }
        place(1, 3).assertExists()
        ignore(plain[0].title)
        place(2, 3).assertExists()
        // The next read no longer lists the item set aside.
        shown = shown.copy(queue = plain.drop(1))
        compose.waitForIdle()
        place(2, 3).assertExists()
    }

    @Test fun theCountHoldsAcrossATurnOfThePhone() {
        var shown by mutableStateOf(view.copy(queue = plain, saldo = null))
        val restore = StateRestorationTester(compose)
        restore.setContent { NekoTheme { ParaLancar(shown, Fakes.launcher, rememberLaunches()) {} } }
        ignore(plain[0].title)
        shown = shown.copy(queue = plain.drop(1))
        compose.waitForIdle()
        restore.emulateSavedInstanceStateRestore()
        place(2, 3).assertExists()
    }

    @Test fun anAnsweredItemStaysOutOnTheWayBackFromAnotherTabUntilANewReading() {
        val two = view.copy(queue = plain.take(2), saldo = null)
        var shown by mutableStateOf(two)
        var tab by mutableStateOf("hoje")
        compose.setContent {
            val tabs = rememberSaveableStateHolder()
            NekoTheme { tabs.SaveableStateProvider(tab) { if (tab == "hoje") ParaLancar(shown, Fakes.launcher, rememberLaunches()) {} } }
        }
        ignore(plain[0].title)
        place(2, 2).assertExists()
        // The read that followed failed: Mês and back finds the same old reading, still listing it.
        tab = "mes"
        compose.waitForIdle()
        tab = "hoje"
        compose.waitForIdle()
        place(2, 2).assertExists()
        // A later reading decides by itself: it lists the item again, so it is back.
        shown = two.copy(readAt = "2099-01-01T00:00:00.000Z")
        compose.waitForIdle()
        place(1, 2).assertExists()
    }

    @Test fun theCountOpensTheListAndGoesStraightToAnItem() {
        show { view.copy(queue = bills, saldo = null) }
        place(1, 2).assert(role(Role.Button)).performClick()
        compose.waitForIdle()
        // Each item with its amount; the one in front marked.
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.Selected, true))
            .assertTextContains("Fatura do Cartão Azul").assertTextContains("R\$\u00a0421,04")
        compose.onNode(hasText("Fatura do Cartão Verde") and SemanticsMatcher.expectValue(SemanticsProperties.Selected, false)).performClick()
        compose.waitForIdle()
        place(2, 2).assertIsEnabled()
        // While Outro valor is open the deck holds still: no list and no page.
        answer("Não, outro valor", QUESTION).performClick()
        compose.waitForIdle()
        place(2, 2).assertIsNotEnabled()
        swipe(from = 100f, to = 300f)
        place(2, 2).assertExists()
        answer("Cancelar", bills[1].title).performClick()
        compose.waitForIdle()
        place(2, 2).assertIsEnabled()
    }

    @Test fun readingTheBanksBlamesABankOnlyWhenNekoAnsweredAndABankDidNot() {
        var down = true
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun refreshBanks() = if (down) error("500") else Banks.Failed
        }
        show(launcher) { view.copy(queue = emptyList(), saldo = null) }
        val again = compose.onNodeWithContentDescription("Ler de novo", substring = true)
        again.performClick()
        compose.waitForIdle()
        compose.onNodeWithText("O Neko não conseguiu atualizar os bancos.", substring = true).assertExists()
        compose.onNodeWithText("Algum banco não respondeu", substring = true).assertDoesNotExist()
        down = false
        again.performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Algum banco não respondeu ao Meu Pluggy.", substring = true).assertExists()
    }

    @Test fun readingTheBanksGoesOnWhileAnotherTabIsOpen() {
        val answer = CompletableDeferred<Banks>()
        val launcher = object : Launcher by Fakes.launcher {
            override val banks = RefreshBanks(CoroutineScope(Dispatchers.Unconfined), this)
            override suspend fun refreshBanks() = answer.await()
        }
        var tab by mutableStateOf("hoje")
        compose.setContent {
            val tabs = rememberSaveableStateHolder()
            NekoTheme { tabs.SaveableStateProvider(tab) { if (tab == "hoje") ParaLancar(view.copy(queue = emptyList(), saldo = null), launcher, rememberLaunches()) {} } }
        }
        compose.onNodeWithContentDescription("Ler de novo", substring = true).performClick()
        tab = "mes"
        compose.waitForIdle()
        answer.complete(Banks.Failed)
        tab = "hoje"
        compose.waitForIdle()
        compose.onNodeWithText("Algum banco não respondeu ao Meu Pluggy.", substring = true).assertExists()
    }

    @Test fun outroValorSendsTheTypedValueAndCancelGivesTheFocusBack() {
        val sent = mutableListOf<Pair<String, Long>?>()
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun launch(draft: JsonObject, key: String?, adjust: Pair<String, Long>?): String {
                sent += adjust
                return "e"
            }
        }
        val title = green[0].title
        show(launcher) { view.copy(queue = green) }
        compose.onNodeWithText(QUESTION).assertExists()
        answer("Não, outro valor", QUESTION).performClick()
        compose.waitForIdle()
        // While typing, nothing else on the card argues with the value: no question, no "···".
        compose.onNodeWithText("a fatura é", substring = true).assertDoesNotExist()
        answer("Mais opções", title).assertDoesNotExist()
        answer("Lançar", title).assertIsNotEnabled()
        answer("Cancelar", title).performClick()
        compose.waitForIdle()
        focused().assertContentDescriptionEquals("Não, outro valor, $QUESTION")
        answer("Não, outro valor", QUESTION).performClick()
        compose.waitForIdle()
        val field = compose.onNode(hasSetTextAction())
        field.assertIsFocused().performTextInput("1950,00")
        // Done moves to Lançar, which says the figure it read; only its tap writes.
        field.performImeAction()
        compose.waitForIdle()
        check(sent.isEmpty()) { sent.toString() }
        focused().assertContentDescriptionEquals("Lançar R\$\u00a01.950,00, $title").performClick()
        compose.waitForIdle()
        check(sent == listOf("2026-11-12" to 195000L)) { sent.toString() }
        check(launches.toast?.text == "Lançado: $title, R\$\u00a01.950,00") { launches.toast?.text.toString() }
    }

    @Test fun aLineOfNoDayTellsItsOwnPlace() {
        // Money set aside writes its day and the month's Economia; many days ahead are one line.
        show { view.copy(queue = listOf("reserve", "forecast").map(Fakes.queueStates::getValue)) }
        compose.onNodeWithText("Na planilha").assertExists()
        compose.onNodeWithContentDescription("Saída de 4\u00a0out, R\$\u00a00,00 vai para R\$\u00a0300,00").assertExists()
        compose.onNodeWithContentDescription("Economia de out, +R\$\u00a0300,00").assertExists()
        swipe(from = 300f, to = 100f)
        compose.onNodeWithContentDescription("Diário de 3 dias", substring = true).assertExists()
    }

    @Test fun eachAnswerOfAChoiceSaysItsOwnNameAndValue() {
        val item = plain[0]
        val (salary, plan) = listOf("Salário" to 605_000L, "Plano de saúde" to 25_000L).map { (name, amount) ->
            item.options[0].copy(label = name, name = name, amount = amount, go = QueueGo("Lançar", amount))
        }
        show { view.copy(queue = listOf(item.copy(options = listOf(salary, plan)))) }
        answer("Lançar R\$\u00a06.050,00", item.title).assertExists()
        compose.onNodeWithText("Plano de saúde").performClick()
        compose.waitForIdle()
        answer("Lançar R\$\u00a0250,00", item.title).performClick()
        compose.waitForIdle()
        check(launches.toast?.text == "Lançado: Plano de saúde, R\$\u00a0250,00") { launches.toast?.text.toString() }
    }

    @Test fun whatWasSaidToMiaLeavesWithTheValues() {
        show { view.copy(queue = listOf(Fakes.queueStates.getValue("mia"))) }
        compose.onNodeWithText("Gastei 18 na padaria ontem", substring = true).assertExists()
        // The value may be in words, with no digit to cover.
        Format.hidden = true
        compose.waitForIdle()
        compose.onNodeWithText("Gastei", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Da sua conversa com a Mia", substring = true).assertExists()
    }

    @Test fun aDesfazerThatFailsStaysToBeTriedAgain() {
        var down = true
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun undo(id: String) = if (down) error("no network") else true
        }
        show(launcher) { view.copy(queue = plain, saldo = null) }
        answer("Lançar R\$\u00a042,50", "Feira do Bairro").performClick()
        compose.waitForIdle()
        val undo = compose.onNodeWithText("Desfazer")
        undo.performClick()
        compose.waitForIdle()
        compose.onNodeWithText("A conexão caiu", substring = true).assertExists()
        down = false
        undo.performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Desfeito: Feira do Bairro, R\$\u00a042,50").assertExists()
        undo.assertDoesNotExist()
        place(1, 3).assertExists()
    }

    @Test fun anUndoThatEndsAfterTheNextLaunchLeavesThatLaunchItsDesfazer() {
        val undone = CompletableDeferred<Boolean>()
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun undo(id: String) = undone.await()
        }
        show(launcher) { view.copy(queue = plain) }
        answer("Lançar R\$\u00a042,50", "Feira do Bairro").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Desfazer").performClick()
        compose.waitForIdle()
        answer("Lançar R\$\u00a0150,00", "Ana").performClick()
        compose.waitForIdle()
        undone.complete(true)
        compose.waitForIdle()
        compose.onNodeWithText("Lançado: Ana, R\$\u00a0150,00").assertExists()
        compose.onNodeWithText("Desfazer").assertExists()
        // The first one is back in front.
        answer("Lançar R\$\u00a042,50", "Feira do Bairro").assertExists()
    }

    @Test fun anUndoThatFailsAfterTheNextLaunchWaitsForItsTurnAndSaysWhichOneItWas() {
        val undone = CompletableDeferred<Boolean>()
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun undo(id: String) = undone.await()
        }
        show(launcher) { view.copy(queue = plain) }
        answer("Lançar R\$\u00a042,50", "Feira do Bairro").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Desfazer").performClick()
        compose.waitForIdle()
        answer("Lançar R\$\u00a0150,00", "Ana").performClick()
        compose.waitForIdle()
        undone.completeExceptionally(IllegalStateException("no network"))
        compose.waitForIdle()
        // Pressed now, Desfazer has to mean Ana.
        compose.onNodeWithText("Lançado: Ana, R\$\u00a0150,00").assertExists()
        compose.mainClock.advanceTimeBy(11_000)
        compose.onNodeWithText("Não desfez: Feira do Bairro, R\$\u00a042,50").assertExists()
        compose.onNodeWithText("Desfazer").assertExists()
    }

    @Test fun desfazerHoldsAcrossATurnOfThePhone() {
        val restore = StateRestorationTester(compose)
        restore.setContent {
            val held = rememberLaunches()
            NekoTheme {
                Column {
                    ParaLancar(view.copy(queue = plain), Fakes.launcher, held) {}
                    UndoBar(held.toast, Fakes.launcher, held::say)
                }
            }
        }
        answer("Lançar R\$\u00a042,50", "Feira do Bairro").performClick()
        compose.waitForIdle()
        restore.emulateSavedInstanceStateRestore()
        compose.onNodeWithText("Lançado: Feira do Bairro, R\$\u00a042,50").assertExists()
        compose.onNodeWithText("Desfazer").assertExists()
    }

    @Test fun ajustarShowsWhatChangesFromTheStartAndRefusesADayTheSheetDoesNotHave() {
        var away = false
        val answered = CompletableDeferred<Unit>()
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun lines(draft: JsonObject, key: String?, adjust: Pair<String, Long>?): List<QueueLine> {
                answered.await()
                if (away) throw ApiException(422, "write", "a planilha ainda não tem esse dia")
                return Fakes.launcher.lines(draft, key, adjust)
            }
        }
        show(launcher) { view.copy(queue = plain.take(1)) }
        answer("Ajustar", "Feira do Bairro").performClick()
        compose.waitForIdle()
        // Before the Worker answers, the line it changes is there, with no value yet.
        compose.onNode(hasContentDescription("calculando", substring = true)).assertExists()
        answered.complete(Unit)
        compose.waitForIdle()
        compose.onNode(hasContentDescription("calculando", substring = true)).assertDoesNotExist()
        away = true
        compose.onNodeWithText("Ontem").performClick()
        compose.mainClock.advanceTimeBy(1_000)
        compose.waitForIdle()
        compose.onNodeWithText("A planilha ainda não tem esse dia").assertExists()
        compose.onNode(hasText("Lançar R\$\u00a042,50") and !hasContentDescription("Feira do Bairro", substring = true)).assertIsNotEnabled()
        // Another value for that day: still no, before the Worker says it again.
        compose.mainClock.autoAdvance = false
        compose.onNode(hasSetTextAction() and SemanticsMatcher.expectValue(SemanticsProperties.ContentDescription, listOf("Valor"))).performTextReplacement("50,00")
        compose.mainClock.advanceTimeByFrame()
        compose.onNodeWithText("A planilha ainda não tem esse dia").assertExists()
        compose.onNodeWithText("Lançar R\$\u00a050,00").assertIsNotEnabled()
    }

    @Test fun openedFromTheWidgetTheFocusStartsOnTheTitle() {
        compose.setContent {
            NekoTheme { ParaLancar(view.copy(queue = plain), Fakes.launcher, rememberLaunches(), bring = true) {} }
        }
        compose.waitForIdle()
        focused().assertTextEquals("Para lançar")
    }

    @Test fun hidingTheValuesCoversTheAmountInAnOpenFormUntilTheOwnerGoesIntoIt() {
        lateinit var host: android.view.View
        compose.setContent {
            host = LocalView.current
            NekoTheme { ParaLancar(view.copy(queue = plain.take(1)), Fakes.launcher, rememberLaunches()) {} }
        }
        touchMode(host)
        answer("Ajustar", "Feira do Bairro").performClick()
        compose.waitForIdle()
        val value = compose.onNode(hasSetTextAction() and SemanticsMatcher.expectValue(SemanticsProperties.ContentDescription, listOf("Valor")))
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

    @Test fun ajustarOpenedWithValuesHiddenKeepsTheValueCovered() {
        Format.hidden = true
        show { view.copy(queue = plain.take(1)) }
        answer("Ajustar", "Feira do Bairro").performClick()
        compose.waitForIdle()
        val value = compose.onNode(hasSetTextAction() and SemanticsMatcher.expectValue(SemanticsProperties.ContentDescription, listOf("Valor")))
        value.assertIsNotFocused().assertTextContains(Format.DOTS)
    }

    @Test fun whatWasAnsweredTodayWaitsBehindATapWithItsWayBack() {
        var undone = ""
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun undo(id: String): Boolean {
                undone = id
                return true
            }
        }
        val sorvete = view.launched.first()
        val before = sorvete.copy(entryId = "padaria", title = "Padaria", amount = 1280, changed = true, undoFirst = UndoFirst(sorvete.title, sorvete.amount), url = "https://example.com")
        show(launcher) { view.copy(launched = view.launched + before) }
        compose.onNodeWithContentDescription("3 lançados hoje · 1 ignorado").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Sorveteria · R\$\u00a023,50", substring = true).assertExists()
        // Another launch came after it in the same day: that one goes first.
        compose.onNodeWithText("Desfaça antes: Sorveteria, R\$\u00a023,50", substring = true).assertExists()
        compose.onNodeWithContentDescription("Desfazer Padaria").assertDoesNotExist()
        compose.onNodeWithContentDescription("Abrir na planilha: Padaria").assertDoesNotExist()
        // Changed in the sheet since: nothing to undo here, so the sheet is the way.
        compose.onNodeWithContentDescription("Abrir na planilha: Salário").assertExists()
        compose.onNodeWithContentDescription("Trazer de volta Lanchonete da Esquina").assert(role(Role.Button))
        compose.onNodeWithContentDescription("Desfazer Sorveteria").assert(role(Role.Button)).performClick()
        compose.waitForIdle()
        check(undone == view.launched.first().entryId) { undone }
        check(launches.toast?.text == "Desfeito: Sorveteria, R\$\u00a023,50") { launches.toast?.text.toString() }
        // The sheet closes, so the toast is in sight.
        compose.onNodeWithContentDescription("Desfazer Sorveteria").assertDoesNotExist()
    }
}
