package dev.johnlaff.neko.ui

import android.net.Uri
import android.os.SystemClock
import android.webkit.WebView
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.PointsReading
import dev.johnlaff.neko.data.SentReading
import dev.johnlaff.neko.data.liveloLapses
import dev.johnlaff.neko.data.liveloReading
import dev.johnlaff.neko.data.with
import java.util.UUID
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

private const val SITE = "www.livelo.com.br"
private const val SIGN_IN = "acesso.livelo.com.br"

/** Where Livelo's sign-in comes back to, before its site goes on to the statement. */
private const val RETURN = "/redirect-login-page"

/**
 * Starts the sign-in as the site's own button does. The statement's address, opened signed out, does
 * not work: Livelo's cache answers it with someone else's half of a sign-in, which never ends.
 */
private const val START = """
fetch('/api/login/token', { credentials: 'include' })
  .then(function () { return fetch('/api/login/loginPage?currentPath=%2Fextrato', { credentials: 'include' }); })
  .then(function (r) { return r.json(); })
  .then(function (d) { location.assign(d.loginUrl); });
"""

/** The few words of the statement that say the points. Nothing else of the page comes to the app. */
private const val STATEMENT = """
(function () {
  var text = document.body ? document.body.innerText : '';
  var at = text.search(/total de pontos/i);
  return at < 0 ? '' : text.substr(at, 240);
})()
"""

/** What the statement's list of points to expire has on screen, a row a line. */
private const val ROWS = """
Array.prototype.map.call(document.querySelectorAll('.table_transactions__to_expire'), function (row) {
  return row.innerText.replace(/\s+/g, ' ').trim();
}).join('\n')
"""

/** Goes on in that list: to its next page, or first to the list, from "Ver detalhes" under "Pontos a expirar". */
private const val ONWARD = """
(function () {
  var listed = document.querySelector('.table_transactions__to_expire');
  var card = document.getElementById('pointsDetailsTitletrue');
  var to = listed
    ? document.querySelector('[data-testid$="Pagination_NextPage"]')
    : card && card.parentElement.parentElement.querySelector('button, [data-testid$="pointsToExpiretrue"]');
  if (to) to.click();
})()
"""

/** How long the statement may take to say its numbers, and then its list. */
private const val READ_WITHIN = 60_000L
private const val LIST_WITHIN = 20_000L
private const val LOOK_EVERY = 1_500L
/** The list turns its pages without asking the site again. */
private const val TURN_EVERY = 250L

/** Times the sign-in may come back: one is right, and a site that goes round never gets there. */
private const val ROUNDS = 3

/** One visit to Livelo's site, from the addresses its pages open. */
internal class LiveloVisit : SiteVisit(SITE, SIGN_IN, listOf("livelo.com.br")) {
    private var asked = false
    private var rounds = 0

    override fun cameTo(at: Uri) {
        if (at.path != RETURN) return
        rounds++
        step = if (at.getQueryParameter("code") == null || rounds > ROUNDS) SiteStep.Unread else SiteStep.Reading
    }

    /** The sign-in starts once, from the site's first page. */
    override fun onLoaded(url: String): String? {
        if (asked || url.toUri().host != SITE) return null
        asked = true
        return START
    }
}

/**
 * The statement's numbers once they settle: the page fills in pieces, so what it says counts when it
 * says the same twice in a row. Null when it never does.
 */
internal suspend fun settledReading(statement: suspend () -> String): PointsReading? = withTimeoutOrNull(READ_WITHIN) {
    var last: PointsReading? = null
    while (true) {
        delay(LOOK_EVERY)
        val now = liveloReading(statement())
        if (now != null && now == last) break
        last = now
    }
    last
}

/**
 * What expires on each day, from the list under "Ver detalhes": [rows] says the ones on screen and
 * [onward] goes on, to the list and then page by page, until they make the sum the top says. As it
 * was, with that sum alone, when they never do.
 */
internal suspend fun listed(of: PointsReading.Expiring, rows: suspend () -> String, onward: () -> Unit): PointsReading.Expiring {
    val read = mutableListOf<PointsReading.Lapse>()
    withTimeoutOrNull(LIST_WITHIN) {
        var last = ""
        var taken = ""
        while (read.sumOf { it.points } < of.points) {
            val now = rows()
            // Once a page: a second tap before it turns would skip the one after.
            if (now.isEmpty()) onward()
            else if (now == last && now != taken) {
                read += liveloLapses(now) ?: break
                taken = now
                onward()
            }
            last = now
            delay(TURN_EVERY)
        }
    }
    return of.with(read)
}

private val WORDS = SiteWords(
    title = "Entrar na Livelo",
    promise = "A senha vai direto para a Livelo. O Neko lê só o saldo e o vencimento, e não guarda a sessão.",
    opening = "Abrindo a Livelo…",
    reading = "Lendo saldo e vencimento",
    returns = "Leva alguns segundos e volta sozinho para Pontos Livelo.",
    unopened = "A Livelo não abriu",
    unread = "A Livelo não mostrou o vencimento",
    still = "O saldo continua vindo dos e-mails.",
)

/**
 * Pontos Livelo › Ver na Livelo (specs/011-pontos): the owner signs in on Livelo's own page, and the
 * app reads the balance and what expires, and leaves, erasing the session.
 */
@Composable
internal fun LiveloLogin(save: (SentReading, after: (Boolean) -> Unit) -> Unit, onClose: () -> Unit) = SiteLogin(
    ::LiveloVisit,
    save = { read: SentReading, ago, after -> save(read.copy(ago = ago), after) },
    onClose,
    screen = { visit, close, retry, site -> LiveloPage(visit.step, visit.host, close, retry, site) },
) { visit, onRead, onLeave ->
    SiteWeb(visit, onLeave) { page ->
        val top = settledReading { page.says(STATEMENT) } ?: return@SiteWeb visit.refused()
        // The list takes a while, and an exchange meanwhile comes after this balance.
        val at = SystemClock.elapsedRealtime()
        val all = top.copy(expiring = top.expiring?.let { listed(it, { page.says(ROWS) }) { page.evaluateJavascript(ONWARD, null) } })
        // One id for the reading, so sending it again after an answer that got lost counts it once.
        onRead(SentReading(all, UUID.randomUUID().toString(), ago = 0), at)
    }
}

/** What is on screen at each [step]; [site] is Livelo's page, apart so the prints draw the rest. */
@Composable
internal fun LiveloPage(step: SiteStep, host: String, onClose: () -> Unit, onRetry: () -> Unit, site: @Composable () -> Unit) = SitePage(
    WORDS,
    mark = { Icon(painterResource(R.drawable.livelo_mark), contentDescription = "Livelo", tint = LocalLedger.current.text, modifier = Modifier.width(121.8.dp).height(26.dp)) },
    step, host, onClose, onRetry, site,
)

private suspend fun WebView.says(what: String): String = if (url?.toUri()?.host != SITE) "" else ask(what).orEmpty()
