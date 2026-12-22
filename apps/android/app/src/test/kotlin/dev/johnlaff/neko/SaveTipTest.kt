package dev.johnlaff.neko

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import dev.johnlaff.neko.data.Saving
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.Action
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.SaveTip
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** The payday's tip: what it says is about the amount it offers, never about another one typed. */
@RunWith(RobolectricTestRunner::class)
@Config(application = android.app.Application::class)
class SaveTipTest {
    @get:Rule val compose = createComposeRule()

    private val view: TodayView = json.decodeFromString(File("src/test/resources/today.json").readText())

    @Composable private fun Tip(s: Saving) {
        val scope = rememberCoroutineScope()
        Column(Modifier.verticalScroll(rememberScrollState())) {
            SaveTip(s, view.savingStep, view.today, Fakes.launcher, remember { Action(scope) }, null, { _, _ -> }, {})
        }
    }

    private fun says(text: String, times: Int) = compose.onAllNodesWithText(text, substring = true).assertCountEquals(times)

    @Test fun anotherAmountTakesTheTipsWordsAway() {
        val s = view.saving!!
        compose.setContent { NekoTheme { Tip(s) } }
        says("ficam pelo menos", 1)
        compose.onNodeWithText("Lançar na Economia").performClick()
        val amount = compose.onNode(hasSetTextAction() and hasContentDescription("Valor"))
        says("Com isso, a reserva cobre", 1)
        amount.performTextReplacement("${s.amount / 100 + 1},00")
        says("Passa do que dá pra guardar hoje", 1)
        says("ficam pelo menos", 0)
        says("Com isso, a reserva cobre", 0)
        amount.performTextReplacement("1,00")
        says("ficam pelo menos", 1)
        says("Com isso, a reserva cobre", 0)
        amount.performTextReplacement("${s.amount / 100},${"%02d".format(s.amount % 100)}")
        says("Com isso, a reserva cobre", 1)
        // Put away with another amount in it, the tip is back to its own.
        amount.performTextReplacement("${s.amount / 100 + 1},00")
        compose.onNodeWithText("Cancelar").performScrollTo().performClick()
        says("ficam pelo menos", 1)
        says("Passa do que", 0)
    }

    @Test fun theOfferThatChangedOpensWithItsOwnWords() {
        val s = view.saving!!
        var offer by mutableStateOf(s)
        compose.setContent { NekoTheme { Tip(offer) } }
        offer = s.copy(amount = s.amount - 100_00)
        compose.onNodeWithText("Lançar na Economia").performClick()
        says("ficam pelo menos", 1)
        says("Passa do que", 0)
    }
}
