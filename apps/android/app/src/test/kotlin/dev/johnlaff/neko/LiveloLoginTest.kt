package dev.johnlaff.neko

import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import dev.johnlaff.neko.data.PointsReading
import dev.johnlaff.neko.ui.LiveloPage
import dev.johnlaff.neko.ui.LiveloStep
import dev.johnlaff.neko.ui.LiveloVisit
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.settledReading
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Pontos Livelo › Ver na Livelo: the way in and out of Livelo's site, without its site. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-xhdpi", application = android.app.Application::class)
class LiveloLoginTest {
    @get:Rule val compose = createComposeRule()

    private val home = "https://www.livelo.com.br/"
    private val signIn = "https://acesso.livelo.com.br/auth/realms/LIV_PF/protocol/openid-connect/auth?client_id=x"
    private val back = "https://www.livelo.com.br/redirect-login-page?state=%2Fextrato&code=abc"

    private fun page(points: String) =
        "Total de pontos\n48.250\nAtualizado em 05/10/2026, às 08:20\nPontos a expirar\n$points\nA partir de 31/01/2027"

    @Test fun aVisitGoesFromTheSiteToTheSignInAndTheStatement() {
        val v = LiveloVisit()
        v.opened(home)
        assertEquals(LiveloStep.Opening to "www.livelo.com.br", v.step to v.host)
        // The sign-in starts once, from the site's first page.
        assertTrue(v.startsAt(home))
        v.opened(signIn)
        assertFalse(v.startsAt(signIn))
        assertEquals(LiveloStep.SignIn to "acesso.livelo.com.br", v.step to v.host)
        // A wrong password answers on the same page.
        v.refused()
        v.opened(signIn)
        assertEquals(LiveloStep.SignIn, v.step)
        v.opened(back)
        assertFalse(v.startsAt(back))
        v.opened("https://www.livelo.com.br/extrato")
        assertEquals(LiveloStep.Reading, v.step)
        v.refused()
        assertEquals(LiveloStep.Unread, v.step)
    }

    @Test fun aSignInThatLiveloRefusesOrThatGoesRoundEnds() {
        val refused = LiveloVisit()
        refused.opened(signIn)
        refused.opened("https://www.livelo.com.br/redirect-login-page?error=access_denied")
        assertEquals(LiveloStep.Unread, refused.step)
        val round = LiveloVisit()
        round.opened(signIn)
        repeat(3) { round.opened(back) }
        assertEquals(LiveloStep.Reading, round.step)
        round.opened(back)
        assertEquals(LiveloStep.Unread, round.step)
        // The page may go on behind; the visit is over.
        round.opened(back)
        assertEquals(LiveloStep.Unread, round.step)
    }

    @Test fun theNumbersCountOnceTheySettle() = runTest {
        val said = ArrayDeque(listOf("", "Preparando...", page("0"), page("1.200"), page("1.200")))
        assertEquals(PointsReading(48_250, PointsReading.Expiring(1_200, "2027-01-31")), settledReading { said.removeFirst() })
        assertTrue(said.isEmpty())
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test fun aPageThatNeverSaysThemIsGivenUp() = runTest {
        assertNull(settledReading { "Preparando..." })
        assertEquals(60_000L, currentTime)
    }

    /** Livelo's page is only there while the owner needs it: read or refused, it goes, and its session with it. */
    @Test fun livelosPageLeavesAsSoonAsItIsRead() {
        var step by mutableStateOf(LiveloStep.SignIn)
        var retried = 0
        var closed = 0
        compose.setContent { NekoTheme { LiveloPage(step, "acesso.livelo.com.br", { closed++ }, { retried++ }) { Text("CPF") } } }
        compose.onNodeWithText("acesso.livelo.com.br").assertExists()
        compose.onNodeWithText("CPF").assertExists()
        step = LiveloStep.Reading
        compose.onNodeWithText("Lendo saldo e vencimento").assertExists()
        step = LiveloStep.Saving
        compose.onNodeWithText("Lendo saldo e vencimento").assertExists()
        compose.onNodeWithText("CPF").assertDoesNotExist()
        step = LiveloStep.Unsaved
        compose.onNodeWithText("O Neko não guardou a leitura").assertExists()
        step = LiveloStep.Unread
        compose.onNodeWithText("A Livelo não mostrou o vencimento").assertExists()
        compose.onNodeWithText("Tentar de novo").performClick()
        compose.onNodeWithText("Agora não").performClick()
        compose.onNodeWithText("Fechar").performClick()
        assertEquals(1 to 2, retried to closed)
    }
}
