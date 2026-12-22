package dev.johnlaff.neko

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import dev.johnlaff.neko.ui.DarkLedger
import dev.johnlaff.neko.ui.Ledger
import dev.johnlaff.neko.ui.LightLedger
import dev.johnlaff.neko.ui.PIX_PART
import dev.johnlaff.neko.ui.TRACK
import dev.johnlaff.neko.ui.bandColor
import dev.johnlaff.neko.ui.onHero
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * WCAG 2.2 AA for every text color the screens put on every surface: 4.5:1 for text, 3:1 for the
 * large figures and for marks that carry meaning (status bars, the gauge). A palette change that
 * drops below fails here instead of on someone's phone in the sun.
 */
class ContrastTest {
    private fun ratio(a: Color, b: Color): Double {
        val (hi, lo) = listOf(a.luminance() + 0.05, b.luminance() + 0.05).sortedDescending()
        return hi / lo
    }

    private fun check(name: String, l: Ledger) {
        val grounds = mapOf("bg" to l.bg, "surface" to l.surface, "surface2" to l.surface2)
        val text = mapOf("text" to l.text, "muted" to l.muted, "faint" to l.faint, "accent" to l.accent, "pos" to l.pos, "warn" to l.warn, "neg" to l.neg)
        val failures = mutableListOf<String>()
        grounds.forEach { (g, ground) ->
            text.forEach { (t, ink) ->
                val r = ratio(ink, ground)
                if (r < 4.5) failures += "$name $t on $g: %.2f".format(r)
            }
        }
        // The current tab's name on its raised pill.
        if (ratio(l.text, l.surface3) < 4.5) failures += "$name text on surface3: %.2f".format(ratio(l.text, l.surface3))
        // The light accent button's label and the selected simulator choice.
        if (ratio(l.bg, l.accent) < 4.5) failures += "$name bg on accent: %.2f".format(ratio(l.bg, l.accent))
        if (ratio(l.bg, l.text) < 4.5) failures += "$name bg on text"
        // Non-text marks (WCAG 1.4.11): a field's outline is what tells it apart, on the panel and
        // on the field's own fill (surface2).
        listOf("surface" to l.surface, "surface2" to l.surface2).forEach { (g, ground) ->
            val r = ratio(l.borderInput, ground)
            if (r < 3.0) failures += "$name borderInput on $g: %.2f".format(r)
        }
        // Mês calendar: every band stroke, at full tone, on the panel and on a past day's tile.
        val tile = lerp(l.surface, l.text, 0.05f)
        listOf("negative", "attention", "healthy", "surplus").forEach { band ->
            val stroke = bandColor(band, l)
            listOf("surface" to l.surface, "day tile" to tile).forEach { (g, ground) ->
                val r = ratio(stroke, ground)
                if (r < 3.0) failures += "$name $band stroke on $g: %.2f".format(r)
            }
        }
        // The top in the colour of each state: every text white (or 88% white) on each stop of the
        // ground (the glows are its brightest), and on the dark glass of a box.
        listOf("good" to l.heroGood, "attention" to l.heroAttention, "negative" to l.heroNegative, "neutral" to l.heroNeutral).forEach { (state, t) ->
            val h = l.onHero(t)
            listOf("glow" to t.glow, "side" to t.side, "top" to t.top, "bottom" to t.bottom).forEach { (g, stop) ->
                val glass = h.surface2.compositeOver(stop)
                listOf("text" to h.text, "muted" to h.muted).forEach { (n, ink) ->
                    listOf(g to stop, "glass on $g" to glass, "raised glass on $g" to h.surface3.compositeOver(stop)).forEach { (where, ground) ->
                        val r = ratio(ink.compositeOver(ground), ground)
                        if (r < 4.5) failures += "$name $state top: $n on $where: %.2f".format(r)
                    }
                }
                // The bar in the top: what is spent and what went past it, on the track. It sits past
                // the middle of the top, below where the left glow ends (80% x 62% of its height).
                val track = TRACK.compositeOver(stop)
                if (g != "glow") listOf("spent" to h.text, "pix" to PIX_PART.compositeOver(track), "past" to h.past).forEach { (n, ink) ->
                    if (ratio(ink, track) < 3.0) failures += "$name $state top: $n on the track at $g: %.2f".format(ratio(ink, track))
                }
                // The icon of the top's own box, in the same tint on the darker tile.
                val tile = Color.Black.copy(alpha = 0.25f).compositeOver(glass)
                if (ratio(h.past, tile) < 3.0) failures += "$name $state top: icon on its tile at $g: %.2f".format(ratio(h.past, tile))
            }
        }
        // A person's teal in Faturas: their part of a bar on the panel and in a sheet, and white on their card.
        listOf("bg" to l.bg, "surface" to l.surface).forEach { (g, ground) ->
            val r = ratio(l.person, ground)
            if (r < 3.0) failures += "$name person on $g: %.2f".format(r)
        }
        listOf("top" to l.personTop, "bottom" to l.personBottom).forEach { (g, ground) ->
            val r = ratio(Color.White, ground)
            if (r < 4.5) failures += "$name white on person $g: %.2f".format(r)
        }
        assertTrue(failures.joinToString("\n"), failures.isEmpty())
    }

    @Test fun darkPaletteIsReadable() = check("dark", DarkLedger)

    @Test fun lightPaletteIsReadable() = check("light", LightLedger)
}
