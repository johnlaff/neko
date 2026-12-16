package dev.johnlaff.neko.ui

import android.annotation.SuppressLint
import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.net.toUri
import kotlinx.coroutines.launch

/** Pluggy Passport, where Meu Pluggy's session lives since 15/12/2026 (specs/003-open-finance). */
private const val PASSPORT = "passport.pluggy.ai"

/**
 * Entrar no Meu Pluggy: its own sign-in (e-mail and a code) in a WebView, since its bot checks
 * pass only in a real browser. Once the WebView is back on Pluggy Passport, signed in, the app
 * hands Neko the cookies it ended with, which Neko keeps only if the site says they sign someone
 * in, and forgets them here so the two never renew the same session.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun MeuPluggyLogin(url: String, keep: suspend (String) -> Boolean, onDone: (Boolean?) -> Unit) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    val done by rememberUpdatedState(onDone)
    Dialog(onDismissRequest = { done(null) }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(l.bg)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp).heightIn(min = 52.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Entrar no Meu Pluggy", color = l.text, style = MaterialTheme.typography.titleMedium)
                TextButton(onClick = { done(null) }) { Text("Fechar", color = l.muted) }
            }
            Text(
                "Entre com seu e-mail e o código que chegar. O Neko guarda a sessão sozinho.",
                Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                color = l.muted,
                style = MaterialTheme.typography.bodySmall,
            )
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    val cookies = CookieManager.getInstance()
                    cookies.setAcceptCookie(true)
                    WebView(context).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        var sent = false
                        webViewClient = object : WebViewClient() {
                            override fun onPageFinished(view: WebView, page: String) {
                                val at = page.toUri()
                                if (sent || at.host != PASSPORT || (at.path ?: "").startsWith("/api/")) return
                                val header = cookies.getCookie("https://$PASSPORT") ?: return
                                sent = true
                                scope.launch {
                                    val kept = runCatching { keep(header) }.getOrDefault(false)
                                    cookies.removeAllCookies(null)
                                    done(kept)
                                }
                            }
                        }
                        // A sign-in left in the WebView from before is not the one Neko keeps.
                        cookies.removeAllCookies { loadUrl(url) }
                    }
                },
            )
        }
    }
}
