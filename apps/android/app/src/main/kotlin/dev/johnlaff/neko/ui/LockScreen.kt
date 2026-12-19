package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** What shows while the app lock waits: no figure, only the way back in. */
@Composable
fun LockScreen(onUnlock: () -> Unit) {
    val l = LocalLedger.current
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        // The same mark as the login and the opening: the brand holds on every way in.
        BrandMark(Modifier.width(88.dp))
        Spacer(Modifier.height(20.dp))
        Text("Neko", style = MaterialTheme.typography.displayLarge, modifier = Modifier.semantics { heading() })
        Spacer(Modifier.height(8.dp))
        Text("Bloqueado neste aparelho.", color = l.muted, style = MaterialTheme.typography.bodyLarge)
        Spacer(Modifier.height(32.dp))
        Button(
            onClick = onUnlock,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            // Buttons round 10, as everywhere: pills are only for chips (DESIGN.md).
            shape = androidx.compose.foundation.shape.CircleShape,
            colors = ButtonDefaults.buttonColors(containerColor = l.text, contentColor = l.bg),
        ) {
            Text("Desbloquear", color = l.bg, style = MaterialTheme.typography.labelLarge)
        }
    }
}
