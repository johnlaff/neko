package dev.johnlaff.neko

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.TodayState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** What Hoje's top says aloud when the month's state changes, and that it keeps no amount once values hide. */
@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class)
class HojeNewsTest {
    @get:Rule val compose = createComposeRule()

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())

    @After fun show() {
        Format.hidden = false
    }

    /** The phone's own copy is not of now: its time leads the head until the new reading lands. */
    @Test fun theKeptCopySaysWhenItWasRead() {
        var state by mutableStateOf(TodayState(view, kept = true))
        compose.setContent { NekoTheme { HojeScreen(state, {}, {}, launcher = Fakes.launcher) } }
        assertEquals(1, compose.onAllNodesWithText("Planilha lida 5 out, 08:00".replace("5 out, 08", "5\u00a0out, 08")).fetchSemanticsNodes().size)
        state = TodayState(view)
        compose.waitForIdle()
        assertEquals(1, compose.onAllNodesWithText("Segunda, 5 de outubro").fetchSemanticsNodes().size)
    }

    @Test fun theNewsNamesTheExcessAndGoesOnceValuesHide() {
        val cs = view.canSpend!!
        val over = cs.copy(mode = "cards", pace = "over", overBy = 40_000, daysBehind = 0, used = 100)
        var shown by mutableStateOf(view.copy(canSpend = cs.copy(mode = "cards", pace = "on-pace", overBy = 0, daysBehind = 0, used = 0)))
        compose.setContent { NekoTheme { HojeScreen(TodayState(shown), {}, {}, launcher = Fakes.launcher) } }
        compose.waitForIdle()
        shown = view.copy(canSpend = over)
        compose.waitForIdle()
        assertEquals(1, compose.onAllNodesWithContentDescription("Passou do teto em R$\u00a0400,00").fetchSemanticsNodes().size)
        Format.hidden = true
        compose.waitForIdle()
        val amount = Regex("""R\$\s?\d""")
        val leaks = SemanticsMatcher("says an amount") { n ->
            n.config.getOrNull(SemanticsProperties.ContentDescription).orEmpty().any { amount.containsMatchIn(it) }
        }
        assertEquals(0, compose.onAllNodes(leaks, useUnmergedTree = true).fetchSemanticsNodes().size)
    }
}
