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
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.assertTextEquals
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.ParaLancar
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

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())

    private fun role(r: Role) = SemanticsMatcher.expectValue(SemanticsProperties.Role, r)

    @Test fun choiceIsNamedReadAsRadiosAndHoldsWhilePaging() {
        // The item with a choice first, the rest of the queue after it.
        val queue = view.queue.orEmpty().sortedByDescending { it.options.size > 1 }
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = queue), Fakes.launcher) {} } }
        compose.onNodeWithText("O que lançar").assertExists()
        compose.onNodeWithText("Ignorar").assert(role(Role.Button))
        compose.onNodeWithText("Dia 12/11 na planilha").assert(role(Role.Button))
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

    @Test fun withTheLastItemGoneTheFocusWaitsOnTheTitle() {
        compose.setContent { NekoTheme { ParaLancar(view.copy(queue = launches.take(1)), Fakes.launcher) {} } }
        compose.onNodeWithText("Ignorar").performClick()
        compose.waitForIdle()
        compose.onNode(isFocused()).assertTextEquals("Para lançar")
    }
}
