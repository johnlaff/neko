package dev.johnlaff.neko.ui

import android.app.Activity
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import dev.johnlaff.neko.NekoApp
import dev.johnlaff.neko.data.ApiException
import kotlinx.coroutines.launch

/**
 * Signs in with the passkey the phone already holds for the site: Credential Manager offers it
 * because the site's assetlinks.json vouches for this app. The Worker checks it as it checks the
 * site's and sets the same session cookie.
 */
private suspend fun signIn(activity: Activity): String? {
    val api = (activity.application as NekoApp).api
    return try {
        val options = api.passkeyLoginOptions()
        val result = CredentialManager.create(activity).getCredential(
            activity,
            GetCredentialRequest(listOf(GetPublicKeyCredentialOption(options))),
        )
        val credential = result.credential as? PublicKeyCredential
            ?: return "Esta chave de acesso não abre o Neko."
        api.passkeyLogin(credential.authenticationResponseJson)
        null
    } catch (_: GetCredentialCancellationException) {
        "Cancelado. Tente de novo quando quiser."
    } catch (_: NoCredentialException) {
        "Nenhuma chave de acesso do Neko neste aparelho. Crie uma no site com o convite e volte aqui."
    } catch (e: ApiException) {
        if (e.status == 403) "Esta chave de acesso não abre o Neko." else "O Neko não respondeu agora. Tente de novo daqui a pouco."
    } catch (_: Exception) {
        "Não deu para entrar agora. Confira a conexão e tente de novo."
    }
}

/**
 * The words above the middle, the button at the bottom; on a window wider than a phone, together. An
 * error over the button grows into the room between them and moves nothing (the site's `.login-go`).
 */
private class LoginRows(private val apart: Boolean) : Arrangement.Vertical {
    override fun Density.arrange(totalSize: Int, sizes: IntArray, outPositions: IntArray) {
        val free = (totalSize - sizes.sum()).coerceAtLeast(0)
        outPositions[0] = if (apart) minOf(((totalSize - sizes[0]) / 2.9f).toInt(), free) else (free / 2.2f).toInt()
        outPositions[1] = if (apart) totalSize - sizes[1] else outPositions[0] + sizes[0]
    }
}

@Composable
fun LoginScreen(onSignedIn: () -> Unit) {
    val activity = LocalActivity.current ?: return
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    LoginContent(busy, error) {
        busy = true
        error = null
        scope.launch {
            val failure = signIn(activity)
            busy = false
            if (failure == null) onSignedIn() else error = failure
        }
    }
}

/**
 * The login as the site's (web/Login.tsx): Hoje's good top taking the whole window, the mark and what
 * Neko does on the left, and the one button by the thumb.
 */
@Composable
internal fun LoginContent(busy: Boolean, error: String?, onEnter: () -> Unit) {
    val good = LocalLedger.current.heroGood
    val phone = with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() } < 544.dp
    WhiteStatusIcons(true)
    MaterialTheme(colorScheme = MaterialTheme.colorScheme, typography = MaterialTheme.typography.inColor(Color.White)) {
        CompositionLocalProvider(LocalLedger provides LocalLedger.current.onHero(good)) {
            val l = LocalLedger.current
            Box(Modifier.fillMaxSize().heroGround(good)) {
                WholeWindow(LoginRows(phone), Alignment.Start, Modifier.padding(start = 24.dp, end = 24.dp, top = 24.dp, bottom = 34.dp)) {
                    Column {
                        // White over the glow: the eyes keep the jade of the mark in dark, in both themes.
                        BrandMark(Modifier.width(96.dp), eyes = DarkLedger.accent)
                        Spacer(Modifier.height(22.dp))
                        Text(
                            "Neko",
                            style = MaterialTheme.typography.displayLarge.copy(fontSize = 44.sp, lineHeight = 48.sp, letterSpacing = (-0.04).em),
                            modifier = Modifier.semantics { heading() },
                        )
                        Spacer(Modifier.height(10.dp))
                        Text("Sua planilha, lida todo dia.", style = MaterialTheme.typography.bodyLarge.copy(fontSize = 18.sp, lineHeight = 25.sp))
                        Spacer(Modifier.height(28.dp))
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Point(TargetIcon, "Quanto ainda cabe no mês, toda manhã")
                            Point(CardIcon, "Cada fatura antes de fechar")
                            Point(SheetIcon, "Nada muda na planilha sem o seu toque")
                        }
                    }
                    Column(
                        Modifier.fillMaxWidth().padding(top = 40.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        error?.let {
                            // Read out as it appears: the button gives no other sign that sign-in failed.
                            Text(
                                it,
                                Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(12.dp)
                                    .semantics { liveRegion = LiveRegionMode.Polite },
                                style = MaterialTheme.typography.bodyLarge,
                            )
                        }
                        Button(
                            onClick = { if (!busy) onEnter() },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).semantics { if (busy) disabled() },
                            // Buttons are pills, as everywhere (DESIGN.md).
                            shape = CircleShape,
                            colors = ButtonDefaults.buttonColors(containerColor = if (busy) Color.White.copy(alpha = 0.8f) else Color.White, contentColor = l.bg),
                        ) {
                            Icon(FingerprintIcon, contentDescription = null, modifier = Modifier.size(withText()))
                            Spacer(Modifier.width(10.dp))
                            // The theme's text styles carry a color, which would win over the button's content color.
                            Text(
                                if (busy) "Aguardando o aparelho…" else "Entrar com digital ou rosto",
                                color = l.bg,
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 16.sp, lineHeight = 22.sp),
                                textAlign = TextAlign.Center,
                            )
                        }
                        Text(
                            "Sem senha: usa a chave de acesso deste aparelho.",
                            style = MaterialTheme.typography.labelMedium,
                            textAlign = TextAlign.Center,
                        )
                    }
                }
            }
        }
    }
}

/** An icon beside words is as tall as their line, and grows with them. */
@Composable
private fun withText(): Dp = with(LocalDensity.current) { 20.sp.toDp() }

/** One thing Neko does, beside its icon. */
@Composable
private fun Point(icon: ImageVector, text: String) = Row(
    horizontalArrangement = Arrangement.spacedBy(12.dp),
) {
    Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(withText()))
    Text(text, style = MaterialTheme.typography.bodyLarge.copy(lineHeight = 20.sp))
}
