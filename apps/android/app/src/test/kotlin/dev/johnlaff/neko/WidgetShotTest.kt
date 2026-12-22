package dev.johnlaff.neko

import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.TextView
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.core.view.children
import androidx.glance.GlanceId
import androidx.glance.ExperimentalGlanceApi
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.compose
import androidx.glance.appwidget.provideContent
import androidx.test.core.app.ApplicationProvider
import com.github.takahirom.roborazzi.captureRoboImage
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.widget.PREVIEW
import dev.johnlaff.neko.widget.TodayWidget
import dev.johnlaff.neko.widget.WidgetText
import dev.johnlaff.neko.widget.widgetText
import androidx.compose.ui.graphics.Color
import dev.johnlaff.neko.ui.DarkLedger
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.HeroState
import dev.johnlaff.neko.ui.LightLedger
import dev.johnlaff.neko.ui.tone
import org.junit.Assert.assertEquals
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The widgets at the sizes and in the states a launcher shows them, drawn through RemoteViews as the launcher would. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(qualifiers = "w412dp-h915dp-xxhdpi", application = android.app.Application::class)
class WidgetShotTest {
    private val view: TodayView = readJson(File("src/test/resources/today.json"), TodayView.serializer())

    private fun draw(name: String, size: DpSize, night: Boolean, text: WidgetText) {
        val host = lay(size, night, text)
        // No activity hosts a widget here, so draw it straight to a bitmap, as the launcher does.
        val bitmap = android.graphics.Bitmap.createBitmap(host.width, host.height, android.graphics.Bitmap.Config.ARGB_8888)
        host.draw(android.graphics.Canvas(bitmap))
        bitmap.captureRoboImage("screenshots/widget/$name.png")
    }

    @OptIn(ExperimentalGlanceApi::class)
    private fun lay(size: DpSize, night: Boolean, text: WidgetText): FrameLayout = runBlocking {
        RuntimeEnvironment.setQualifiers(if (night) "+night" else "+notnight")
        val context = ApplicationProvider.getApplicationContext<Context>()
        val widget = object : GlanceAppWidget() {
            override suspend fun provideGlance(context: Context, id: GlanceId) {
                provideContent { TodayWidget().Content(text) }
            }
        }
        val remote = widget.compose(context, size = size)
        val density = context.resources.displayMetrics.density
        val host = FrameLayout(context)
        val child = remote.apply(context, host)
        host.addView(child, FrameLayout.LayoutParams((size.width.value * density).toInt(), (size.height.value * density).toInt()))
        host.measure(
            android.view.View.MeasureSpec.makeMeasureSpec((size.width.value * density).toInt(), android.view.View.MeasureSpec.EXACTLY),
            android.view.View.MeasureSpec.makeMeasureSpec((size.height.value * density).toInt(), android.view.View.MeasureSpec.EXACTLY),
        )
        host.layout(0, 0, host.measuredWidth, host.measuredHeight)
        host
    }

    private val now = view.today
    private val cards = view.canSpend!!.copy(
        mode = "cards", budget = 250_000, accumulated = 60_000, bills = 45_000, pix = 15_000, left = 190_000, used = 0, usedPercent = 24,
        pace = "on-pace", paceGap = 0, daysBehind = 0, daysLeft = 27, closing = "2026-10-31", due = "2026-11-30",
    )
    private val good = view.copy(canSpend = cards)
    private val near = view.copy(canSpend = cards.copy(accumulated = 200_000, bills = 150_000, pix = 50_000, left = 50_000, used = 75, usedPercent = 80))
    private val past = view.copy(canSpend = cards.copy(accumulated = 290_000, bills = 220_000, pix = 70_000, left = 0, overBy = 40_000, used = 100, usedPercent = 116))
    private val pastCycle = past.copy(canSpend = past.canSpend!!.copy(mode = "cycle", card = "Banco Comprido Black"))
    private val large = DpSize(350.dp, 159.dp)
    private val square = DpSize(163.dp, 163.dp)

    @Test fun largeGood() = draw("grande-verde-dark", large, true, widgetText(good, now))
    @Test fun largeGoodLight() = draw("grande-verde-light", large, false, widgetText(good, now))
    @Test fun largeNear() = draw("grande-ambar-dark", large, true, widgetText(near, now))
    @Test fun largePast() = draw("grande-coral-dark", large, true, widgetText(past, now))
    // The Diário previsto, above it: the bar's second part in the amber tint.
    @Test fun largeAhead() = draw("grande-acima-light", large, false, widgetText(view, now))
    @Test fun largeSignedOut() = draw("grande-sair-dark", large, true, widgetText(null, now))
    @Test fun largeOldMonth() = draw("grande-mes-virou-light", large, false, widgetText(good, "2026-11-01"))
    @Test fun largeBigText() = big { draw("grande-texto-dark", large, true, widgetText(good, now)) }
    // Three cells of a narrow phone: the footer keeps how much is used and the count.
    @Test fun largeNarrow() = draw("grande-estreito-dark", DpSize(230.dp, 110.dp), true, widgetText(good, now))

    // One row where the launcher gives it 102: three lines with no bar, or one row with larger text.
    @Test fun largeShort() = draw("grande-baixo-dark", DpSize(276.dp, 102.dp), true, widgetText(good, now))
    @Test fun largeShortBigText() = big { draw("grande-baixo-texto-dark", DpSize(276.dp, 102.dp), true, widgetText(near, now)) }
    @Test fun largeStale() = draw("grande-acima-lido-dark", large, true, widgetText(view, "2026-10-06"))
    @Test fun smallStale() = draw("pequeno-acima-lido-light", square, false, widgetText(view, "2026-10-06"))
    @Test fun smallShort() = draw("pequeno-baixo-dark", DpSize(130.dp, 102.dp), true, widgetText(near, now))
    @Test fun smallOldMonth() = draw("pequeno-mes-virou-dark", square, true, widgetText(good, "2026-11-01"))

    @Test fun smallGood() = draw("pequeno-verde-dark", square, true, widgetText(good, now))
    @Test fun smallNear() = draw("pequeno-ambar-light", square, false, widgetText(near, now))
    @Test fun smallPast() = draw("pequeno-coral-dark", square, true, widgetText(past, now))
    @Test fun smallBigText() = big { draw("pequeno-texto-dark", DpSize(120.dp, 110.dp), true, widgetText(good, now)) }
    @Test fun smallHidden() = hidden { draw("pequeno-escondido-dark", square, true, widgetText(good, now)) }

    // One launcher row, as the first widget was placed.
    @Test fun rowNarrow() = draw("linha-estreita-dark", DpSize(140.dp, 70.dp), true, widgetText(good, now))
    @Test fun rowNarrowNear() = draw("linha-estreita-ambar-dark", DpSize(140.dp, 70.dp), true, widgetText(near, now))
    @Test fun rowWide() = draw("linha-larga-light", DpSize(300.dp, 80.dp), false, widgetText(near, now))

    @Test fun rowNarrowStale() = draw("linha-estreita-lido-dark", DpSize(140.dp, 70.dp), true, widgetText(good, "2026-10-06"))
    @Test fun rowSmallest() = draw("linha-minima-ambar-dark", DpSize(110.dp, 50.dp), true, widgetText(near, now))
    @Test fun rowSmallestStale() = draw("linha-minima-lido-light", DpSize(110.dp, 50.dp), false, widgetText(near, "2026-10-06"))
    @Test fun rowWideStale() = draw("linha-larga-lido-dark", DpSize(300.dp, 80.dp), true, widgetText(near, "2026-10-06"))
    @Test fun largeSquareBigText() = big { draw("grande-quadrado-texto-dark", DpSize(220.dp, 220.dp), true, widgetText(view.copy(queue = view.queue!! + view.queue!!), "2026-10-06")) }
    @Test fun largeCyclePast() = draw("grande-ciclo-coral-dark", DpSize(230.dp, 150.dp), true, widgetText(pastCycle, now))
    @Test fun largeNarrowStale() = draw("grande-estreito-lido-dark", DpSize(230.dp, 130.dp), true, widgetText(view, "2026-10-06"))

    /** At any size a launcher gives: a figure from another day says so, and the amber never speaks by colour alone. */
    @Test fun noSizeDropsTheDayOrTheColoursWords() {
        val missing = mutableListOf<String>()
        for (font in listOf(1f, 2f)) {
            RuntimeEnvironment.setFontScale(font)
            for ((w, h) in listOf(110 to 50, 140 to 70, 110 to 110, 230 to 130, 300 to 80, 220 to 220, 230 to 150, 250 to 180)) {
                val size = DpSize(w.dp, h.dp)
                for ((name, v) in listOf("coral" to past, "cartao" to pastCycle, "acima" to view.copy(queue = view.queue!! + view.queue!!))) for (day in listOf(now, "2026-10-06")) {
                    val t = widgetText(v, day)
                    val host = lay(size, true, t)
                    val said = texts(host)
                    val at = "$name ${w}x$h texto $font lido ${t.read}: $said"
                    if (t.read != null && said.none { "5 out" in it }) missing += "sem o dia: $at"
                    if (t.cue != null && said.none { t.cue!! in it } && !neutral(host)) missing += "cor sem palavras: $at"
                    if (t.state == HeroState.Negative && said.none { "assou" in it }) missing += "sem passou: $at"
                    // Said and seen: whole, and never shrunk out of sight.
                    all(host).filterIsInstance<TextView>().filter { it.text.isNotEmpty() }.forEach {
                        if (it.paint.measureText(it.text.toString()) > it.width + 1) missing += "cortado \"${it.text}\": $at"
                        if (it.textSize / it.resources.displayMetrics.density < 9f) missing += "pequeno demais \"${it.text}\" ${it.textSize / it.resources.displayMetrics.density}: $at"
                    }
                }
            }
        }
        RuntimeEnvironment.setFontScale(1f)
        assertEquals("", missing.joinToString("\n"))
    }

    private fun all(v: View): List<View> = listOf(v) + ((v as? ViewGroup)?.children?.flatMap { all(it) }?.toList().orEmpty())
    private fun texts(host: View) = all(host).filterIsInstance<TextView>().map { it.text.toString() }.filter { it.isNotEmpty() }
    private fun neutral(host: View) = all(host).any { v ->
        listOfNotNull(v.background, (v as? ImageView)?.drawable).any { shadowOf(it).createdFromResId == R.drawable.widget_ground_neutral }
    }

    @Test fun preview() = draw("previa-light", large, false, PREVIEW)

    /** The hero colours a launcher can read are the app's own (Theme.kt), in both themes. */
    @Test fun groundsAreTheTopsOwn() {
        for ((night, ledger) in listOf(false to LightLedger, true to DarkLedger)) {
            RuntimeEnvironment.setQualifiers(if (night) "+night" else "+notnight")
            val context = ApplicationProvider.getApplicationContext<Context>()
            fun of(name: String) = Color(context.getColor(context.resources.getIdentifier("hero_$name", "color", context.packageName)))
            HeroState.entries.forEach { s ->
                val t = ledger.tone(s)
                val n = s.name.lowercase()
                assertEquals("$n night=$night", listOf(t.glow, t.side, t.top, t.bottom), listOf("glow", "side", "top", "bottom").map { of("${n}_$it") })
            }
        }
    }

    private fun big(draw: () -> Unit) {
        RuntimeEnvironment.setFontScale(2f)
        try { draw() } finally { RuntimeEnvironment.setFontScale(1f) }
    }

    private fun hidden(draw: () -> Unit) {
        Format.hidden = true
        try { draw() } finally { Format.hidden = false }
    }
}
