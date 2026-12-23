package dev.johnlaff.neko.ui

import android.net.Uri
import android.os.SystemClock
import android.webkit.WebView
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.SentVouchers
import dev.johnlaff.neko.data.VoucherCard
import dev.johnlaff.neko.data.aleloCard
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

private const val SITE = "www.meualelo.com.br"
private const val SIGN_IN = "login.alelo.com.br"

/** What the visit to the cards (raw/alelo.js) has so far. */
private const val PICK_UP = "window.neko ? JSON.stringify(window.neko) : null"

/** How long all the statements may take: three cards of four months took 18 seconds. */
private const val READ_WITHIN = 120_000L
private const val LOOK_EVERY = 1_000L

/**
 * One visit to Alelo's site, from the addresses its pages open. Its first page is a welcome, and
 * [enter] (raw/alelo_entrar.js) taps the button there that leads to the sign-in. The site is one page
 * only: after the sign-in it goes on to `/home` without loading another.
 */
internal class AleloVisit(private val enter: String = "") : SiteVisit(SITE, SIGN_IN, listOf("meualelo.com.br", "alelo.com.br")) {
    private var welcomed = false
    private var late = false
    private var served = false

    /**
     * A sign-in that does not work any more would stop every visit: the next one starts from none. One
     * that the site gave a card's movements works, whatever else the page did not show.
     */
    override val stays get() = !refused && step != SiteStep.SignIn && (step != SiteStep.Unread || served)

    /** The cards did not all come: [why], and whether the site gave this sign-in some of them. */
    fun unread(why: String, served: Boolean) {
        this.served = served
        refused(why)
    }

    /** Past the sign-in the site is one page, up whatever its address was answered with: the cards say if it works. */
    override fun answered(status: Int) {
        if (step == SiteStep.Reading) note("HTTP $status") else super.answered(status)
    }

    override fun cameTo(at: Uri) {
        if (at.path.orEmpty().startsWith("/home") || at.getQueryParameter("code") != null) step = SiteStep.Reading
    }

    override fun moved(url: String) = opened(url)

    /** The site can also ask for the password after opening its first page. */
    override fun shown(url: String) {
        if (step == SiteStep.Reading && url.toUri().host == SIGN_IN) step = SiteStep.SignIn
        super.shown(url)
        if (url.toUri().host == SITE) welcomed = true
        uncover()
    }

    override fun onLoaded(url: String) = enter.takeIf { step == SiteStep.Opening && url.toUri().host == SITE }

    override fun waited() {
        late = true
        uncover()
    }

    /** A welcome that did not take the tap is shown, and the owner taps it. */
    private fun uncover() {
        if (late && welcomed && step == SiteStep.Opening) step = SiteStep.SignIn
    }
}

@Serializable
private class Visited(
    val cards: List<String> = emptyList(),
    val done: Boolean = false,
    val failed: String? = null,
    /** What the visit was at. */
    val where: String = "",
    /** The site gave this sign-in a card's movements. */
    val served: Boolean = false,
)

private val visited = Json { ignoreUnknownKeys = true }

/** What a visit to the cards came to. */
internal sealed interface CardsRead {
    data class Whole(val cards: List<VoucherCard>) : CardsRead

    /** One of them was not read whole: [why], with nothing of the owner's in it. */
    data class Stopped(val why: String, val served: Boolean) : CardsRead
}

/** The cards, once the visit to all of them ends. */
internal suspend fun readCards(pickUp: suspend () -> String?): CardsRead {
    var last = Visited(where = "nothing said")
    withTimeoutOrNull(READ_WITHIN) {
        while (!last.done) {
            delay(LOOK_EVERY)
            last = pickUp()?.let { said -> runCatching { visited.decodeFromString<Visited>(said) }.getOrElse { Visited(done = true, failed = "not the visit's words") } } ?: continue
        }
    }
    fun stopped(why: String) = CardsRead.Stopped(listOf(why, last.where).filter { it.isNotEmpty() }.joinToString(", "), last.served)
    if (!last.done) return stopped("too long")
    last.failed?.let { return stopped(it) }
    if (last.cards.isEmpty()) return stopped("no cards")
    return CardsRead.Whole(last.cards.mapIndexed { i, card -> runCatching { aleloCard(card) }.getOrElse { return stopped("card ${i + 1} ${it.message}") } })
}

private fun words(source: String) = SiteWords(
    title = "Entrar na Alelo",
    promise = "A senha vai direto para a Alelo. O Neko lê só saldo, extrato e próximo benefício, e o login fica só neste celular.",
    opening = "Abrindo a Alelo…",
    reading = "Lendo Refeição e Alimentação",
    returns = "Leva cerca de meio minuto e volta sozinho para a página Alelo.",
    unopened = "A Alelo não abriu",
    unread = "A Alelo não mostrou o extrato",
    still = vouchersStill(source),
)

/**
 * Alelo › Ver na Alelo (specs/012-alelo): the owner signs in on Alelo's own site, and the app goes over
 * the cards, reads each statement and leaves. The sign-in stays on this phone, so the next reading
 * asks for no password while Alelo accepts it.
 */
@Composable
internal fun AleloLogin(
    /** The last reading, as the page says it; empty before the first. */
    source: String,
    save: (SentVouchers, after: (Boolean) -> Unit) -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    fun raw(id: Int) = context.resources.openRawResource(id).bufferedReader().use { it.readText() }
    SiteLogin(
        { AleloVisit(raw(R.raw.alelo_entrar)) },
        save = { read: SentVouchers, ago, after -> save(read.copy(ago = ago), after) },
        onClose,
        screen = { visit, close, retry, site -> AleloPage(visit.step, visit.host, source, close, retry, { context.copyDetails("Leitura da Alelo", visit) }, site) },
    ) { visit, onRead, onLeave ->
        SiteWeb(visit, onLeave) { page ->
            val script = raw(R.raw.alelo)
            when (val read = readCards { page.pickUp(script) }) {
                is CardsRead.Whole -> onRead(SentVouchers(read.cards, ago = 0), SystemClock.elapsedRealtime())
                is CardsRead.Stopped -> visit.unread(read.why, read.served)
            }
        }
    }
}

/** What is on screen at each [step]; [site] is Alelo's page, apart so the prints draw the rest. */
@Composable
internal fun AleloPage(step: SiteStep, host: String, source: String, onClose: () -> Unit, onRetry: () -> Unit, onCopy: () -> Unit, site: @Composable () -> Unit) = SitePage(
    words(source),
    mark = { Image(painterResource(R.drawable.alelo_mark), contentDescription = "Alelo", modifier = Modifier.width(70.dp).height(46.dp)) },
    step, host, onClose, onRetry, site, onCopy,
)

/** Starts the visit to the cards, which runs once a page however many times it is asked, and picks up its end. */
private suspend fun WebView.pickUp(script: String): String? {
    if (url?.toUri()?.host != SITE) return null
    evaluateJavascript(script, null)
    return ask(PICK_UP)
}
