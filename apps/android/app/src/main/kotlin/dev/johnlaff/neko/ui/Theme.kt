package dev.johnlaff.neko.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.R

/**
 * Warm Ledger, direction A, the site's look (apps/neko/src/web/styles.css): a warm near-black page,
 * a top in the colour of the month's state, round cards and Geist for everything. Jade only means
 * good; status colours never mark where you are.
 */
@Immutable
data class Ledger(
    val bg: Color,
    val surface: Color,
    val surface2: Color,
    /** A step above surface2: the current tab's pill, a pressed tile (the site's --surface-3). */
    val surface3: Color,
    val border: Color,
    /** A text field's edge: 3:1 against the page, as WCAG 1.4.11 asks (the site's --border-input). */
    val borderInput: Color,
    val text: Color,
    val muted: Color,
    val faint: Color,
    val accent: Color,
    val pos: Color,
    val warn: Color,
    val neg: Color,
    /** Mia's amber: only her eyes in the mark, so she reads apart from Neko without a picture. */
    val mia: Color,
    /**
     * Someone else's part of a purchase, and who they are: teal, so jade keeps meaning "good" (the
     * site's --person). The two stops are the ground of their avatar and of their card.
     */
    val person: Color,
    val personTop: Color,
    val personBottom: Color,
    /** The owner's own initial, on the warm neutral of the page (the site's --own-*). */
    val ownTop: Color,
    val ownBottom: Color,
    /** Ajustes only: the icon of Cartões, and of Bancos e contas and the lock (the site's --tint-*). */
    val tintPurple: Color,
    val tintBlue: Color,
    /** Mia's charts: up to three series, always in this order (the site's --series-1..3, checked for color blindness). */
    val series: List<Color>,
    /** A track or a quiet box on a panel (the site's --pill-active). */
    val pill: Color,
    /** The picked segment of a choice, a step above its track and never the Lançar fill (--seg-on). */
    val segOn: Color,
    /** The picked segment's edge, 3:1 against the track, so the choice shows beyond its weight (--seg-edge). */
    val segEdge: Color,
    /** The top in the colour of each state (the site's --hero-*): good, attention, negative, neutral. */
    val heroGood: HeroTone,
    val heroAttention: HeroTone,
    val heroNegative: HeroTone,
    val heroNeutral: HeroTone,
    /**
     * Inside the top only: the bar's part past the pace or the ceiling, in the state's light tint
     * (the site's --past). Unspecified elsewhere.
     */
    val past: Color = Color.Unspecified,
)

/**
 * One state's top, as the site's: a [glow] at the top left and a [side] glow at the top right over
 * a wash from [top] to [bottom]. White text holds 4.5:1 on the brightest stop (ContrastTest).
 * [past] is the state's light tint, on the bar's part past the pace or the ceiling.
 */
@Immutable
data class HeroTone(val glow: Color, val side: Color, val top: Color, val bottom: Color, val past: Color)

/** What Hoje's top says, by its colour: room left, ahead of the pace, past it, or no figure. */
enum class HeroState { Good, Attention, Negative, Neutral }

fun Ledger.tone(state: HeroState) = when (state) {
    HeroState.Good -> heroGood
    HeroState.Attention -> heroAttention
    HeroState.Negative -> heroNegative
    HeroState.Neutral -> heroNeutral
}

/**
 * The palette inside a top: all white (the top itself says the state, so status colours turn white
 * too), boxes with words on a darker glass (white on a white glass over the brightest glow is under
 * 4.5:1), and the bar's part past the pace or the ceiling in the state's light tint.
 */
fun Ledger.onHero(t: HeroTone): Ledger {
    val white = Color.White
    return copy(
        bg = t.bottom, surface = t.top, surface2 = Color.Black.copy(alpha = 0.18f), surface3 = Color.Black.copy(alpha = 0.28f),
        border = white.copy(alpha = 0.14f), borderInput = white.copy(alpha = 0.5f), text = white,
        muted = white.copy(alpha = 0.88f), faint = white.copy(alpha = 0.88f),
        accent = white, pos = white, warn = white, neg = white,
        pill = white.copy(alpha = 0.14f), past = t.past,
    )
}

/** The type scale in one colour: inside a top, text set without a colour of its own is white. */
fun androidx.compose.material3.Typography.inColor(c: Color) = copy(
    displayLarge = displayLarge.copy(color = c), displayMedium = displayMedium.copy(color = c), displaySmall = displaySmall.copy(color = c),
    headlineLarge = headlineLarge.copy(color = c), headlineMedium = headlineMedium.copy(color = c), headlineSmall = headlineSmall.copy(color = c),
    titleLarge = titleLarge.copy(color = c), titleMedium = titleMedium.copy(color = c), titleSmall = titleSmall.copy(color = c),
    bodyLarge = bodyLarge.copy(color = c), bodyMedium = bodyMedium.copy(color = c), bodySmall = bodySmall.copy(color = c),
    labelLarge = labelLarge.copy(color = c), labelMedium = labelMedium.copy(color = c), labelSmall = labelSmall.copy(color = c),
)

val DarkLedger = Ledger(
    bg = Color(0xFF0B0A09), surface = Color(0xFF171513), surface2 = Color(0xFF211F1C), surface3 = Color(0xFF2D2A26),
    border = Color(0xFF24211E), borderInput = Color(0xFF736E67), text = Color(0xFFF7F5F0), muted = Color(0xFFA49E95),
    faint = Color(0xFF8D877D), accent = Color(0xFF6FCF98), pos = Color(0xFF6FCF98),
    warn = Color(0xFFECB75C), neg = Color(0xFFF18A76), mia = Color(0xFFE8B062),
    person = Color(0xFF7FD6CB), personTop = Color(0xFF1D6A63), personBottom = Color(0xFF11433F),
    ownTop = Color(0xFF4A4237), ownBottom = Color(0xFF2A251F), tintPurple = Color(0xFFB98CF5), tintBlue = Color(0xFF7FB2F0),
    series = listOf(Color(0xFF3F9E6A), Color(0xFF7B8AE6), Color(0xFFD26A2E)),
    pill = Color(0xFFF7F5F0).copy(alpha = 0.13f), segOn = Color(0xFF4D4B48), segEdge = Color(0xFF878582),
    heroGood = HeroTone(Color(0xFF1F7A50), Color(0xFF146B5E), Color(0xFF10402B), Color(0xFF0C1F16), Color.White),
    heroAttention = HeroTone(Color(0xFF8A5A16), Color(0xFF7F421B), Color(0xFF34230C), Color(0xFF1D1409), Color(0xFFFFCF7A)),
    heroNegative = HeroTone(Color(0xFFA3402C), Color(0xFF87293A), Color(0xFF3D1712), Color(0xFF21100C), Color(0xFFFFB4A3)),
    heroNeutral = HeroTone(Color(0xFF4A3A24), Color(0xFF3A322A), Color(0xFF1E1A15), Color(0xFF141210), Color.White),
)

val LightLedger = Ledger(
    bg = Color(0xFFF3F1EC), surface = Color(0xFFFFFFFF), surface2 = Color(0xFFF0EDE7), surface3 = Color(0xFFE5E1D9),
    border = Color(0xFFE6E2DA), borderInput = Color(0xFF8A857D), text = Color(0xFF191714), muted = Color(0xFF5F5A52),
    faint = Color(0xFF6B665E), accent = Color(0xFF1F7A4C), pos = Color(0xFF1F7A4C),
    warn = Color(0xFF93560C), neg = Color(0xFFB13E29), mia = Color(0xFFA8661A),
    person = Color(0xFF1D6A63), personTop = Color(0xFF1D6A63), personBottom = Color(0xFF11433F),
    ownTop = Color(0xFF6B5F50), ownBottom = Color(0xFF4A4237), tintPurple = Color(0xFF6A32B8), tintBlue = Color(0xFF2A5FA8),
    series = listOf(Color(0xFF2E8B57), Color(0xFF4A63C9), Color(0xFFC4571C)),
    pill = Color(0xFF191714).copy(alpha = 0.09f), segOn = Color(0xFFF0EDE7), segEdge = Color(0xFF757472),
    heroGood = HeroTone(Color(0xFF20774D), Color(0xFF1C6C47), Color(0xFF1C6C47), Color(0xFF14543A), Color.White),
    heroAttention = HeroTone(Color(0xFF8F5D13), Color(0xFF7F5214), Color(0xFF7F5214), Color(0xFF5E3C0E), Color(0xFFFFCF7A)),
    heroNegative = HeroTone(Color(0xFFA33F2B), Color(0xFF93351F), Color(0xFF93351F), Color(0xFF722316), Color(0xFFFFB4A3)),
    heroNeutral = HeroTone(Color(0xFF5E4C35), Color(0xFF4D4134), Color(0xFF4D4134), Color(0xFF3A3129), Color.White),
)

/**
 * The shapes (DESIGN.md "rounded"): cards 24, a box inside one 16, a logo or avatar tile 14, sheets
 * 28 and the top 32 at their free edge; buttons, chips and the tab bar are pills.
 */
object Radii {
    val panel = 24.dp
    val inner = 16.dp
    val icon = 14.dp
    val sheet = 28.dp
    val hero = 32.dp
}

val LocalLedger = staticCompositionLocalOf { DarkLedger }

private fun weights(res: Int) = FontFamily(
    listOf(400, 500, 600).map { w ->
        Font(res, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
    },
)

val Geist = weights(R.font.geist)

@Composable
fun NekoTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val l = if (dark) DarkLedger else LightLedger
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = l.text, onPrimary = l.bg, background = l.bg, onBackground = l.text,
        surface = l.surface, onSurface = l.text, surfaceVariant = l.surface2,
        onSurfaceVariant = l.muted, outline = l.borderInput, error = l.neg,
    )
    // Tabular figures everywhere, as on the site: amounts line up in columns and do not jiggle.
    val base = TextStyle(fontFamily = Geist, color = l.text, fontFeatureSettings = "tnum")
    // Geist alone (direction A): the screen title and the answers are Geist semibold, tight.
    val title = base.copy(fontWeight = FontWeight.SemiBold)
    val type = Typography(
        displayLarge = title.copy(fontSize = 26.sp, lineHeight = 30.sp, letterSpacing = (-0.025).em),
        headlineSmall = title.copy(fontSize = 20.sp, lineHeight = 25.sp, letterSpacing = (-0.01).em),
        titleMedium = base.copy(fontSize = 16.sp, fontWeight = FontWeight.Medium, lineHeight = 22.sp),
        bodyLarge = base.copy(fontSize = 15.sp, lineHeight = 22.sp),
        bodyMedium = base.copy(fontSize = 14.sp, lineHeight = 20.sp),
        labelLarge = base.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold),
        labelMedium = base.copy(fontSize = 13.sp, lineHeight = 18.sp),
        // Roles a screen asks for must exist, or Material fills them with its own face and its wide
        // letter spacing (bodySmall is the site's 0.8125rem secondary text).
        titleLarge = base.copy(fontSize = 18.sp, fontWeight = FontWeight.Medium, lineHeight = 24.sp),
        titleSmall = base.copy(fontSize = 14.sp, fontWeight = FontWeight.Medium, lineHeight = 20.sp),
        bodySmall = base.copy(fontSize = 13.sp, lineHeight = 18.sp),
        labelSmall = base.copy(fontSize = 12.sp, fontWeight = FontWeight.Medium, lineHeight = 16.sp),
    )
    // Material's own parts take the same corners: a field or a menu 16 (the site's inputs), a
    // dialog or a sheet 28.
    val shapes = androidx.compose.material3.Shapes(
        extraSmall = androidx.compose.foundation.shape.RoundedCornerShape(Radii.inner),
        small = androidx.compose.foundation.shape.RoundedCornerShape(Radii.inner),
        medium = androidx.compose.foundation.shape.RoundedCornerShape(Radii.panel),
        large = androidx.compose.foundation.shape.RoundedCornerShape(Radii.sheet),
        extraLarge = androidx.compose.foundation.shape.RoundedCornerShape(Radii.sheet),
    )
    androidx.compose.runtime.CompositionLocalProvider(LocalLedger provides l) {
        MaterialTheme(colorScheme = scheme, typography = type, shapes = shapes, content = content)
    }
}
