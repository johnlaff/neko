package dev.johnlaff.neko

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.Density
import dev.johnlaff.neko.data.MiaNote
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.MiaLine
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.PrevistoReview
import dev.johnlaff.neko.ui.TodayState
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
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

    /** The cross stands on its own: a tap on the end of Mia's words opens her, never puts the line away. */
    @Test fun aTapOnMiasWordsNeverPutsTheLineAway() {
        val done = mutableListOf<String>()
        val note = MiaNote("vigia:1", "vigia", "Cobrança repetida", texto = "palavra ".repeat(40))
        compose.setContent { NekoTheme { MiaLine(note, { done += "abriu" }, { done += "dispensou" }) } }
        val words = compose.onNodeWithText("palavra", substring = true, useUnmergedTree = true)
        words.performTouchInput { click(Offset(width - 2f, 2f)) }
        assertEquals(listOf("abriu"), done)
        val cross = compose.onNodeWithContentDescription("Dispensar", useUnmergedTree = true).fetchSemanticsNode()
        assertTrue(words.fetchSemanticsNode().boundsInRoot.right <= cross.parent!!.boundsInRoot.left)
    }

    /** At 200% on a narrow phone, the Diário previsto's two answers take a line each, whole. */
    @Test fun withLargeTextTheReviewsAnswersStandOneUnderTheOther() {
        compose.setContent {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, 2f)) {
                NekoTheme { PrevistoReview(view.previsto, writing = true, Fakes.launcher) }
            }
        }
        val use = compose.onNodeWithText("Usar R$", substring = true).fetchSemanticsNode().boundsInRoot
        val keep = compose.onNodeWithText("Manter").fetchSemanticsNode().boundsInRoot
        assertTrue(keep.top >= use.bottom)
        assertEquals(use.width, keep.width)
    }
}
