package dev.johnlaff.neko

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import dev.johnlaff.neko.data.ScenarioChange
import dev.johnlaff.neko.data.ScenarioView
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.SimularScreen
import java.io.IOException
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Simular without a connection: what a change does is never the answer to another amount. */
@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class, qualifiers = "w411dp-h1200dp")
class SimularOfflineTest {
    @get:Rule val compose = createComposeRule()

    private fun says(text: String, times: Int) = compose.onAllNodesWithText(text, substring = true).assertCountEquals(times)

    @Test fun anAmountWithNoAnswerShowsNoEffectAndAsksAgain() {
        var online = false
        val ask: suspend (List<ScenarioChange>) -> List<ScenarioView> = { if (online) listOf(Fakes.purchase) else throw IOException() }
        compose.setContent {
            NekoTheme { SimularScreen(ask, {}, start = Fakes.purchase, startRows = Fakes.scenarioRows.take(1), startOpen = 0) }
        }
        says("se for só essa compra", 1)
        compose.onAllNodes(hasSetTextAction()).onFirst().performTextReplacement("700,00")
        // While the typing settles, the last amount's effect is not read as this one's.
        says("se for só essa compra", 0)
        compose.mainClock.advanceTimeBy(1_000)
        says("Sem conexão: a simulação não mudou.", 1)
        // The row behind the sheet is right, only not answered yet.
        says("Fora da conta", 0)
        online = true
        compose.onAllNodesWithText("Tentar de novo").onFirst().performClick()
        compose.waitForIdle()
        says("se for só essa compra", 1)
        says("Sem conexão", 0)
    }
}
