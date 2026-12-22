package dev.johnlaff.neko

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import com.github.takahirom.roborazzi.captureRoboImage
import dev.johnlaff.neko.data.InvoicesView
import dev.johnlaff.neko.data.MonthAmount
import dev.johnlaff.neko.data.Story
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.ui.BankPaint
import dev.johnlaff.neko.ui.FaturasScreen
import dev.johnlaff.neko.ui.HojeScreen
import dev.johnlaff.neko.ui.INSTITUTIONS
import dev.johnlaff.neko.ui.Institution
import dev.johnlaff.neko.ui.NekoTheme
import dev.johnlaff.neko.ui.ScreenState
import dev.johnlaff.neko.ui.StoryScreen
import dev.johnlaff.neko.ui.TodayState
import java.io.File
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * The app's own screens behind the Play listing pictures (apps/android/store/montar.mjs frames
 * them), with the same invented numbers from one picture to the next. Mia's screen and the widgets
 * come from ScreenshotTest (mia2-aperta-dark) and WidgetShotTest, which already use them.
 *
 * Google asks for permission to show other companies' marks, so the cards are of two invented
 * banks, put in the app's table for these pictures only: a real card shows its bank's.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-xxhdpi", application = android.app.Application::class)
class StoreShotsTest {
    @get:Rule val compose = createComposeRule()

    /** `listOf` keeps its items in place but lets one be swapped for another. */
    @Suppress("UNCHECKED_CAST")
    private val table = INSTITUTIONS as MutableList<Institution>
    private val real = INSTITUTIONS.toList()

    private val azul = Institution(
        "azul", listOf("azul"), 0xFF2F6BD8, 0xFFFFFFFF, R.drawable.ic_card,
        BankPaint(
            card = listOf(0xFF2F6BD8, 0xFF2A5CBC, 0xFF1C3F8A),
            dark = listOf(0xFF2A5CBC, 0xFF4D8EF0), light = listOf(0xFF4D8EF0, 0xFF2A5CBC),
        ),
    )
    private val verde = Institution(
        "verde", listOf("verde"), 0xFF17784C, 0xFFFFFFFF, R.drawable.ic_card,
        BankPaint(
            card = listOf(0xFF1A7F50, 0xFF17784C, 0xFF0E5233),
            dark = listOf(0xFF17784C, 0xFF34B97A), light = listOf(0xFF34B97A, 0xFF17784C),
        ),
    )

    @Before fun inventedBanks() {
        table[0] = azul
        table[1] = verde
    }

    @After fun realBanks() = real.forEachIndexed { i, bank -> table[i] = bank }

    private fun read(file: String) = File("src/test/resources/$file").readText().replace("Nubank", "Banco Azul")

    /** A quarter of the ceiling used on the 5th. */
    private val today = json.decodeFromString(TodayView.serializer(), read("today.json")).let {
        it.copy(
            canSpend = it.canSpend!!.copy(
                mode = "cards", pace = "on-pace", budget = 250_000, budgetSource = "configured", paceExpected = 0, paceGap = 0, daysBehind = 0,
                accumulated = 60_000, bills = 45_000, pix = 15_000, left = 190_000, overBy = 0, used = 0, usedPercent = 24, due = "2026-11-30",
            ),
        )
    }

    /** The same day with everything launched: R$ 66,00 more of Pix, the two Diário lines under it. */
    private val closed = today.copy(
        canSpend = today.canSpend!!.copy(accumulated = 66_600, pix = 21_600, left = 183_400, usedPercent = 26),
        nota = null,
        queue = emptyList(),
        ignored = emptyList(),
        launched = today.launched.first().let { ice ->
            listOf(ice.copy(entryId = "feira", title = "Feira do Bairro", amount = 4_250, where = "3 out · Diário"), ice) +
                today.launched.last().copy(changed = false)
        },
        saldo = today.saldo!!.let { it.copy(bank = it.sheet, diff = 0, draft = null) },
        allLaunched = true,
    )

    /**
     * November as Hoje has it and December as Mia does, before her chair's parcel; September a
     * little under October. The mean is the engine's: the months before today's.
     */
    private val invoices = json.decodeFromString(InvoicesView.serializer(), read("invoices.json")).let { v ->
        val totals = mapOf("2026-09" to 404_241L, "2026-11" to 45_000L, "2026-12" to 260_432L)
        val amounts = v.months.associate { m ->
            m.key to m.cards.associate { c -> c.card to c.amount }.let { cards ->
                val total = totals[m.key] ?: return@let cards
                val others = if (m.key == "2026-11") 0L else cards.values.last()
                mapOf(cards.keys.first() to total - others, cards.keys.last() to others)
            }
        }
        val months = v.months.map { m ->
            val cards = m.cards.map { c ->
                c.copy(amount = amounts.getValue(m.key).getValue(c.card), history = v.months.map { MonthAmount(it.key, amounts.getValue(it.key).getValue(c.card)) })
            }.filter { it.amount > 0 }
            m.copy(cards = cards, total = cards.sumOf { it.amount })
        }
        val before = months.filter { it.key < v.today.take(7) }
        v.copy(months = months, average = before.sumOf { it.total } / before.size)
    }

    /** September with no record, as the Worker writes it: what came in, went out, was left and was kept. */
    private val month = json.decodeFromString<Map<String, Story>>(read("stories.json")).getValue("mes").let { s ->
        val page = s.pages.first().let {
            it.copy(
                title = "Com R$ 25.567,28 na conta",
                text = "Entrou R$ 5.000,00 e saiu R$ 4.430,00. Nenhum dia no vermelho.",
                figure = null,
                rows = it.rows.drop(2).map { r -> if (r.label == "Guardado") r.copy(value = "R$ 600,00 · 12%") else r },
            )
        }
        s.copy(pages = listOf(page) + s.pages.drop(1))
    }

    @Test fun hoje() = shot("hoje") { HojeScreen(TodayState(today), {}, {}, launcher = Fakes.launcher) }

    /** Its coloured top with no line from Mia, for the feature graphic. */
    @Test fun hojeTopo() = shot("hoje-topo") { HojeScreen(TodayState(today.copy(nota = null)), {}, {}, launcher = Fakes.launcher) }

    @Test fun diaFechado() = shot("dia-fechado") { HojeScreen(TodayState(closed), {}, {}, launcher = Fakes.launcher) }

    @Test fun faturas() = shot("faturas") { FaturasScreen(ScreenState(invoices), {}, {}) }

    @Test fun virarOMes() = shot("virar-o-mes") { StoryScreen(month, {}) }

    private fun shot(name: String, content: @Composable () -> Unit) {
        dev.johnlaff.neko.ui.Hints.reset(RuntimeEnvironment.getApplication())
        RuntimeEnvironment.setQualifiers("+night")
        compose.setContent {
            NekoTheme { Box(Modifier.background(MaterialTheme.colorScheme.background)) { content() } }
        }
        compose.onRoot().captureRoboImage("screenshots/store/$name.png")
    }
}
