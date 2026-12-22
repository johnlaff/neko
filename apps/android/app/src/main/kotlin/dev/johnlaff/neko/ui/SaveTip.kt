package dev.johnlaff.neko.ui

import android.content.Context
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.Saving
import dev.johnlaff.neko.data.SavingStep
import dev.johnlaff.neko.ui.Format.money
import dev.johnlaff.neko.ui.Format.shortDate
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** The payday whose tip this phone set aside: the next one shows again (the site's neko.saveTipGone). */
internal object SaveTipGone {
    private const val KEY = "saveTipGone"
    private fun prefs(context: Context) = context.getSharedPreferences("neko.ui", Context.MODE_PRIVATE)
    fun read(context: Context): String? = prefs(context).getString(KEY, null)
    fun keep(context: Context, date: String) = prefs(context).edit { putString(KEY, date) }
}

/**
 * Dia de guardar, on the payday only (pay yourself first), as the site's (web/SaveTip.tsx): how much
 * fits, the proof that the account still holds, and one button. It opens the same form as Lançar à
 * mão, already filled, which says what the reserve gets to and writes only on Lançar. Both sentences
 * are about the amount the tip offers: with another one typed, the reserve's goes, and past the offer
 * so does the account's, which no longer holds. The cross puts it away until the next payday, on this
 * phone.
 */
@Composable
internal fun SaveTip(
    s: Saving,
    step: SavingStep?,
    today: String,
    /** Null while Neko does not launch: the tip opens the sheet instead. */
    launcher: Launcher?,
    /** The launch, kept by the screen: the tip scrolled away still hears its answer. */
    launch: Action,
    /** The sheet on today's row, where to write it by hand. */
    sheetUrl: String?,
    /** The entry as it was typed, and the id Desfazer takes. */
    onLaunched: (JsonObject, String) -> Unit,
    onGone: () -> Unit,
) {
    val l = LocalLedger.current
    val context = LocalContext.current
    var open by rememberSaveable { mutableStateOf(false) }
    // The amount in the form; null while the field has none.
    var typed by rememberSaveable { mutableStateOf<Long?>(s.amount) }
    val past = open && typed?.let { it > s.amount } == true
    val title = @Composable { modifier: Modifier ->
        Text("Dá pra guardar ${money(s.amount)} hoje", modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall)
    }
    // With large text the title takes the card's whole width, under the icon and the cross.
    val large = largeText()
    Panel(gap = 10.dp) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            FactTile(PiggyIcon, l.pos, l.surface2)
            if (large) Spacer(Modifier.weight(1f)) else title(Modifier.weight(1f).align(Alignment.CenterVertically))
            // Its 48 target reaches into the card's own padding, so the cross stands on its corner.
            Box(
                Modifier.offset(x = 8.dp, y = (-8).dp).size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onGone),
                contentAlignment = Alignment.Center,
            ) { Icon(painterResource(R.drawable.ic_close), "Dispensar até o próximo salário", tint = l.muted, modifier = Modifier.size(18.dp)) }
        }
        if (large) title(Modifier)
        Text(
            buildAnnotatedString {
                val strong = SpanStyle(color = l.text, fontWeight = FontWeight.SemiBold)
                if (past) {
                    append("Passa do que dá pra guardar hoje: ")
                    withStyle(strong) { append(money(s.amount)) }
                    append(".")
                } else {
                    append("Pela planilha, ficam pelo menos ")
                    withStyle(strong) { append(money(s.leftAtLowest)) }
                    append(" na conta até ${shortDate(s.until).replace(' ', '\u00A0')}.")
                }
            },
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            color = l.muted,
            style = MaterialTheme.typography.bodyMedium,
        )
        if (open && launcher != null) {
            step?.takeIf { typed == s.amount }?.let { Text("${Learn.saveStepText(it)}.", color = l.muted, style = MaterialTheme.typography.bodyMedium) }
            val draft = buildJsonObject {
                put("type", "new")
                put("kind", "reserva")
                put("amount", s.amount)
                put("date", today)
                put("description", "Reserva")
            }
            EntryForm(EntryUse.Save(draft), launcher, today, emptyList(), launch, onAmount = { typed = it }, onCancel = { open = false }) { entry ->
                launch.run {
                    onLaunched(entry, launcher.launch(entry, null))
                    open = false
                }
            }
        } else if (launcher != null) {
            SoftButton("Lançar na Economia", Modifier.fillMaxWidth().padding(top = 4.dp)) {
                // The offer may have changed since the last time (a launch, a new reading).
                typed = s.amount
                launch.reset()
                open = true
            }
        } else sheetUrl?.let { url ->
            SoftButton("Abrir a planilha", Modifier.fillMaxWidth().padding(top = 4.dp)) {
                context.open(url)
            }
        }
    }
}
