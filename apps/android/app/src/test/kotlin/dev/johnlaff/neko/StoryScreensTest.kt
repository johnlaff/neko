package dev.johnlaff.neko

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import com.github.takahirom.roborazzi.captureRoboImage
import com.github.takahirom.roborazzi.captureScreenRoboImage
import dev.johnlaff.neko.data.MonthsView
import dev.johnlaff.neko.data.Story
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.share.WinCard
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.MesScreen
import dev.johnlaff.neko.ui.MonthAsk
import dev.johnlaff.neko.ui.ScreenState
import dev.johnlaff.neko.ui.StoryScreen
import dev.johnlaff.neko.ui.TodayState
import dev.johnlaff.neko.ui.pictureOf
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * "Virar o mês" and the moments (specs/009-momentos), every page of every story, from the contract
 * the site's tests write (stories.json).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "xxhdpi", application = android.app.Application::class)
@OptIn(com.github.takahirom.roborazzi.ExperimentalRoborazziApi::class)
class StoryScreensTest {
    @get:Rule val compose = createComposeRule()

    private val stories: Map<String, Story> = json.decodeFromString(File("src/test/resources/stories.json").readText())
    private val today = readJson(File("src/test/resources/today.json"), TodayView.serializer())
    private val months = readJson(File("src/test/resources/months.json"), MonthsView.serializer())

    @org.junit.After fun showValues() {
        Format.hidden = false
    }

    private fun print(name: String, story: String, page: Int = 0, night: Boolean = true, device: Device = Device.Phone) {
        val stress = if (device == Device.Phone) "" else "stress/"
        compose.shot("screenshots/${stress}historia-$name.png", night, device) { StoryScreen(stories.getValue(story), {}, page = page) }
    }

    @Test fun mes1Dark() = print("mes-1-dark", "mes")
    @Test fun mes1Light() = print("mes-1-light", "mes", night = false)
    @Test fun mes2Dark() = print("mes-2-dark", "mes", 1)
    @Test fun mes3Dark() = print("mes-3-dark", "mes", 2)
    @Test fun economia1Dark() = print("economia-1-dark", "economia")
    @Test fun economia3Dark() = print("economia-3-dark", "economia", 2)
    @Test fun ano1Dark() = print("ano-1-dark", "ano")
    @Test fun ano2Light() = print("ano-2-light", "ano", 1, night = false)
    @Test fun ano3Dark() = print("ano-3-dark", "ano", 2)
    @Test fun ano4Dark() = print("ano-4-dark", "ano", 3)
    @Test fun ano5Dark() = print("ano-5-dark", "ano", 4)
    @Test fun ano6Dark() = print("ano-6-dark", "ano", 5)
    @Test fun reservaDark() = print("reserva-dark", "reserva")
    @Test fun parcelaDark() = print("parcela-dark", "parcela")
    @Test fun parcelasDark() = print("parcelas-dark", "parcelas")
    @Test fun diasLight() = print("dias-light", "dias", night = false)
    @Test fun tabletDark() = print("tablet", "economia", 2, device = Device.Tablet)
    @Test fun letraGrande() = print("letra-grande", "mes", device = Device.SmallLargeText)
    @Test fun letra200() = print("letra-200", "ano", 3, device = Device.HugeText)
    @Test fun faixa200() = print("faixa-200", "economia", 2, device = Device.HugeText)
    @Test fun parcela200() = print("parcela-200", "parcela", device = Device.HugeText)

    /** What goes out as a picture, seen first, with the switch that lets the amounts in. */
    @Test fun compartilharDark() {
        compose.shot("screenshots/historia-compartilhar-base.png", true) { StoryScreen(stories.getValue("ano"), {}) }
        File("screenshots/historia-compartilhar-base.png").delete()
        compose.onNodeWithContentDescription("Compartilhar").performClick()
        compose.waitUntil(10_000) { compose.onAllNodesWithText("Mostrar valores").fetchSemanticsNodes().isNotEmpty() }
        compose.waitForIdle()
        captureScreenRoboImage("screenshots/historia-compartilhar-dark.png")
    }

    /** The line that waits on Hoje, after the first opening of the day. */
    @Test fun linhaEmHojeDark() = compose.shot("screenshots/hoje-momento-dark.png", true) {
        HojeScreen(TodayState(today.copy(moment = stories.getValue("mes"))), {}, {}, launcher = Fakes.launcher)
    }

    /** A story's last word is the owner's: only the button or the cross closes it. */
    @Test fun turnsByTheButtonAndTheSidesAndClosesOnlyByItsButtons() {
        org.robolectric.RuntimeEnvironment.setQualifiers("+${Device.Phone.qualifiers}")
        var closed = 0
        val story = stories.getValue("mes")
        val titles = story.pages.map { it.title }
        compose.setContent { dev.johnlaff.neko.ui.NekoTheme { StoryScreen(story, { closed++ }) } }
        compose.onNodeWithText(titles[0]).assertIsDisplayed()
        compose.onNodeWithText("Seguir").performClick()
        compose.onNodeWithText(titles[1]).assertIsDisplayed()
        compose.onRoot().performTouchInput { click(centerLeft.copy(x = 10f)) }
        compose.onNodeWithText(titles[0]).assertIsDisplayed()
        // The middle is for reading.
        compose.onRoot().performTouchInput { click(center.copy(y = height * 0.72f)) }
        compose.onNodeWithText(titles[0]).assertIsDisplayed()
        repeat(4) { compose.onRoot().performTouchInput { click(centerRight.copy(x = width - 10f)) } }
        compose.onNodeWithText(titles.last()).assertIsDisplayed()
        assertEquals(0, closed)
        compose.onNodeWithText("Continuar").performClick()
        assertEquals(1, closed)
        compose.onNodeWithContentDescription("Fechar").performClick()
        assertEquals(2, closed)
    }

    /** A finger sideways turns the page, and on a tablet the dimmed sides turn it too. */
    @Test fun turnsByASwipeAndBesideTheCard() {
        org.robolectric.RuntimeEnvironment.setQualifiers("+${Device.Tablet.qualifiers}")
        var closed = 0
        val story = stories.getValue("mes")
        val titles = story.pages.map { it.title }
        compose.setContent { dev.johnlaff.neko.ui.NekoTheme { StoryScreen(story, { closed++ }) } }
        compose.onRoot().performTouchInput { click(centerRight.copy(x = width - 10f)) }
        compose.onNodeWithText(titles[1]).assertIsDisplayed()
        compose.onRoot().performTouchInput { swipe(center, center.copy(x = centerX + 300f), 200) }
        compose.onNodeWithText(titles[0]).assertIsDisplayed()
        compose.onRoot().performTouchInput { swipe(center, center.copy(x = centerX - 300f), 200) }
        compose.onNodeWithText(titles[1]).assertIsDisplayed()
        assertEquals(0, closed)
    }

    /** A phone on its side: each page opens at its title, under a × that stays. */
    @Test fun aShortWindowOpensEachPageAtItsTitle() {
        org.robolectric.RuntimeEnvironment.setQualifiers("+w844dp-h390dp")
        val story = stories.getValue("mes")
        compose.setContent { dev.johnlaff.neko.ui.NekoTheme { StoryScreen(story, {}) } }
        compose.onNodeWithText("Seguir").performScrollTo().performClick()
        compose.onNodeWithText(story.pages[1].title).assertIsDisplayed()
        compose.onNodeWithContentDescription("Fechar").assertIsDisplayed()
    }

    /** With the values hidden no page says an amount, on screen or to TalkBack. */
    @Test fun hidesEveryAmount() {
        Format.hidden = true
        val shown = androidx.compose.runtime.mutableStateOf(stories.values.first() to 0)
        compose.setContent {
            dev.johnlaff.neko.ui.NekoTheme {
                androidx.compose.runtime.key(shown.value) { StoryScreen(shown.value.first, {}, page = shown.value.second) }
            }
        }
        val amount = Regex("""R\$\s?\d""")
        for (s in stories.values) for (i in s.pages.indices) {
            shown.value = s to i
            compose.waitForIdle()
            val said = compose.onAllNodes(androidx.compose.ui.test.SemanticsMatcher("any") { true }, useUnmergedTree = true).fetchSemanticsNodes().flatMap { n ->
                n.config.map { (k, v) -> "${k.name}: $v" }
            }
            assertEquals("${s.id} page $i", emptyList<String>(), said.filter { amount.containsMatchIn(it) })
        }
    }

    /** A store's name may carry an amount: hidden everywhere the story says it. */
    @Test fun hidesAnAmountInAStoresName() {
        val s = dev.johnlaff.neko.data.json.let {
            it.decodeFromString<Story>(it.encodeToString(stories.getValue("parcela")).replace("Celular da Vila", "Recarga R$ 57,00"))
        }
        val hidden = dev.johnlaff.neko.data.json.encodeToString(dev.johnlaff.neko.ui.hiddenStory(s))
        assertTrue("Recarga R$" in hidden)
        assertFalse(hidden, "57,00" in hidden)
        assertEquals(s.pages.size, dev.johnlaff.neko.ui.hiddenStory(s).pages.size)
        Format.hidden = true
        compose.setContent { dev.johnlaff.neko.ui.NekoTheme { StoryScreen(s, {}) } }
        val amount = androidx.compose.ui.test.hasText("57,00", substring = true) or
            androidx.compose.ui.test.hasContentDescription("57,00", substring = true)
        assertEquals(0, compose.onAllNodes(amount, useUnmergedTree = true).fetchSemanticsNodes().size)
    }

    /** The line tells and lets go, each by its own press. */
    @Test fun theLineOnHojeOpensOrGoes() {
        var opened: Story? = null
        var gone: String? = null
        val s = stories.getValue("mes")
        compose.setContent {
            dev.johnlaff.neko.ui.NekoTheme {
                HojeScreen(TodayState(today.copy(moment = s)), {}, {}, launcher = Fakes.launcher, onMoment = { opened = it }, onMomentGone = { gone = it })
            }
        }
        compose.onNodeWithContentDescription("Dispensar").performClick()
        assertEquals(s.id, gone)
        assertEquals(null, opened)
        compose.onNodeWithContentDescription(s.name).performClick()
        assertEquals(s.id, opened?.id)
    }

    /** The moments told in the last week, to see again on today's month. */
    @Test fun reverNoMesDark() = compose.shot("screenshots/mes-rever-dark.png", true) {
        MesScreen(ScreenState(months.copy(moments = listOf(stories.getValue("reserva"), stories.getValue("parcelas")))), onSimular = {}) {}
    }

    /** A closed month opens its own story; today's month, the ones told lately, their amounts hidden. */
    @Test fun mesOpensItsStories() {
        org.robolectric.RuntimeEnvironment.setQualifiers("+w412dp-h2400dp")
        Format.hidden = true
        var opened: Story? = null
        val again = stories.getValue("reserva").copy(name = "A reserva chegou a R$\u00a03.000,00")
        val ask = androidx.compose.runtime.mutableStateOf<MonthAsk?>(null)
        compose.setContent {
            dev.johnlaff.neko.ui.NekoTheme {
                MesScreen(ScreenState(months.copy(moments = listOf(again))), open = ask.value, onStory = { opened = it }) {}
            }
        }
        compose.onNodeWithText("A reserva chegou a R$\u00a0••••").performClick()
        assertEquals(again.id, opened?.id)
        ask.value = MonthAsk("2026-09")
        compose.waitForIdle()
        compose.onNodeWithText("Ver o resumo de setembro").performClick()
        assertEquals("mes:2026-09", opened?.id)
        compose.onNodeWithText("A reserva chegou a R$\u00a0••••").assertDoesNotExist()
    }

    /** The picture says the achievement; the amounts go only when asked for. */
    @Test fun thePictureHasNoAmountUnlessAsked() {
        for (s in stories.values) for (p in s.pages.filter { it.share != null }) {
            val without = pictureOf(p, s.label, false)
            val words = listOf(without.title, without.note) + without.lines
            assertFalse("${s.id}: $words", words.any { Format.moneyIn(it).isNotEmpty() || "R$" in it })
            assertEquals(listOf(p.title), pictureOf(p, s.label, true).lines)
        }
        val ano = stories.getValue("ano").pages.first()
        val p = pictureOf(ano, "Seu 2026", false)
        assertTrue(p.bars.isNotEmpty())
        WinCard.draw(org.robolectric.RuntimeEnvironment.getApplication(), p.title, p.lines, p.note, p.bars)
            .captureRoboImage("screenshots/share/retrospectiva.png")
    }
}
