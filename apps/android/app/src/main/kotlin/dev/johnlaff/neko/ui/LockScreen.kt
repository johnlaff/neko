package dev.johnlaff.neko.ui

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The words in the middle of what the button leaves, the button at the bottom, by the thumb. */
private object OverTheButton : Arrangement.Vertical {
    override fun Density.arrange(totalSize: Int, sizes: IntArray, outPositions: IntArray) {
        val button = totalSize - sizes[1]
        outPositions[0] = ((button - sizes[0]) / 2).coerceAtLeast(0)
        outPositions[1] = button
    }
}

/**
 * What shows while the app lock waits: no figure, only the mark with its eyes closed, what is going
 * on and the way back in. The page's own ground, not a state's colour: a colour here would tell how
 * the month goes.
 */
@Composable
fun LockScreen(onUnlock: () -> Unit) {
    val l = LocalLedger.current
    WholeWindow(OverTheButton, Alignment.CenterHorizontally, Modifier.padding(horizontal = 24.dp, vertical = 32.dp)) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            BrandMark(Modifier.width(72.dp), closed = true)
            Spacer(Modifier.height(24.dp))
            Text(
                "Seus números estão protegidos",
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = 24.sp, lineHeight = 31.sp, textAlign = TextAlign.Center, lineBreak = LineBreak.Heading,
                ),
                modifier = Modifier.semantics { heading() },
            )
            Spacer(Modifier.height(8.dp))
            Text("Ficam escondidos até você desbloquear.", color = l.muted, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
        }
        // The circle and its word are one button; the press shows on the circle.
        val touch = remember { MutableInteractionSource() }
        Column(
            Modifier.padding(top = 32.dp).clickable(touch, indication = null, role = Role.Button, onClick = onUnlock),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                Modifier.size(88.dp).clip(CircleShape).background(l.surface2).border(1.dp, l.surface3, CircleShape)
                    .indication(touch, LocalIndication.current),
                contentAlignment = Alignment.Center,
            ) { Icon(FingerprintIcon, contentDescription = null, tint = l.text, modifier = Modifier.size(40.dp)) }
            Text("Desbloquear", style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp, lineHeight = 20.sp))
        }
    }
}
