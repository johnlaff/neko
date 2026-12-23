package dev.johnlaff.neko.ui

import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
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
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import dev.johnlaff.neko.BuildConfig
import dev.johnlaff.neko.R
import kotlin.coroutines.resume
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

/** Where a visit to another company's own site is, while the owner is signed in there. */
internal enum class SiteStep {
    /** The site is opening its sign-in page. */
    Opening,
    /** The owner is on it. */
    SignIn,
    /** Signed in: the site is opening what the app came to read. */
    Reading,
    /** Read and on its way to Neko; the site's page is already gone. */
    Saving,
    /** The site did not open, or the connection dropped on the way. */
    Unopened,
    /** The site refused, went round, or never said what the app came for. */
    Unread,
    /** Neko did not get the reading. */
    Unsaved;

    /** The site's page is there, on screen or behind what the app says. */
    val onSite get() = this == Opening || this == SignIn || this == Reading
}

/** The name of a page, as `home`; not a code, which has digits or capitals. */
private val PLAIN = Regex("[a-z-]{0,24}")

/**
 * One visit to a site, from the addresses its pages open: [site] is where it starts, [signIn] whose
 * page asks for the password, and [domains] the only ones it goes to.
 */
internal abstract class SiteVisit(val site: String, val signIn: String, private val domains: List<String>) {
    var step by mutableStateOf(SiteStep.Opening)
        protected set
    /** Whose page is on screen, as the bar over it says. */
    var host by mutableStateOf(site)
        private set
    /** The site itself did not open, which is not a connection that dropped. */
    protected var refused = false
        private set

    /** Whether the owner stays signed in there for the next visit, on this phone only. */
    open val stays get() = false

    private val began = SystemClock.elapsedRealtime()
    private val trail = mutableListOf<String>()

    /** How the visit went, a line for each thing with its second, for the owner to copy when it fails. */
    val details get() = trail.joinToString("\n")

    /** Adds [what] to the [details]: never an amount, a name or a number of the owner's. */
    protected fun note(what: String) {
        if (trail.lastOrNull()?.substringAfter(' ') != what) trail += "+${(SystemClock.elapsedRealtime() - began) / 1_000}s $what"
    }

    /** Whose page and which, without what may be the owner's: only the start of the address, if it is a plain word. */
    private fun note(at: Uri) {
        val page = at.pathSegments.firstOrNull().orEmpty().let { if (PLAIN.matches(it)) it else "*" }
        note("${at.scheme}://${at.host}/$page" + if (at.getQueryParameter("code") != null) " signed in" else "")
    }

    /** A page of the site's own. */
    fun owns(at: Uri) = at.scheme == "https" && domains.any { at.host == it || at.host.orEmpty().endsWith(".$it") }

    fun opened(url: String) {
        val at = url.toUri()
        host = at.host ?: return
        if (!step.onSite) return
        note(at)
        // Links are stopped before they open (SiteClient); a form sent elsewhere is only seen here.
        if (!owns(at)) step = SiteStep.Unread
        else if (host == site) cameTo(at)
    }

    /** The page that opened is of [site], not of its sign-in. */
    protected abstract fun cameTo(at: Uri)

    /** The address changed, on a new page or on the same one, as in a site that is one page only. */
    open fun moved(url: String) = Unit

    /** A page is painted: the sign-in is uncovered only then, so a slow one is not a blank sheet. */
    open fun shown(url: String) {
        if (step == SiteStep.Opening && url.toUri().host == signIn) step = SiteStep.SignIn
    }

    /** What to run on the page that just loaded, if anything. */
    open fun onLoaded(url: String): String? = null

    /** The sign-in is taking its time: whether to show the page there is, so the owner goes on by hand. */
    open fun waited() = Unit

    /** The page came with an error, such as 404. */
    open fun answered(status: Int) = refused("HTTP $status")

    /** The site answered with an error, or took too long. On the sign-in page, its own words say what is wrong. */
    fun refused(why: String = "too long") {
        note(why)
        refused = refused || step == SiteStep.Opening
        if (step == SiteStep.Opening) step = SiteStep.Unopened
        if (step == SiteStep.Reading) step = SiteStep.Unread
    }

    /** A page that did not come at all, by the browser's [code]: there are no words of the site's to read. */
    fun dropped(code: Int) {
        note("no page ($code)")
        if (step.onSite) step = SiteStep.Unopened
    }

    fun saving() {
        step = SiteStep.Saving
    }

    fun unsaved() {
        step = SiteStep.Unsaved
    }
}

/** What the app says around each site's page. */
internal class SiteWords(
    /** `Entrar na Livelo`. */
    val title: String,
    /** Where the password goes and what is read, over the page. */
    val promise: String,
    val opening: String,
    val reading: String,
    val returns: String,
    val unopened: String,
    val unread: String,
    /** What still holds without this reading. */
    val still: String,
)

/** What a visit read, kept until Neko has it; [at] is when the site said it. */
private class Read<R>(val what: R, private val at: Long) {
    val ago get() = (SystemClock.elapsedRealtime() - at) / 1_000
}

/**
 * A visit to another company's site, over the whole app: the owner signs in on the site's own page,
 * [page] reads what it came for, [save] sends it with how many seconds ago it was read, and the site
 * goes. The password only goes to that site: nothing typed there is read, and no cookie is.
 */
@Composable
internal fun <V : SiteVisit, R> SiteLogin(
    start: () -> V,
    save: (R, ago: Long, after: (Boolean) -> Unit) -> Unit,
    onClose: () -> Unit,
    screen: @Composable (V, onClose: () -> Unit, onRetry: () -> Unit, site: @Composable () -> Unit) -> Unit,
    page: @Composable (V, onRead: (R, at: Long) -> Unit, onLeave: () -> Unit) -> Unit,
) {
    var visit by remember { mutableStateOf(start()) }
    var read by remember { mutableStateOf<Read<R>?>(null) }
    val close by rememberUpdatedState(onClose)
    // An answer that comes after the owner left has nothing to close: another visit may be open.
    var here by remember { mutableStateOf(true) }
    DisposableEffect(Unit) { onDispose { here = false } }
    fun send(reading: Read<R>) {
        read = reading
        visit.saving()
        save(reading.what, reading.ago) { saved ->
            when {
                !here -> Unit
                saved -> close()
                else -> visit.unsaved()
            }
        }
    }
    // To the edges, so what the keyboard covers is known (safeDrawing) and the site's fields stay over it.
    Dialog({ close() }, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false, dismissOnClickOutside = false)) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        val light = !isSystemInDarkTheme()
        SideEffect {
            window ?: return@SideEffect
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            val bars = WindowCompat.getInsetsController(window, window.decorView)
            bars.isAppearanceLightStatusBars = light
            // Under the site's page the ground is white in both themes.
            bars.isAppearanceLightNavigationBars = light || visit.step == SiteStep.Opening || visit.step == SiteStep.SignIn
        }
        screen(
            visit, { close() },
            // What was read is not lost with the connection: only what is missing is done again.
            { read?.let(::send) ?: run { visit = start() } },
        ) { key(visit) { page(visit, { what, at -> send(Read(what, at)) }, { close() }) } }
    }
}

/** What is on screen at each [step]; [site] is the site's page, apart so the prints draw the rest. */
@Composable
internal fun SitePage(
    words: SiteWords,
    /** The company's own mark, while the app reads. */
    mark: @Composable () -> Unit,
    step: SiteStep,
    host: String,
    onClose: () -> Unit,
    onRetry: () -> Unit,
    site: @Composable () -> Unit,
    /** Copies how the visit went, where a failure of the site's can be told. */
    onCopy: (() -> Unit)? = null,
) {
    val l = LocalLedger.current
    Column(Modifier.fillMaxSize().background(l.bg).windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp).heightIn(min = 52.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(words.title, Modifier.weight(1f).semantics { heading() }, color = l.text, style = MaterialTheme.typography.titleMedium)
            TextButton(onClick = onClose) { Text("Fechar", color = l.muted) }
        }
        Box(Modifier.fillMaxSize()) {
            if (step.onSite) Column(Modifier.fillMaxSize()) {
                // Read before typing; with the keyboard up, large text would leave the page no room.
                if (WindowInsets.ime.getBottom(LocalDensity.current) == 0) Text(
                    words.promise,
                    Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp),
                    color = l.muted,
                    style = MaterialTheme.typography.bodyMedium,
                )
                SiteSheet(host, words.opening.takeIf { step == SiteStep.Opening }, site)
            }
            when (step) {
                SiteStep.Opening, SiteStep.SignIn -> Unit
                SiteStep.Reading, SiteStep.Saving -> Said(
                    words.reading,
                    words.returns,
                    mark = {
                        mark()
                        LinearProgressIndicator(Modifier.padding(top = 22.dp).width(160.dp), color = l.text, trackColor = l.surface3)
                    },
                )
                SiteStep.Unopened, SiteStep.Unread, SiteStep.Unsaved -> Said(
                    when (step) {
                        SiteStep.Unopened -> words.unopened
                        SiteStep.Unread -> words.unread
                        else -> "O Neko não guardou a leitura"
                    },
                    if (step == SiteStep.Unread) words.still else "Confira a conexão e tente de novo.",
                    mark = {
                        Box(Modifier.size(56.dp).background(l.surface2, CircleShape), contentAlignment = Alignment.Center) {
                            Icon(AlertIcon, contentDescription = null, tint = l.warn, modifier = Modifier.size(24.dp))
                        }
                    },
                ) {
                    Answer("Tentar de novo", Modifier.fillMaxWidth(), filled = true, onClick = onRetry)
                    Answer("Agora não", Modifier.fillMaxWidth(), raised = true, onClick = onClose)
                    if (onCopy != null && step != SiteStep.Unsaved) CopyDetails(onCopy)
                }
            }
        }
    }
}

/** The least of the answers, for whoever will look into the failure; what was copied is said under it. */
@Composable
private fun CopyDetails(onCopy: () -> Unit) {
    var copied by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        TextAction("Copiar detalhes do erro", { onCopy(); copied = true })
        if (copied) Text(
            "Detalhes copiados, sem valores nem lojas. Cole onde for pedir ajuda.",
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            color = LocalLedger.current.muted,
            style = MaterialTheme.typography.bodyMedium,
            textAlign = TextAlign.Center,
        )
    }
}

/** Puts how [visit] went where the owner can paste it, with the versions that it depends on. */
internal fun Context.copyDetails(title: String, visit: SiteVisit) {
    val versions = "Neko ${BuildConfig.VERSION_NAME}, Android ${Build.VERSION.RELEASE}, WebView ${WebViewCompat.getCurrentWebViewPackage(this)?.versionName}"
    val text = "$title\n$versions\n${visit.details}"
    getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(title, text))
}

/** The site's page is white in both themes, and so is the bar over it that says whose page it is. */
private val PAGE = Color.White
private val PAGE_INK = Color(0xFF5F5A52)
private val PAGE_LINE = Color(0xFFE6E2DA)

@Composable
private fun SiteSheet(host: String, opening: String?, site: @Composable () -> Unit) {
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
            if (opening != null) Row(
                Modifier.fillMaxSize().covers().background(PAGE).semantics { liveRegion = LiveRegionMode.Polite },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            ) {
                Spinner(PAGE_INK)
                Text(opening, style = small)
            }
        }
    }
}

/** Over the keyboard and the system's bar; what is behind keeps the ground to the edge. */
@Composable
private fun Modifier.aboveKeyboard() = windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom))

/** Takes the taps meant for it, so none reaches the site's page behind. */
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

/** How long the sign-in page may take to open, and when it starts to look late. */
private const val OPEN_WITHIN = 30_000L
private const val LATE_AFTER = 10_000L

/** The site itself, in a page of the phone's own browser; [read] is what the app does once signed in. */
@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun SiteWeb(visit: SiteVisit, onLeave: () -> Unit, read: suspend (WebView) -> Unit) {
    var web by remember { mutableStateOf<WebView?>(null) }
    val reading by rememberUpdatedState(read)
    val step = visit.step
    LaunchedEffect(step, web) {
        val page = web ?: return@LaunchedEffect
        when (step) {
            SiteStep.Opening -> {
                delay(LATE_AFTER)
                visit.waited()
                delay(OPEN_WITHIN - LATE_AFTER)
                visit.refused()
            }
            SiteStep.Reading -> reading(page)
            else -> Unit
        }
    }
    // From another page of the sign-in, such as a forgotten password, back is to the one before.
    BackHandler(step == SiteStep.SignIn) { web?.takeIf { it.cameFrom(visit.signIn) }?.goBack() ?: onLeave() }
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { context ->
            WebView(context).apply {
                if (visit.stays) keepApart(visit.site)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                webViewClient = SiteClient(visit)
                val (cookies) = left()
                cookies.setAcceptCookie(true)
                cookies.setAcceptThirdPartyCookies(this, true)
                val start = "https://${visit.site}/"
                // What an earlier visit left, if the app was closed in the middle of it.
                if (visit.stays) loadUrl(start) else cookies.removeAllCookies { loadUrl(start) }
                web = this
            }
        },
        // Behind what the app says, a screen reader has nothing to find in it.
        update = {
            it.importantForAccessibility =
                if (step == SiteStep.SignIn) View.IMPORTANT_FOR_ACCESSIBILITY_AUTO else View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        },
        onRelease = { it.leaveSite(visit.stays) },
    )
}

/** What a script says on the page: its text, or null for anything else. */
internal suspend fun WebView.ask(script: String): String? = suspendCancellableCoroutine { asked ->
    evaluateJavascript(script) { said -> if (asked.isActive) asked.resume(Json.parseToJsonElement(said).jsonPrimitive.contentOrNull) }
}

private fun WebView.cameFrom(host: String) = copyBackForwardList().run {
    currentIndex > 0 && getItemAtIndex(currentIndex - 1).url.toUri().host == host
}

/** The end of a visit, whichever way it ended: nothing of it stays on the phone, unless the sign-in [stays]. */
private fun WebView.leaveSite(stays: Boolean) {
    val left = left()
    stopLoading()
    if (!stays) clearCache(true)
    destroy()
    if (stays) left.cookies.flush() else left.erase()
}

/** Signs the owner out of every site opened in the app. */
internal fun forgetSites() {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
        val apart = ProfileStore.getInstance()
        apart.allProfileNames.mapNotNull(apart::getProfile).forEach { Left(it.cookieManager, it.webStorage).erase() }
    } else {
        Left(CookieManager.getInstance(), WebStorage.getInstance()).erase()
    }
}

/** What sites leave on the phone. */
private data class Left(val cookies: CookieManager, val storage: WebStorage) {
    fun erase() {
        storage.deleteAllData()
        cookies.removeAllCookies(null)
        cookies.flush()
    }
}

/** What the page of this visit leaves, and where. */
private fun WebView.left() =
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.getProfile(this).run { Left(cookieManager, webStorage) }
    else Left(CookieManager.getInstance(), WebStorage.getInstance())

/**
 * Gives [site] a place of its own on the phone, so the end of a visit to another one does not sign the
 * owner out of it. Before anything else is done with the page; without it, they share the one there is.
 */
private fun WebView.keepApart(site: String) {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.setProfile(this, site)
}

/** Keeps the visit on the site, and tells [visit] each page it opens. */
private class SiteClient(private val visit: SiteVisit) : WebViewClient() {
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
        request.isForMainFrame && !visit.owns(request.url)

    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) = visit.opened(url)

    override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = visit.moved(url)

    override fun onPageCommitVisible(view: WebView, url: String) = visit.shown(url)

    override fun onPageFinished(view: WebView, url: String) {
        visit.shown(url)
        visit.onLoaded(url)?.let { view.evaluateJavascript(it, null) }
    }

    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
        if (request.isForMainFrame) if (error.errorCode == ERROR_REDIRECT_LOOP) visit.refused("goes round") else visit.dropped(error.errorCode)
    }

    override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
        if (request.isForMainFrame) visit.answered(response.statusCode)
    }
}
