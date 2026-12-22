package dev.johnlaff.neko.ui

import androidx.annotation.DrawableRes
import dev.johnlaff.neko.R
import java.text.Normalizer

/**
 * A bank's colours where a bill is drawn as its card and as part of a bar, the site's BankPaint
 * (shared/institutions.ts, checked for contrast by its tests).
 */
data class BankPaint(
    /** The bill's card, a gradient in three stops: a light one, the brand's, a dark one. */
    val card: List<Long>,
    /** The words on it, 4.5:1 or more on all three. */
    val ink: Long,
    /** Its part of a bar on the dark page, then on the light one: in a month behind, then in the one picked. */
    val dark: List<Long>,
    val light: List<Long>,
)

/** A card of a bank the app does not know: warm grey, as the rest of the app. */
val NEUTRAL_PAINT = BankPaint(
    card = listOf(0xFF4A453E, 0xFF37332D, 0xFF24211D), ink = 0xFFFFFFFF,
    dark = listOf(0xFF69655E, 0xFF87837C), light = listOf(0xFF96918A, 0xFF37332D),
)

/**
 * A bank or card issuer recognised by a card's name, shown by its official mark (one colour,
 * res/drawable/bank_*.xml) on its brand colour. The same table and matching as the site's
 * shared/institutions.ts; ScreensContractTest reads its cases from the Worker's tests.
 */
data class Institution(
    val slug: String,
    val words: List<String>,
    val bg: Long,
    val fg: Long,
    @param:DrawableRes val mark: Int,
    val paint: BankPaint,
)

/** The first match wins: Amazon comes first because its card is issued by Bradescard. */
val INSTITUTIONS = listOf(
    Institution(
        "amazon", listOf("amazon"), 0xFF232F3E, 0xFFFF9900, R.drawable.bank_amazon,
        BankPaint(
            card = listOf(0xFF374454, 0xFF232F3E, 0xFF101C29), ink = 0xFFFFFFFF,
            dark = listOf(0xFF586677, 0xFF778597), light = listOf(0xFF8593A5, 0xFF232F3E),
        ),
    ),
    Institution(
        "itau", listOf("itau", "itaucard"), 0xFFFF6200, 0xFFFFFFFF, R.drawable.bank_itau,
        BankPaint(
            card = listOf(0xFFFF9A3D, 0xFFEC7000, 0xFFCB6003), ink = 0xFF1C1000,
            dark = listOf(0xFFA34C02, 0xFFEC7000), light = listOf(0xFFE96F02, 0xFFB35301),
        ),
    ),
    Institution(
        "bradesco", listOf("bradesco"), 0xFFCC092F, 0xFFFFFFFF, R.drawable.bank_bradesco,
        BankPaint(
            card = listOf(0xFFDF2B3E, 0xFFCC092F, 0xFF88011B), ink = 0xFFFFFFFF,
            dark = listOf(0xFFCB062E, 0xFFF13F4D), light = listOf(0xFFFF565D, 0xFFCC092F),
        ),
    ),
    Institution(
        "inter", listOf("inter", "banco inter"), 0xFFEA7100, 0xFFFFFFFF, R.drawable.bank_inter,
        BankPaint(
            card = listOf(0xFFFF9047, 0xFFEA7100, 0xFFC96104), ink = 0xFF1C1000,
            dark = listOf(0xFFA24D04, 0xFFEA7100), light = listOf(0xFFE87004, 0xFFB25505),
        ),
    ),
    Institution(
        "nubank", listOf("nubank", "nu"), 0xFF820AD1, 0xFFFFFFFF, R.drawable.bank_nubank,
        BankPaint(
            card = listOf(0xFF9B3FF0, 0xFF820AD1, 0xFF5A0791), ink = 0xFFFFFFFF,
            dark = listOf(0xFF9029E2, 0xFFAC57FE), light = listOf(0xFFB570FE, 0xFF820AD1),
        ),
    ),
    Institution(
        "mercadopago", listOf("mercado pago", "mercadopago"), 0xFF00BCFF, 0xFF0A0080, R.drawable.bank_mercadopago,
        BankPaint(
            card = listOf(0xFF80D2FE, 0xFF00BCFF, 0xFF058EC1), ink = 0xFF1C1000,
            dark = listOf(0xFF036C95, 0xFF00BCFF), light = listOf(0xFF009CD4, 0xFF0077A3),
        ),
    ),
    Institution(
        "bancodobrasil", listOf("banco do brasil", "bb", "ourocard"), 0xFFFCFC30, 0xFF465EFF, R.drawable.bank_bancodobrasil,
        BankPaint(
            card = listOf(0xFFFEFF4E, 0xFFFCFC30, 0xFFCDCD08), ink = 0xFF1C1000,
            dark = listOf(0xFF696900, 0xFFFCFC30), light = listOf(0xFF989706, 0xFF737305),
        ),
    ),
    Institution(
        "sicoob", listOf("sicoob", "sicoobcard"), 0xFF003641, 0xFFC9D200, R.drawable.bank_sicoob,
        BankPaint(
            card = listOf(0xFF1B4B57, 0xFF003641, 0xFF002128), ink = 0xFFFFFFFF,
            dark = listOf(0xFF3D6C78, 0xFF5C8B97), light = listOf(0xFF6999A6, 0xFF003641),
        ),
    ),
    Institution(
        "santander", listOf("santander"), 0xFFEC0000, 0xFFFFFFFF, R.drawable.bank_santander,
        BankPaint(
            card = listOf(0xFFEA0101, 0xFFEA0101, 0xFFA40101), ink = 0xFFFFFFFF,
            dark = listOf(0xFFCC0301, 0xFFFE2A1E), light = listOf(0xFFFF5847, 0xFFE00302),
        ),
    ),
    Institution(
        "caixa", listOf("caixa", "cef"), 0xFF005CA9, 0xFFFFFFFF, R.drawable.bank_caixa,
        BankPaint(
            card = listOf(0xFF2674C3, 0xFF005CA9, 0xFF013667), ink = 0xFFFFFFFF,
            dark = listOf(0xFF1366B3, 0xFF3A86D7), light = listOf(0xFF4A95E7, 0xFF005CA9),
        ),
    ),
    Institution(
        "c6bank", listOf("c6", "c6 bank", "c6bank"), 0xFF242424, 0xFFFFFFFF, R.drawable.bank_c6bank,
        BankPaint(
            card = listOf(0xFF383838, 0xFF242424, 0xFF121212), ink = 0xFFFFFFFF,
            dark = listOf(0xFF656565, 0xFF838383), light = listOf(0xFF929292, 0xFF242424),
        ),
    ),
    Institution(
        "picpay", listOf("picpay"), 0xFF21C25E, 0xFFFFFFFF, R.drawable.bank_picpay,
        BankPaint(
            card = listOf(0xFF49DC77, 0xFF21C25E, 0xFF049342), ink = 0xFF1C1000,
            dark = listOf(0xFF037533, 0xFF21C25E), light = listOf(0xFF01A84D, 0xFF008039),
        ),
    ),
    Institution(
        "xp", listOf("xp", "xp investimentos"), 0xFF000000, 0xFFFFFFFF, R.drawable.bank_xp,
        BankPaint(
            card = listOf(0xFF333333, 0xFF1A1A1A, 0xFF000000), ink = 0xFFFFFFFF,
            dark = listOf(0xFF656565, 0xFF838383), light = listOf(0xFF929292, 0xFF0A0A0A),
        ),
    ),
)

/** Lowercase words without accents: "Itaú Personnalité" → " itau personnalite ". Shared with categoryOf. */
internal fun wordsOf(s: String): String {
    val plain = Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()
    return " " + plain.replace(Regex("[^a-z0-9]+"), " ").trim() + " "
}

/** The issuer a card's name points to, by whole words only ("Inter" yes, "Internet" no). */
fun institutionOf(name: String): Institution? {
    val w = wordsOf(name)
    return INSTITUTIONS.firstOrNull { i -> i.words.any { w.contains(" $it ") } }
}

/** The colours of a card's bill: its bank's, or the neutral ones. */
fun paintOf(name: String): BankPaint = institutionOf(name)?.paint ?: NEUTRAL_PAINT

/**
 * Whether a card's name says more than its bank's mark already does: "Nubank" does not, "Nubank
 * Ana" and a bank with no mark do.
 */
fun needsName(name: String): Boolean = institutionOf(name)?.words?.none { wordsOf(name) == " $it " } ?: true
