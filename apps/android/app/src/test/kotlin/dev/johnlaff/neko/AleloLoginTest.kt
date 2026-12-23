package dev.johnlaff.neko

import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.view.children
import dev.johnlaff.neko.data.SentVouchers
import dev.johnlaff.neko.ui.AleloLogin
import dev.johnlaff.neko.ui.AleloPage
import dev.johnlaff.neko.ui.AleloVisit
import dev.johnlaff.neko.ui.CardsRead
import dev.johnlaff.neko.ui.LiveloVisit
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.SiteStep
import dev.johnlaff.neko.ui.forgetSites
import dev.johnlaff.neko.ui.readCards
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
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

/** Alelo › Ver na Alelo: the way in and out of Alelo's site, without its site. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-xhdpi", application = android.app.Application::class)
class AleloLoginTest {
    @get:Rule val compose = createComposeRule()

    private val home = "https://www.meualelo.com.br/"
    private val signIn = "https://login.alelo.com.br/authenticationendpoint/login.do?client_id=x"
    private val inside = "https://www.meualelo.com.br/home"

    private fun statement(last4: String, name: String) =
        "•••• $last4\nAlelo $name\nSaldo disponível\nR$ 10,00\nÚltimo benefício\n30/09/2026 - R$ 880,00\nPróximo benefício\nA confirmar\nLOJA\n05/10/2026\n- R$ 1,90"

    private fun visited(vararg cards: String, failed: String? = null, done: Boolean = true) = buildJsonObject {
        putJsonArray("cards") { cards.forEach { add(it) } }
        put("done", done)
        put("where", "card 1 of 2")
        put("served", true)
        if (failed != null) put("failed", failed)
    }.toString()

    private val both = visited(statement("2222", "Refeição"), statement("1111", "Alimentação"))

    @Test fun aVisitGoesFromTheSiteToTheSignInAndTheCards() {
        val v = AleloVisit()
        v.opened(home)
        assertEquals(SiteStep.Opening to "www.meualelo.com.br", v.step to v.host)
        v.opened(signIn)
        assertEquals(SiteStep.Opening, v.step)
        v.shown(signIn)
        assertEquals(SiteStep.SignIn to "login.alelo.com.br", v.step to v.host)
        // A forgotten password may be on the site itself: the owner is still to sign in.
        v.opened("https://www.meualelo.com.br/recuperar-senha")
        assertEquals(SiteStep.SignIn, v.step)
        // The site goes on to the cards without loading another page.
        v.moved(inside)
        assertEquals(SiteStep.Reading, v.step)
        v.moved("https://www.meualelo.com.br/extrato/1")
        assertEquals(SiteStep.Reading, v.step)
        v.refused()
        assertEquals(SiteStep.Unread, v.step)
    }

    /** Alelo's first page is a welcome: the sign-in only comes once its button is tapped. */
    @Test fun theWelcomeIsTappedAndIsTheOwnersWhenThatDoesNotDo() {
        val v = AleloVisit("tap")
        v.opened(home)
        v.shown(home)
        assertEquals("tap", v.onLoaded(home))
        assertEquals(SiteStep.Opening, v.step)
        v.waited()
        assertEquals(SiteStep.SignIn to "www.meualelo.com.br", v.step to v.host)
        assertNull(v.onLoaded(home))
        // A slow one is shown as soon as it comes.
        val slow = AleloVisit("tap")
        slow.opened(home)
        slow.waited()
        assertEquals(SiteStep.Opening, slow.step)
        slow.shown(home)
        assertEquals(SiteStep.SignIn, slow.step)
        // Signed in, the same address is on its way to the cards.
        slow.opened(signIn)
        slow.shown(signIn)
        slow.opened("$home?code=abc")
        slow.shown("$home?code=abc")
        assertEquals(SiteStep.Reading, slow.step)
        assertNull(slow.onLoaded("$home?code=abc"))
    }

    @Test fun comingBackFromTheSignInCoversThePageAtOnce() {
        val v = AleloVisit()
        v.opened(signIn)
        v.shown(signIn)
        v.opened("https://www.meualelo.com.br/?code=abc&session_state=x")
        assertEquals(SiteStep.Reading, v.step)
        // Alelo asks for the password again: the page is the owner's once more.
        v.opened(signIn)
        v.shown(signIn)
        assertEquals(SiteStep.SignIn, v.step)
    }

    @Test fun aPageThatIsNotAlelosEndsTheVisit() {
        listOf("https://example.com/", "http://www.meualelo.com.br/", "http://www.meualelo.com.br/home", "https://alelo.com.br.example.com/", "https://naoalelo.com.br/").forEach {
            val v = AleloVisit()
            v.opened(signIn)
            v.shown(signIn)
            v.opened(it)
            assertEquals(it, SiteStep.Unread, v.step)
        }
    }

    @Test fun theCardsCountOnceTheVisitEnds() = runTest {
        val said = ArrayDeque(listOf(null, visited(statement("2222", "Refeição"), done = false), both))
        assertEquals(listOf("refeicao", "alimentacao"), (readCards { said.removeFirst() } as CardsRead.Whole).cards.map { it.kind })
    }

    /** A card left out would look like one the owner no longer has. */
    @Test fun oneCardNotReadIsNoReading() = runTest {
        mapOf(
            visited() to "no cards, card 1 of 2",
            visited(statement("2222", "Refeição"), failed = "no statement") to "no statement, card 1 of 2",
            visited(statement("2222", "Refeição"), "•••• 1111\nAlelo Alimentação") to "card 2 no balance, card 1 of 2",
        ).forEach { (said, why) -> assertEquals(CardsRead.Stopped(why, served = true), readCards { said }) }
        assertEquals(CardsRead.Stopped("not the visit's words", served = false), readCards { """{"cards": "nenhum", "done": true}""" })
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test fun aVisitThatNeverEndsIsGivenUp() = runTest {
        assertEquals(CardsRead.Stopped("too long, nothing said", served = false), readCards { null })
        assertEquals(120_000L, currentTime)
        assertEquals(CardsRead.Stopped("too long, card 1 of 2", served = true), readCards { visited(done = false) })
    }

    @Test fun aFailureSaysWhatStillHolds() {
        var source by mutableStateOf("Lido na Alelo em 28 set, 19:05")
        compose.setContent { NekoTheme { AleloPage(SiteStep.Unread, "www.meualelo.com.br", source, {}, {}, {}) { Text("Site") } } }
        compose.onNodeWithText("Site").assertDoesNotExist()
        compose.onNodeWithText("Continua valendo a leitura de 28 set, 19:05.").assertExists()
        source = "Lido na Alelo hoje, 08:20"
        compose.onNodeWithText("Continua valendo a leitura de hoje, 08:20.").assertExists()
        source = ""
        compose.onNodeWithText("Confira se o site da Alelo está abrindo e tente de novo.").assertExists()
    }

    /** The next reading asks for no password while the last one ended well; what stopped a visit goes. */
    @Test fun theSignInStaysUnlessItStoppedTheVisit() {
        fun visit(vararg steps: AleloVisit.() -> Unit) = AleloVisit().apply { opened(home); steps.forEach { it() } }
        val asked: AleloVisit.() -> Unit = { shown(this@AleloLoginTest.signIn) }
        val reading: AleloVisit.() -> Unit = { moved(inside) }
        assertTrue(visit().stays)
        assertTrue(visit(reading).stays)
        assertTrue(visit(reading, { saving() }).stays)
        assertTrue(visit(reading, { saving() }, { unsaved() }).stays)
        // No connection says nothing about the sign-in.
        assertTrue(visit({ dropped(-2) }).stays)
        assertTrue(visit(reading, { dropped(-2) }).stays)
        assertFalse(visit({ refused() }).stays)
        // The site took the sign-in and gave a card's movements: what failed after it is not the sign-in.
        assertFalse(visit(reading, { unread("no cards", served = false) }).stays)
        assertTrue(visit(reading, { unread("no way back", served = true) }).stays)
        assertFalse(visit(asked).stays)
        // A password typed wrong before the right one takes nothing from it.
        assertTrue(visit(asked, { refused() }, reading, { saving() }).stays)
        assertFalse(LiveloVisit().stays)
    }

    /** The address of a page of the site can come with an error and the cards still be there. */
    @Test fun anErrorAfterTheSignInIsTheCardsToTell() {
        val v = AleloVisit().apply { opened(home); answered(404) }
        assertEquals(SiteStep.Unopened, v.step)
        val inside = AleloVisit().apply { moved(inside); answered(404) }
        assertEquals(SiteStep.Reading, inside.step)
        inside.unread("no cards", served = false)
        assertEquals(SiteStep.Unread, inside.step)
    }

    /** The owner sends how it went without a word of theirs in it. */
    @Test fun theDetailsHoldNothingOfTheOwners() {
        val v = AleloVisit().apply {
            opened(home)
            opened("${this@AleloLoginTest.signIn}&username=11122233344")
            opened("$home?code=segredo&state=x")
            moved(inside)
            moved("https://www.meualelo.com.br/extrato/987654")
            moved("https://www.meualelo.com.br/eyJhbGciOi/x")
            unread("no answer, card 1 of 3", served = false)
        }
        assertEquals(
            listOf(
                "https://www.meualelo.com.br/",
                "https://login.alelo.com.br/authenticationendpoint",
                "https://www.meualelo.com.br/ signed in",
                "https://www.meualelo.com.br/home",
                "https://www.meualelo.com.br/extrato",
                "https://www.meualelo.com.br/*",
                "no answer, card 1 of 3",
            ),
            v.details.lines().map { it.substringAfter("s ") },
        )
    }

    @Test fun aFailureCanBeCopiedAndSaysSo() {
        var copied = 0
        compose.setContent { NekoTheme { AleloPage(SiteStep.Unread, "www.meualelo.com.br", "", {}, {}, { copied++ }) {} } }
        compose.onNodeWithText("Copiar detalhes do erro").performClick()
        compose.onNodeWithText("Detalhes copiados, sem valores nem lojas. Cole onde for pedir ajuda.").assertExists()
        assertEquals(1, copied)
    }

    private val cookies get() = CookieManager.getInstance()

    private fun View.webView(): WebView? =
        this as? WebView ?: (this as? ViewGroup)?.children?.firstNotNullOfOrNull { it.webView() }

    @Test fun theCardsAreSentAndThePageLeaves() {
        val sent = mutableListOf<SentVouchers>()
        var open by mutableStateOf(true)
        compose.setContent {
            NekoTheme { if (open) AleloLogin("", { read, after -> sent += read; after(true) }) { open = false } }
        }
        compose.waitForIdle()
        val site = checkNotNull(ShadowDialog.getLatestDialog().window?.decorView?.webView())
        fun opens(url: String) = compose.runOnUiThread {
            site.loadUrl(url)
            shadowOf(site).pushEntryToHistory(url)
            site.webViewClient.onPageStarted(site, url, null)
            site.webViewClient.onPageFinished(site, url)
        }
        cookies.setCookie(signIn, "signed=in")
        opens(home)
        assertTrue(shadowOf(site).lastEvaluatedJavascript.contains("nekoEntrar"))
        opens(signIn)
        compose.onNodeWithText("login.alelo.com.br").assertExists()
        opens(home)
        compose.runOnUiThread {
            shadowOf(site).pushEntryToHistory(inside)
            site.webViewClient.doUpdateVisitedHistory(site, inside, false)
        }
        compose.onNodeWithText("Lendo Refeição e Alimentação").assertExists()
        listOf(null, both).forEach { said ->
            compose.waitForIdle()
            compose.mainClock.advanceTimeBy(1_100)
            compose.waitForIdle()
            compose.runOnUiThread { shadowOf(site).lastEvaluatedJavascriptCallback.onReceiveValue(said?.let { JsonPrimitive(it).toString() } ?: "null") }
        }
        compose.waitForIdle()
        assertEquals(listOf("2222", "1111"), sent.single().cards.map { it.last4 })
        assertTrue(shadowOf(site).wasDestroyCalled())
        assertFalse(open)
        assertEquals("signed=in", cookies.getCookie(signIn))
        forgetSites()
        assertNull(cookies.getCookie(signIn))
    }
}
