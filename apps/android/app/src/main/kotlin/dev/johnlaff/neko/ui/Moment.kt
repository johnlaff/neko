package dev.johnlaff.neko.ui

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.edit
import dev.johnlaff.neko.R

/** What this phone keeps of the moments (the site's arrival.ts and told.ts). */
interface MomentMemory {
    /** The last day the app was opened by its own icon, `yyyy-MM-dd`: a moment opens by itself once a day. */
    var last: String?

    /**
     * The ids already told here. The Worker keeps them for every device; this copy holds until it
     * does, so an older reading, the app offline or a mark that did not get there never brings one back.
     */
    var told: List<String>

    class InMemory(override var last: String? = null, override var told: List<String> = emptyList()) : MomentMemory

    class Stored(context: Context) : MomentMemory {
        private val prefs = context.getSharedPreferences("neko.ui", Context.MODE_PRIVATE)
        override var last: String?
            get() = prefs.getString("momentDay", null)
            set(value) = prefs.edit { putString("momentDay", value) }
        override var told: List<String>
            get() = prefs.getString("momentsTold", null)?.lines().orEmpty()
            set(value) = prefs.edit { putString("momentsTold", value.joinToString("\n")) }
    }
}

/**
 * The day's moment waiting in Hoje (the site's MomentLine): its name in a line that opens it, and the
 * cross in a column of its own, which sets it aside for good.
 */
@Composable
internal fun MomentLine(name: String, onOpen: () -> Unit, onGone: () -> Unit, inTop: Boolean) {
    val l = LocalLedger.current
    val told = Format.maskMoney(name)
    val shape = RoundedCornerShape(Radii.inner)
    Row(
        Modifier.fillMaxWidth().background(if (inTop) l.surface2 else l.surface, shape)
            .then(if (inTop) Modifier else Modifier.border(1.dp, l.border, shape))
            .clip(shape),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            Modifier.weight(1f).clickable(onClickLabel = "abrir", role = Role.Button, onClick = onOpen)
                .heightIn(min = 48.dp).padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(PlayIcon, contentDescription = null, tint = l.text, modifier = Modifier.size(20.dp))
            Text(
                "$told\u00a0›",
                Modifier.semantics { contentDescription = told },
                color = l.text,
                style = MaterialTheme.typography.labelLarge.copy(lineHeight = 18.sp, fontWeight = FontWeight.SemiBold),
            )
        }
        Box(
            Modifier.size(48.dp).clip(CircleShape).clickable(onClickLabel = "dispensar", role = Role.Button, onClick = onGone),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(R.drawable.ic_close), "Dispensar", tint = l.faint, modifier = Modifier.size(18.dp))
        }
    }
}
