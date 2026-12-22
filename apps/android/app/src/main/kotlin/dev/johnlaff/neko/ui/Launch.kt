package dev.johnlaff.neko.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import dev.johnlaff.neko.data.ApiException
import dev.johnlaff.neko.data.MiaEntry
import dev.johnlaff.neko.data.QueueLine
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

/*
 * What every way of launching shares (specs/005-lancamentos, as web/lancar/launch.tsx): the
 * requests, what was already answered on this phone, and Desfazer. The app sends back drafts the
 * Worker built; it never decides a cell.
 */

/** Para lançar and Lançar à mão, as the Worker answers them (AppModel.launcher). */
interface Launcher {
    /**
     * Writes in one request, refusing a line that changed; the launch's id, for Desfazer. `adjust`
     * is Outro valor: the bill due `first` takes `second` cents (web useLaunch adjust).
     */
    suspend fun launch(draft: JsonObject, key: String?, adjust: Pair<String, Long>? = null): String
    /** What a draft still being typed changes in the sheet, line by line; nothing is written. */
    suspend fun lines(draft: JsonObject, key: String?, adjust: Pair<String, Long>? = null): List<QueueLine>
    /** Tentar agora: Meu Pluggy reads every bank now, and Neko reads them after. */
    suspend fun refreshBanks(): Banks
    /** Meu Pluggy's login page, for Entrar when Neko has no session there. */
    suspend fun meuPluggySignIn(): String? = null
    /** Hands Neko the cookies the sign-in ended with; true once Neko keeps them. */
    suspend fun meuPluggySession(cookie: String): Boolean = false
    suspend fun undo(id: String): Boolean
    suspend fun ignore(key: String)
    suspend fun account(account: String, use: String)
    /** The Diário previsto on the days ahead at `value` per day; 0 takes it away. Its id, for Desfazer. */
    suspend fun previsto(value: Long): String
    suspend fun keepPrevisto()
    /** Lançar com a Mia; null while Mia is off or resting for the month. */
    val fill: (suspend (String, List<String>) -> MiaEntry?)? get() = null
}

/** What reading the banks again did: every bank read, one did not answer, or Neko must sign in to Meu Pluggy first. */
enum class Banks { Done, Failed, SignIn }

/** An undo id for Ignorar: Desfazer brings the item back instead of undoing a launch. */
const val IGNORED = "ignored:"

const val KEPT_TEXT = "Mantido. O Neko pergunta de novo em 3 meses"

/** How long Desfazer stays after a launch. */
internal const val UNDO_MS = 10_000L

/** Worker refusals whose message is written for the owner; any other text stays out of sight. */
private val SPOKEN = setOf("busy", "write", "writing-off", "sheet-structure")

/**
 * Why an action failed, in Portuguese the owner can act on: the Worker's own words when it
 * refused, and plain advice when the connection dropped (the same tap again writes once).
 */
internal fun reasonOf(e: Throwable): String = when {
    e is ApiException && e.code in SPOKEN && !e.message.isNullOrBlank() ->
        e.message!!.replaceFirstChar { it.uppercase() }
    e is ApiException -> "Algo falhou no Neko. Tente de novo daqui a pouco."
    else -> "A conexão caiu. Tente de novo: nada é gravado duas vezes."
}

/** Opens a page outside the app: the day in the sheet, Meu Pluggy. */
internal fun Context.open(url: String) = startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))

/** `2026-10-03` ↔ `03/10/2026`, the way a date is typed here. */
internal fun typedDate(iso: String) = "${iso.substring(8, 10)}/${iso.substring(5, 7)}/${iso.take(4)}"

internal fun isoDate(typed: String, year: String): String? {
    val m = Regex("""^(\d{1,2})/(\d{1,2})(?:/(\d{4}))?$""").find(typed.trim()) ?: return null
    val (d, mo, y) = m.destructured
    return runCatching { LocalDate.of((y.ifEmpty { year }).toInt(), mo.toInt(), d.toInt()).toString() }.getOrNull()
}

/**
 * What the bar at the bottom says, and what Desfazer on it undoes: a launch's id, an [IGNORED] key,
 * or null when it only tells. `key`: the item of Para lançar it answered. Its amounts are plain: the
 * bar hides them with the rest.
 */
class Toast(val text: String, val undo: String? = null, val key: String? = null)

/**
 * What Para lançar already had answered on this phone, and the bar at the bottom of Hoje (web
 * launch.tsx `answers` and `showToast`). It outlives the deck, a turn of the phone and a visit to
 * another tab.
 */
class Launches internal constructor(answered: Map<String, String> = emptyMap()) {
    /**
     * Each item answered (Lançar, Ignorar), by the reading of the sheet it was answered on. It stays
     * out until a newer reading says what became of it: a read that fails never offers again what
     * was already written.
     */
    var answered by mutableStateOf(answered)
        private set
    var toast by mutableStateOf<Toast?>(null)
        private set
    /** The item Desfazer or Trazer de volta just brought back: the deck puts it in front. */
    var back by mutableStateOf<String?>(null)
        private set

    fun say(toast: Toast?) {
        this.toast = toast
    }

    fun answer(key: String, readAt: String) {
        answered = answered + (key to readAt)
        if (back == key) back = null
    }

    fun bringBack(key: String) {
        answered = answered - key
        back = key
    }

    fun shown() {
        back = null
    }
}

@Composable
fun rememberLaunches(): Launches = rememberSaveable(
    saver = Saver<Launches, HashMap<String, String>>({ HashMap(it.answered) }, { Launches(it) }),
) { Launches() }

/**
 * One request of a card or a sheet (web useMutation): out once at a time, and its failure in words.
 * Done, it stays busy when what asked for it is on its way out (`stays`), so a second tap never sends
 * it again, until the deck shows it anew and calls [reset].
 */
internal class Action(private val scope: CoroutineScope) {
    var busy by mutableStateOf(false)
        private set
    /** Answered, and still busy on its way out. */
    var done by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    fun run(stays: Boolean = false, onFail: (String) -> Unit = {}, block: suspend () -> Unit) {
        if (busy) return
        busy = true
        error = null
        scope.launch {
            try {
                block()
                if (stays) done = true else busy = false
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                busy = false
                reasonOf(e).let { error = it; onFail(it) }
            }
        }
    }

    fun reset() {
        busy = false
        done = false
        error = null
    }
}

/**
 * A stroke icon from an SVG path on a 24px grid, drawn like the site's icons (web/icons.tsx);
 * `dots` are its filled parts.
 */
internal fun stroke(name: String, path: String, dots: String? = null): ImageVector =
    ImageVector.Builder(name = name, defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(
            pathData = PathParser().parsePathString(path).toNodes(),
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.75f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .apply { if (dots != null) addPath(PathParser().parsePathString(dots).toNodes(), fill = SolidColor(Color.Black)) }
        .build()

internal val CheckIcon = stroke("check", "m5 12.5 4.5 4.5L19 7.5")
internal val TodayIcon = stroke(
    "today",
    "M6.5 5h11a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4",
    dots = "M10.5 15a1.5 1.5 0 1 1 3 0a1.5 1.5 0 1 1-3 0",
)
internal val RefreshIcon = stroke("refresh", "M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5")
internal val ExternalIcon = stroke("external", "M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10")
internal val ArrowIcon = stroke("arrow", "M5 12h14M13 6l6 6-6 6")
internal val PixIcon = stroke("pix", "M12 3.5 20.5 12 12 20.5 3.5 12zM8.5 9.5 12 13l3.5-3.5")
internal val TrendUpIcon = stroke("trend up", "M3 17l6-6 4 4 8-8M15 7h6v6")
internal val TrendDownIcon = stroke("trend down", "M3 7l6 6 4-4 8 8M15 17h6v-6")
internal val ClockIcon = stroke("clock", "M3 12a9 9 0 1 1 18 0a9 9 0 1 1-18 0M12 7v5l3 2")
internal val PlusIcon = stroke("plus", "M12 5v14M5 12h14")
internal val MoreIcon = stroke(
    "more", "",
    dots = "M3.7 12a1.3 1.3 0 1 1 2.6 0a1.3 1.3 0 1 1-2.6 0M10.7 12a1.3 1.3 0 1 1 2.6 0a1.3 1.3 0 1 1-2.6 0M17.7 12a1.3 1.3 0 1 1 2.6 0a1.3 1.3 0 1 1-2.6 0",
)

@Composable
internal fun Small(
    text: String,
    filled: Boolean,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    spinning: Boolean = false,
    /** The one answer of a page or a form, in the site's 15px instead of .small's 14. */
    answer: Boolean = false,
    onClick: () -> Unit,
) {
    val l = LocalLedger.current
    val label = if (answer) MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp) else MaterialTheme.typography.labelLarge
    // Room above and below, and centred, when large text wraps a label (as the site's small buttons).
    val padding = PaddingValues(horizontal = 14.dp, vertical = 6.dp)
    if (filled) Button(
        onClick, modifier.heightIn(min = 44.dp), enabled = enabled, shape = CircleShape, contentPadding = padding,
        // Dimmed when off, as the site's disabled buttons.
        colors = ButtonDefaults.buttonColors(
            containerColor = l.text,
            contentColor = l.bg,
            disabledContainerColor = l.text.copy(alpha = 0.5f),
            disabledContentColor = l.bg,
        ),
    ) {
        if (spinning) CircularProgressIndicator(Modifier.padding(end = 8.dp).size(14.dp), color = l.bg, strokeWidth = 2.dp)
        Text(text, color = l.bg, fontWeight = FontWeight.SemiBold, style = label, textAlign = TextAlign.Center)
    }
    else OutlinedButton(
        onClick, modifier.heightIn(min = 44.dp), enabled = enabled, shape = CircleShape, contentPadding = padding,
        colors = ButtonDefaults.outlinedButtonColors(contentColor = l.text),
        border = BorderStroke(1.dp, if (enabled) l.borderInput else l.borderInput.copy(alpha = 0.5f)),
    ) {
        if (spinning) CircularProgressIndicator(Modifier.padding(end = 8.dp).size(14.dp), color = l.text, strokeWidth = 2.dp)
        Text(text, color = if (enabled) l.text else l.text.copy(alpha = 0.5f), fontWeight = FontWeight.SemiBold, style = label, textAlign = TextAlign.Center)
    }
}

@Composable
internal fun Failed(text: String) {
    Text(
        text,
        color = LocalLedger.current.neg,
        style = MaterialTheme.typography.bodyMedium,
        // Said at once, as the site's role="alert".
        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Assertive },
    )
}

/**
 * Desfazer, over the dock, for a few seconds after each launch. Each step of `ask` presses it, as
 * the Z key does on the screen around it (web aria-keyshortcuts="Z").
 */
@Composable
fun UndoBar(
    toast: Toast?,
    launcher: Launcher?,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
    ask: Int = 0,
    /** Undone: the item `toast.key` may show again. */
    onUndone: (Toast) -> Unit = {},
) {
    val l = LocalLedger.current
    val scope = rememberCoroutineScope()
    var text by remember(toast) { mutableStateOf(toast?.text) }
    var busy by remember(toast) { mutableStateOf(false) }
    var id by remember(toast) { mutableStateOf(toast?.undo) }
    // Longer when the system asks for it (TalkBack, a user's "time to take action" setting).
    val a11y = LocalAccessibilityManager.current
    LaunchedEffect(toast, text, busy) {
        if (text == null || busy) return@LaunchedEffect
        delay(a11y?.calculateRecommendedTimeoutMillis(UNDO_MS, containsIcons = false, containsText = true, containsControls = true) ?: UNDO_MS)
        onDone()
    }
    fun undoNow() {
        val undoing = id
        if (busy || undoing == null || toast == null || launcher == null) return
        busy = true
        scope.launch {
            text = runCatching { launcher.undo(undoing) }.fold(
                {
                    if (it) onUndone(toast)
                    if (it) Format.undoneText(toast.text) else Learn.Launch.UNDO_THERE
                },
                ::reasonOf,
            )
            id = null
            busy = false
        }
    }
    // A key pressed before this launch is not an answer to it.
    val asked = remember(toast) { ask }
    LaunchedEffect(ask) { if (ask > asked) undoNow() }
    val shown = text ?: return
    Row(
        modifier
            .fillMaxWidth()
            .background(l.text, RoundedCornerShape(Radii.inner))
            .padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp)
            .semantics { liveRegion = LiveRegionMode.Polite },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(Format.maskMoney(shown), Modifier.weight(1f), color = l.bg, style = MaterialTheme.typography.bodyMedium)
        if (id != null && launcher != null) TextAction(if (busy) "Desfazendo…" else "Desfazer", ::undoNow, l.bg)
    }
}
