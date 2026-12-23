package dev.johnlaff.neko.ui

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.net.Uri
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.net.toUri
import androidx.core.view.WindowCompat
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.PointsReading
import dev.johnlaff.neko.data.SentReading
import dev.johnlaff.neko.data.liveloLapses
import dev.johnlaff.neko.data.liveloReading
import dev.johnlaff.neko.data.with
import java.util.UUID
import kotlin.coroutines.resume
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

private const val SITE = "www.livelo.com.br"
private const val SIGN_IN = "acesso.livelo.com.br"

/** A page of Livelo's own, the only ones the visit goes to. */
private fun Uri.isLivelo() = scheme == "https" && (host == "livelo.com.br" || host.orEmpty().endsWith(".livelo.com.br"))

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

/** How long the sign-in page may take to open, the statement to say its numbers, and then its list. */
private const val OPEN_WITHIN = 30_000L
private const val READ_WITHIN = 60_000L
private const val LIST_WITHIN = 20_000L
private const val LOOK_EVERY = 1_500L
/** The list turns its pages without asking the site again. */
private const val TURN_EVERY = 250L

/** Times the sign-in may come back: one is right, and a site that goes round never gets there. */
private const val ROUNDS = 3

internal enum class LiveloStep {
    /** Livelo's site is opening its sign-in page. */
    Opening,
    /** The owner is on it. */
    SignIn,
    /** Signed in: the statement is opening, and the app waits for its numbers. */
    Reading,
    /** Read and on its way to Neko; Livelo's page is already gone. */
    Saving,
    /** Livelo's site did not open, or the connection dropped on the way. */
    Unopened,
    /** The site refused, went round, or never said the numbers. */
    Unread,
    /** Neko did not get the reading. */
    Unsaved;

    /** Livelo's page is there, on screen or behind what the app says. */
    val onSite get() = this == Opening || this == SignIn || this == Reading
}

/** One visit to Livelo's site, from the addresses its pages open. */
internal class LiveloVisit {
    var step by mutableStateOf(LiveloStep.Opening)
        private set
    /** Whose page is on screen, as the bar over it says. */
    var host by mutableStateOf(SITE)
        private set
    private var asked = false
    private var rounds = 0

    fun opened(url: String) {
        val at = url.toUri()
        host = at.host ?: return
        if (!step.onSite) return
        // Links are stopped before they open (LiveloClient); a form sent elsewhere is only seen here.
        if (!at.isLivelo()) step = LiveloStep.Unread
        if (host != SITE || at.path != RETURN) return
        rounds++
        step = if (at.getQueryParameter("code") == null || rounds > ROUNDS) LiveloStep.Unread else LiveloStep.Reading
    }

    /** A page is painted: the sign-in is uncovered only then, so a slow one is not a blank sheet. */
    fun shown(url: String) {
        if (step == LiveloStep.Opening && url.toUri().host == SIGN_IN) step = LiveloStep.SignIn
    }

    /** Whether the page that just loaded is the one to start the sign-in from: the site's first. */
    fun startsAt(url: String): Boolean {
        if (asked || url.toUri().host != SITE) return false
        asked = true
        return true
    }

    /** Livelo answered with an error, or took too long. On the sign-in page, its own words say what is wrong. */
    fun refused() {
        if (step == LiveloStep.Opening) step = LiveloStep.Unopened
        if (step == LiveloStep.Reading) step = LiveloStep.Unread
    }

    /** A page that did not come at all: there are no words of Livelo's to read. */
    fun dropped() {
        if (step.onSite) step = LiveloStep.Unopened
    }

    fun saving() {
        step = LiveloStep.Saving
    }

    fun unsaved() {
        step = LiveloStep.Unsaved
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

/** What a visit read, kept until Neko has it; [at] is when the page said the balance. */
private class Read(private val points: PointsReading, private val at: Long) {
    private val id = UUID.randomUUID().toString()

    fun sent() = SentReading(points, id, ago = (SystemClock.elapsedRealtime() - at) / 1_000)
}

/**
 * Pontos Livelo › Ver na Livelo (specs/011-pontos): the owner signs in on Livelo's own page, and the
 * app reads the balance and what expires, and leaves, erasing the session. The password only goes to
 * Livelo: nothing typed there is read, and no cookie is.
 */
@Composable
internal fun LiveloLogin(save: (SentReading, after: (Boolean) -> Unit) -> Unit, onClose: () -> Unit) {
    var visit by remember { mutableStateOf(LiveloVisit()) }
    var read by remember { mutableStateOf<Read?>(null) }
    val close by rememberUpdatedState(onClose)
    // An answer that comes after the owner left has nothing to close: another visit may be open.
    var here by remember { mutableStateOf(true) }
    DisposableEffect(Unit) { onDispose { here = false } }
    fun send(reading: Read) {
        read = reading
        visit.saving()
        save(reading.sent()) { saved ->
            when {
                !here -> Unit
                saved -> close()
                else -> visit.unsaved()
            }
        }
    }
    // To the edges, so what the keyboard covers is known (safeDrawing) and Livelo's fields stay over it.
    Dialog({ close() }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false, dismissOnClickOutside = false)) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        val light = !isSystemInDarkTheme()
        SideEffect {
            window ?: return@SideEffect
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            val bars = WindowCompat.getInsetsController(window, window.decorView)
            bars.isAppearanceLightStatusBars = light
            // Under Livelo's page the ground is white in both themes.
            bars.isAppearanceLightNavigationBars = light || visit.step == LiveloStep.Opening || visit.step == LiveloStep.SignIn
        }
        LiveloPage(
            visit.step, visit.host, onClose = { close() },
            // What was read is not lost with the connection: only what is missing is done again.
            onRetry = { read?.let(::send) ?: run { visit = LiveloVisit() } },
        ) { key(visit) { LiveloSite(visit, onRead = { points, at -> send(Read(points, at)) }, onLeave = { close() }) } }
    }
}

/** What is on screen at each [step]; [site] is Livelo's page, apart so the prints draw the rest. */
@Composable
internal fun LiveloPage(step: LiveloStep, host: String, onClose: () -> Unit, onRetry: () -> Unit, site: @Composable () -> Unit) {
    val l = LocalLedger.current
    Column(Modifier.fillMaxSize().background(l.bg).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp).heightIn(min = 52.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Entrar na Livelo", Modifier.weight(1f).semantics { heading() }, color = l.text, style = MaterialTheme.typography.titleMedium)
            TextButton(onClick = onClose) { Text("Fechar", color = l.muted) }
        }
        Box(Modifier.fillMaxSize()) {
            if (step.onSite) Column(Modifier.fillMaxSize()) {
                // Read before typing; with the keyboard up, large text would leave the page no room.
                if (WindowInsets.ime.getBottom(LocalDensity.current) == 0) Text(
                    "A senha vai direto para a Livelo. O Neko lê só o saldo e o vencimento, e não guarda a sessão.",
                    Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp),
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                )
                SiteSheet(host, opening = step == LiveloStep.Opening, site)
            }
            when (step) {
                LiveloStep.Opening, LiveloStep.SignIn -> Unit
                LiveloStep.Reading, LiveloStep.Saving -> Said(
                    "Lendo saldo e vencimento",
                    "Leva alguns segundos e volta sozinho para Pontos Livelo.",
                    mark = {
                        Icon(painterResource(R.drawable.livelo_mark), contentDescription = "Livelo", tint = l.text, modifier = Modifier.width(121.8.dp).height(26.dp))
                        LinearProgressIndicator(Modifier.padding(top = 22.dp).width(160.dp), color = l.text, trackColor = l.surface3)
                    },
                )
                LiveloStep.Unopened, LiveloStep.Unread, LiveloStep.Unsaved -> Said(
                    when (step) {
                        LiveloStep.Unopened -> "A Livelo não abriu"
                        LiveloStep.Unread -> "A Livelo não mostrou o vencimento"
                        else -> "O Neko não guardou a leitura"
                    },
                    if (step == LiveloStep.Unread) "O saldo continua vindo dos e-mails." else "Confira a conexão e tente de novo.",
                    mark = {
                        Box(Modifier.size(56.dp).background(l.surface2, CircleShape), contentAlignment = Alignment.Center) {
                            Icon(AlertIcon, contentDescription = null, tint = l.warn, modifier = Modifier.size(24.dp))
                        }
                    },
                ) {
                    Answer("Tentar de novo", Modifier.fillMaxWidth(), filled = true, onClick = onRetry)
                    Answer("Agora não", Modifier.fillMaxWidth(), raised = true, onClick = onClose)
                }
            }
        }
    }
}

/** Livelo's page is white in both themes, and so is the bar over it that says whose page it is. */
private val PAGE = Color.White
private val PAGE_INK = Color(0xFF5F5A52)
private val PAGE_LINE = Color(0xFFE6E2DA)

@Composable
private fun SiteSheet(host: String, opening: Boolean, site: @Composable () -> Unit) {
    val small = MaterialTheme.typography.labelMedium.copy(color = PAGE_INK, fontWeight = FontWeight.Medium)
    Column(Modifier.fillMaxSize().clip(RoundedCornerShape(topStart = Radii.panel, topEnd = Radii.panel)).background(PAGE)) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        ) {
            Icon(LockIcon, contentDescription = null, tint = PAGE_INK, modifier = Modifier.size(14.dp))
            Text(host, style = small)
        }
        HorizontalDivider(color = PAGE_LINE)
        Box(Modifier.fillMaxSize().aboveKeyboard()) {
            site()
            // The site's first page only passes by on the way to the sign-in.
            if (opening) Row(
                Modifier.fillMaxSize().covers().background(PAGE).semantics { liveRegion = LiveRegionMode.Polite },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            ) {
                Spinner(PAGE_INK)
                Text("Abrindo a Livelo…", style = small)
            }
        }
    }
}

/** Over the keyboard and the system's bar; what is behind keeps the ground to the edge. */
@Composable
private fun Modifier.aboveKeyboard() = windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))

/** Takes the taps meant for it, so none reaches Livelo's page behind. */
private fun Modifier.covers() = pointerInput(Unit) {}

/** One thing said over everything, and what to answer. */
@Composable
private fun Said(title: String, sub: String, mark: @Composable () -> Unit, answers: (@Composable () -> Unit)? = null) {
    val l = LocalLedger.current
    Column(
        Modifier.fillMaxSize().covers().background(l.bg).aboveKeyboard().verticalScroll(rememberScrollState()).padding(horizontal = 32.dp, vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Column(Modifier.widthIn(max = 420.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            mark()
            Column(
                Modifier.padding(top = 22.dp).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(title, color = l.text, style = MaterialTheme.typography.titleLarge.copy(fontSize = 20.sp, fontWeight = FontWeight.SemiBold), textAlign = TextAlign.Center)
                Text(sub, color = l.muted, style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
            }
            if (answers != null) Column(Modifier.padding(top = 28.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { answers() }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun LiveloSite(visit: LiveloVisit, onRead: (PointsReading, at: Long) -> Unit, onLeave: () -> Unit) {
    var web by remember { mutableStateOf<WebView?>(null) }
    val read by rememberUpdatedState(onRead)
    val step = visit.step
    LaunchedEffect(step, web) {
        val page = web ?: return@LaunchedEffect
        when (step) {
            LiveloStep.Opening -> {
                delay(OPEN_WITHIN)
                visit.refused()
            }
            LiveloStep.Reading -> {
                val top = settledReading { page.says(STATEMENT) }
                // The list takes a while, and an exchange meanwhile comes after this balance.
                val at = SystemClock.elapsedRealtime()
                if (top == null) visit.refused()
                else read(top.copy(expiring = top.expiring?.let { listed(it, { page.says(ROWS) }) { page.evaluateJavascript(ONWARD, null) } }), at)
            }
            else -> Unit
        }
    }
    // From another page of the sign-in, such as a forgotten password, back is to the one before.
    BackHandler(step == LiveloStep.SignIn) { web?.takeIf { it.cameFromSignIn() }?.goBack() ?: onLeave() }
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { context ->
            WebView(context).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                webViewClient = LiveloClient(visit)
                val cookies = CookieManager.getInstance()
                cookies.setAcceptCookie(true)
                cookies.setAcceptThirdPartyCookies(this, true)
                // What an earlier visit left, if the app was closed in the middle of it.
                cookies.removeAllCookies { loadUrl("https://$SITE/") }
                web = this
            }
        },
        // Behind what the app says, a screen reader has nothing to find in it.
        update = {
            it.importantForAccessibility =
                if (step == LiveloStep.SignIn) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        },
        onRelease = WebView::leaveLivelo,
    )
}

private suspend fun WebView.says(what: String): String = if (url?.toUri()?.host != SITE) "" else suspendCancellableCoroutine { asked ->
    evaluateJavascript(what) { said -> if (asked.isActive) asked.resume(Json.parseToJsonElement(said).jsonPrimitive.contentOrNull.orEmpty()) }
}

private fun WebView.cameFromSignIn() = copyBackForwardList().run {
    currentIndex > 0 && getItemAtIndex(currentIndex - 1).url.toUri().host == SIGN_IN
}

/** The end of a visit, whichever way it ended: nothing of the owner's session stays on the phone. */
private fun WebView.leaveLivelo() {
    stopLoading()
    clearCache(true)
    destroy()
    WebStorage.getInstance().deleteAllData()
    CookieManager.getInstance().run {
        removeAllCookies(null)
        flush()
    }
}

/** Keeps the visit on Livelo's own site, and tells [visit] each page it opens. */
private class LiveloClient(private val visit: LiveloVisit) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
        request.isForMainFrame && !request.url.isLivelo()

    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) = visit.opened(url)

    override fun onPageCommitVisible(view: WebView, url: String) = visit.shown(url)

    override fun onPageFinished(view: WebView, url: String) {
        visit.shown(url)
        if (visit.startsAt(url)) view.evaluateJavascript(START, null)
    }

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) visit.dropped()
    }

    override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
        if (request.isForMainFrame) visit.refused()
    }
}
