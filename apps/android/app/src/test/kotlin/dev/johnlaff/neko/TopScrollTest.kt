package dev.johnlaff.neko

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.WindowInsets
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performSemanticsAction
import androidx.core.graphics.Insets
import androidx.core.view.WindowInsetsCompat
import com.github.takahirom.roborazzi.captureRoboImage
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.TodayState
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
}
