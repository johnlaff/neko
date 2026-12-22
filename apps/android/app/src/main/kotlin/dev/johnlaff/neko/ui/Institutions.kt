package dev.johnlaff.neko.ui

import androidx.annotation.DrawableRes
import dev.johnlaff.neko.R
import java.text.Normalizer

/**
 * A bank's colours where a bill is drawn as its card and as part of a bar, the site's BankPaint
 * (shared/institutions.ts, checked for contrast by its tests).
 */
data class BankPaint(
    /**
     * The bill's card, a gradient in three stops from light to dark, all deep enough for the logo and
     * the words on it to be white in every bank and theme (4.5:1).
     */
    val card: List<Long>,
    /** Its part of a bar on the dark page, then on the light one: in a month behind, then in the one picked. */
    val dark: List<Long>,
    val light: List<Long>,
)

/** A card of a bank the app does not know: warm grey, as the rest of the app. */
val NEUTRAL_PAINT = BankPaint(
    card = listOf(0xFF4A453E, 0xFF37332D, 0xFF24211D),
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
            card = listOf(0xFF374454, 0xFF232F3E, 0xFF101C29),
            dark = listOf(0xFF586677, 0xFF778597), light = listOf(0xFF8593A5, 0xFF232F3E),
        ),
    ),
    Institution(
        "itau", listOf("itau", "itaucard"), 0xFFFF6200, 0xFFFFFFFF, R.drawable.bank_itau,
        BankPaint(
            card = listOf(0xFFCE4A00, 0xFFC34600, 0xFF9F3800),
            dark = listOf(0xFFA34C02, 0xFFEC7000), light = listOf(0xFFE96F02, 0xFFB35301),
        ),
    ),
    Institution(
        "bradesco", listOf("bradesco"), 0xFFCC092F, 0xFFFFFFFF, R.drawable.bank_bradesco,
        BankPaint(
            card = listOf(0xFFDF2B3E, 0xFFCC092F, 0xFF88011B),
            dark = listOf(0xFFCB062E, 0xFFF13F4D), light = listOf(0xFFFF565D, 0xFFCC092F),
        ),
    ),
    Institution(
        "inter", listOf("inter", "banco inter"), 0xFFEA7100, 0xFFFFFFFF, R.drawable.bank_inter,
        BankPaint(
            card = listOf(0xFFC45400, 0xFFB94F00, 0xFF964000),
            dark = listOf(0xFFA24D04, 0xFFEA7100), light = listOf(0xFFE87004, 0xFFB25505),
        ),
    ),
    Institution(
        "nubank", listOf("nubank", "nu"), 0xFF820AD1, 0xFFFFFFFF, R.drawable.bank_nubank,
        BankPaint(
            card = listOf(0xFF9B3FF0, 0xFF820AD1, 0xFF5A0791),
            dark = listOf(0xFF9029E2, 0xFFAC57FE), light = listOf(0xFFB570FE, 0xFF820AD1),
        ),
    ),
    Institution(
        "mercadopago", listOf("mercado pago", "mercadopago"), 0xFF009EE3, 0xFFFFFFFF, R.drawable.bank_mercadopago,
        BankPaint(
            card = listOf(0xFF007DB5, 0xFF0076AC, 0xFF005A84),
            dark = listOf(0xFF036C95, 0xFF00BCFF), light = listOf(0xFF009CD4, 0xFF0077A3),
        ),
    ),
    Institution(
        "bancodobrasil", listOf("banco do brasil", "bb", "ourocard"), 0xFFFCFC30, 0xFF465EFF, R.drawable.bank_bancodobrasil,
        BankPaint(
            card = listOf(0xFF4263EB, 0xFF2F4BD0, 0xFF1C2F94),
            dark = listOf(0xFF445EDC, 0xFF5B76FF), light = listOf(0xFF6E86FF, 0xFF4263EB),
        ),
    ),
    Institution(
        "sicoob", listOf("sicoob", "sicoobcard"), 0xFF003641, 0xFFC9D200, R.drawable.bank_sicoob,
        BankPaint(
            card = listOf(0xFF1B4B57, 0xFF003641, 0xFF002128),
            dark = listOf(0xFF3D6C78, 0xFF5C8B97), light = listOf(0xFF6999A6, 0xFF003641),
        ),
    ),
    Institution(
        "santander", listOf("santander"), 0xFFEC0000, 0xFFFFFFFF, R.drawable.bank_santander,
        BankPaint(
            card = listOf(0xFFEA0101, 0xFFEA0101, 0xFFA40101),
            dark = listOf(0xFFCC0301, 0xFFFE2A1E), light = listOf(0xFFFF5847, 0xFFE00302),
        ),
    ),
    Institution(
        "caixa", listOf("caixa", "cef"), 0xFF005CA9, 0xFFFFFFFF, R.drawable.bank_caixa,
        BankPaint(
            card = listOf(0xFF2674C3, 0xFF005CA9, 0xFF013667),
            dark = listOf(0xFF1366B3, 0xFF3A86D7), light = listOf(0xFF4A95E7, 0xFF005CA9),
        ),
    ),
    Institution(
        "c6bank", listOf("c6", "c6 bank", "c6bank"), 0xFF242424, 0xFFFFFFFF, R.drawable.bank_c6bank,
        BankPaint(
            card = listOf(0xFF383838, 0xFF242424, 0xFF121212),
            dark = listOf(0xFF656565, 0xFF838383), light = listOf(0xFF929292, 0xFF242424),
        ),
    ),
    Institution(
        "picpay", listOf("picpay"), 0xFF21C25E, 0xFFFFFFFF, R.drawable.bank_picpay,
        BankPaint(
            card = listOf(0xFF00873C, 0xFF007F39, 0xFF005E29),
            dark = listOf(0xFF037533, 0xFF21C25E), light = listOf(0xFF01A84D, 0xFF008039),
        ),
    ),
    Institution(
        "xp", listOf("xp", "xp investimentos"), 0xFF000000, 0xFFFFFFFF, R.drawable.bank_xp,
        BankPaint(
            card = listOf(0xFF333333, 0xFF1A1A1A, 0xFF000000),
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
