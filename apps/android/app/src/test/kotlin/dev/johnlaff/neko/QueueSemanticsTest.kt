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

/** What a screen reader hears on a Para lançar choice, and that the choice holds while paging (as on the site). */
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
    }
}
