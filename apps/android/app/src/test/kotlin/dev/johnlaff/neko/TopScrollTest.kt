package dev.johnlaff.neko

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.WindowInsets
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.Density
import androidx.core.graphics.Insets
import androidx.core.view.WindowInsetsCompat
import com.github.takahirom.roborazzi.captureRoboImage
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.Launcher
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.TodayState
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import kotlin.math.abs

/** Hoje's coloured top as it scrolls up under a phone's status bar. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-night-xxhdpi", application = android.app.Application::class)
@OptIn(com.github.takahirom.roborazzi.ExperimentalRoborazziApi::class)
class TopScrollTest {
    @get:Rule val compose = createComposeRule()

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())

    /** The status bar's height in px: 40 dp at xxhdpi. */
    private val bar = 120

    /**
     * Half way up, the ground behind the clock is the same as right below it: no band of another
     * colour cut straight across the top. Read at the left edge, where the top has no words.
     */
    @Test fun theGroundUnderTheClockHasNoSeam() {
        val insets = WindowInsetsCompat.Builder().setInsets(WindowInsetsCompat.Type.statusBars(), Insets.of(0, bar, 0, 0)).build()
        compose.setContent {
            DeviceConfigurationOverride(DeviceConfigurationOverride.WindowInsets(insets)) {
                NekoTheme {
                    Box(Modifier.background(MaterialTheme.colorScheme.background)) {
                        HojeScreen(TodayState(view.copy(previsto = null)), {}, {}, launcher = Fakes.launcher)
                    }
                }
            }
        }
        compose.onNode(hasScrollToIndexAction()).performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 640f) }
        compose.waitForIdle()
        // The insets come from a view of their own, which is a second root inside the first.
        val screen = compose.onAllNodes(isRoot()).onFirst()
        screen.captureRoboImage("screenshots/hoje-rolando-dark.png")
        val shot = screen.captureToImage().asAndroidBitmap()
        for (y in 1 until bar + 60) {
            val a = shot.getPixel(12, y - 1)
            val b = shot.getPixel(12, y)
            val step = maxOf(abs((a shr 16 and 255) - (b shr 16 and 255)), abs((a shr 8 and 255) - (b shr 8 and 255)), abs((a and 255) - (b and 255)))
            assertTrue("a seam of $step at $y", step <= 4)
        }
    }

    /**
     * A tap on the strip goes back up to the top, never through to the Lançar hidden under it, which
     * would write to the sheet; and a drag that starts on it still scrolls the list.
     */
    @Test fun aTapOnTheStripNeverReachesTheButtonUnderIt() {
        val launched = mutableListOf<String>()
        val launcher = object : Launcher by Fakes.launcher {
            override suspend fun launch(draft: JsonObject, key: String?, adjust: Pair<String, Long>?) = "e".also { launched += draft.toString() }
        }
        compose.setContent {
            NekoTheme {
                Box(Modifier.background(MaterialTheme.colorScheme.background)) { HojeScreen(TodayState(view), {}, {}, launcher = launcher) }
            }
        }
        val list = compose.onNode(hasScrollToIndexAction())
        val button = compose.onAllNodes(hasText("Lançar R\$", substring = true) and hasClickAction()).onFirst()
        fun scroll(by: Float) {
            list.performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, by) }
            compose.waitForIdle()
        }
        // The button's middle in the middle of the strip (about 84 dp tall, at xxhdpi).
        scroll(button.fetchSemanticsNode().positionInRoot.y - 60f)
        val at = button.fetchSemanticsNode().let { it.positionInRoot + Offset(it.size.width / 2f, it.size.height / 2f) }
        val root = compose.onRoot()
        fun top() = button.fetchSemanticsNode().positionInRoot.y
        val before = top()
        root.performTouchInput { swipe(at, at + Offset(0f, 300f), 200) }
        compose.waitForIdle()
        assertTrue("the drag did not scroll the list", top() > before + 100)
        scroll(top() - before)
        root.performTouchInput { click(at) }
        compose.waitForIdle()
        assertEquals(emptyList<String>(), launched)
        assertEquals(1, compose.onAllNodes(hasText("Segunda, 5 de outubro") and isTopRow()).fetchSemanticsNodes().size)
    }

    /** On the first screen, under nothing: the list is back at its top. */
    private fun isTopRow() = SemanticsMatcher("at the top of the screen") { it.positionInRoot.y in 0f..200f }

    /** With the phone's text at 170%, a name of the next days keeps its line whole, the amount under it. */
    @Test fun largeTextKeepsNamesAndAmountsWhole() {
        compose.setContent {
            val density = LocalDensity.current
            CompositionLocalProvider(LocalDensity provides Density(density.density, 1.7f)) {
                NekoTheme {
                    Box(Modifier.background(MaterialTheme.colorScheme.background)) { HojeScreen(TodayState(view.copy(previsto = null)), {}, {}, launcher = Fakes.launcher) }
                }
            }
        }
        compose.onNode(hasScrollToIndexAction()).performScrollToNode(hasText("Próximos 7 dias"))
        compose.onNode(hasScrollToIndexAction()).performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, 4000f) }
        compose.waitForIdle()
        compose.onAllNodes(isRoot()).onFirst().captureRoboImage("screenshots/stress/hoje-semana-letra-grande-dark.png")
        val rows = compose.onAllNodes(hasText("Conta"), useUnmergedTree = true).fetchSemanticsNodes()
        assertTrue(rows.isNotEmpty())
        // The kind stands two lines under the name, the amount between them, on the same left edge.
        val amounts = compose.onAllNodes(hasText("−R$", substring = true), useUnmergedTree = true).fetchSemanticsNodes()
        assertTrue(amounts.any { a -> rows.any { it.positionInRoot.x == a.positionInRoot.x } })
    }
}
