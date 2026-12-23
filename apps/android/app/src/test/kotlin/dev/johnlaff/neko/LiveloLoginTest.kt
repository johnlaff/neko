package dev.johnlaff.neko

import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.ComponentDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.view.children
import dev.johnlaff.neko.data.PointsReading
import dev.johnlaff.neko.data.SentReading
import dev.johnlaff.neko.ui.LiveloLogin
import dev.johnlaff.neko.ui.LiveloPage
import dev.johnlaff.neko.ui.LiveloStep
import dev.johnlaff.neko.ui.LiveloVisit
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.listed
import dev.johnlaff.neko.ui.settledReading
import java.time.Duration
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog
import org.robolectric.shadows.ShadowSystemClock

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
        // Uncovered once painted, not before.
        assertEquals(LiveloStep.Opening, v.step)
        v.shown(signIn)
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

    @Test fun aSiteThatDoesNotOpenIsNotTheOneThatDoesNotSay() {
        val slow = LiveloVisit()
        slow.opened(home)
        slow.refused()
        assertEquals(LiveloStep.Unopened, slow.step)
        // Without a connection the sign-in page has no words of its own.
        val dropped = LiveloVisit()
        dropped.opened(signIn)
        dropped.shown(signIn)
        dropped.dropped()
        assertEquals(LiveloStep.Unopened, dropped.step)
    }

    @Test fun aPageThatIsNotLivelosEndsTheVisit() {
        listOf("https://example.com/", "http://www.livelo.com.br/", "https://livelo.com.br.example.com/", "https://naolivelo.com.br/").forEach {
            val v = LiveloVisit()
            v.opened(signIn)
            v.shown(signIn)
            v.opened(it)
            assertEquals(it, LiveloStep.Unread, v.step)
        }
        val v = LiveloVisit()
        v.opened("https://livelo.com.br/")
        assertEquals(LiveloStep.Opening, v.step)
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

    private val sum = PointsReading.Expiring(1_215, "2027-01-31")

    @Test fun theListIsReadAPageAtATimeUntilItMakesTheSum() = runTest {
        val pages = listOf("", "31/01/2027 - 1.200 pontos\n02/02/2027 - 7 pontos", "09/02/2027 - 8 pontos")
        var at = 0
        var taps = 0
        val read = listed(sum, { pages[at] }) {
            taps++
            if (at < pages.lastIndex) at++
        }
        assertEquals(
            sum.copy(dates = listOf(PointsReading.Lapse("2027-01-31", 1_200), PointsReading.Lapse("2027-02-02", 7), PointsReading.Lapse("2027-02-09", 8))),
            read,
        )
        assertEquals(3, taps)
    }

    /** A page that takes long to turn is not tapped again, which would skip the one after it. */
    @Test fun aSlowPageIsTappedOnce() = runTest {
        val said = ArrayDeque(listOf("31/01/2027 - 1.200", "31/01/2027 - 1.200", "31/01/2027 - 1.200", "31/01/2027 - 1.200", "09/02/2027 - 15"))
        var taps = 0
        assertEquals(2, listed(sum, { if (said.size > 1) said.removeFirst() else said.first() }) { taps++ }.dates?.size)
        assertEquals(2, taps)
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test fun withoutTheListTheSumIsKept() = runTest {
        assertEquals(sum, listed(sum, { "" }) {})
        assertEquals(20_000L, currentTime)
        // Nor with one that says something else, which ends the wait.
        assertEquals(sum, listed(sum, { "Nenhum ponto a expirar" }) {})
        assertEquals(sum, listed(sum, { "31/01/2027 - 9.000" }) {})
        assertTrue(currentTime < 21_000L)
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
        step = LiveloStep.Unopened
        compose.onNodeWithText("A Livelo não abriu").assertExists()
        compose.onNodeWithText("Tentar de novo").performClick()
        compose.onNodeWithText("Agora não").performClick()
        compose.onNodeWithText("Fechar").performClick()
        assertEquals(1 to 2, retried to closed)
    }

    private fun View.webView(): WebView? =
        this as? WebView ?: (this as? ViewGroup)?.children?.firstNotNullOfOrNull { it.webView() }

    /** The page the app put on screen, whose site the test plays. */
    private fun site(): WebView {
        compose.waitForIdle()
        return checkNotNull(ShadowDialog.getLatestDialog().window?.decorView?.webView())
    }

    private fun WebView.opens(url: String) = compose.runOnUiThread {
        loadUrl(url)
        shadowOf(this).pushEntryToHistory(url)
        webViewClient.onPageStarted(this, url, null)
        webViewClient.onPageFinished(this, url)
    }

    /** What the statement says each time the app looks. */
    private fun WebView.says(text: String, every: Long = 1_600) = repeat(2) {
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(every)
        compose.waitForIdle()
        compose.runOnUiThread { shadowOf(this).lastEvaluatedJavascriptCallback.onReceiveValue(JsonPrimitive(text).toString()) }
    }

    @Test fun aReadingIsSentOnceAndAgainAsTheSameOne() {
        val sent = mutableListOf<SentReading>()
        val answers = mutableListOf<(Boolean) -> Unit>()
        var open by mutableStateOf(true)
        compose.setContent {
            NekoTheme { if (open) LiveloLogin({ read, after -> sent += read; answers += after }) { open = false } }
        }
        val site = site()
        site.opens(signIn)
        compose.onNodeWithText("acesso.livelo.com.br").assertExists()
        site.opens(back)
        site.opens("https://www.livelo.com.br/extrato")
        site.says(page("1.200"))
        compose.waitForIdle()
        ShadowSystemClock.advanceBy(Duration.ofSeconds(10))
        site.says("31/01/2027 - 1.200 pontos", every = 300)
        compose.mainClock.advanceTimeBy(300)
        compose.waitForIdle()
        val day = PointsReading.Lapse("2027-01-31", 1_200)
        assertEquals(listOf(PointsReading(48_250, PointsReading.Expiring(1_200, "2027-01-31", listOf(day)))), sent.map { it.read })
        // Counted from the balance, not from the end of the list.
        assertEquals(10, sent[0].ago)
        assertTrue(shadowOf(site).wasDestroyCalled())
        ShadowSystemClock.advanceBy(Duration.ofSeconds(90))
        compose.runOnUiThread { answers.last()(false) }
        compose.onNodeWithText("Tentar de novo").performClick()
        compose.waitForIdle()
        // The same reading, with the time it waited.
        assertEquals(sent[0].copy(ago = sent[1].ago), sent[1])
        assertEquals(90, sent[1].ago - sent[0].ago)
        // The owner leaves and comes back before the answer: it does not close the new visit.
        compose.onNodeWithText("Fechar").performClick()
        compose.waitForIdle()
        assertFalse(open)
        open = true
        compose.waitForIdle()
        compose.runOnUiThread { answers.last()(true) }
        compose.waitForIdle()
        assertTrue(open)
    }

    @Test fun backGoesToTheSignInBeforeItLeaves() {
        var open by mutableStateOf(true)
        compose.setContent { NekoTheme { if (open) LiveloLogin({ _, _ -> }) { open = false } } }
        val site = site()
        site.opens(home)
        site.opens(signIn)
        site.opens("https://acesso.livelo.com.br/auth/realms/LIV_PF/login-actions/reset-credentials")
        fun back() {
            compose.waitForIdle()
            compose.runOnUiThread { (ShadowDialog.getLatestDialog() as ComponentDialog).onBackPressedDispatcher.onBackPressed() }
            compose.waitForIdle()
        }
        back()
        assertTrue(open)
        assertEquals(1, shadowOf(site).goBackInvocations)
        back()
        assertFalse(open)
    }
}
