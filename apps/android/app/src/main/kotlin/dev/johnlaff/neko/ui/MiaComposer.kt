package dev.johnlaff.neko.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

/** The longest question the Worker takes (mia2-routes.ts). */
private const val LONGEST = 1000

/**
 * Where a question is written, spoken or shown: the clip, the field with its microphone, and Enviar
 * (web/mia/Composer.tsx).
 */
@Composable
internal fun Composer(
    chat: Mia2Chat,
    input: FocusRequester,
    /** What to write in a question being finished, over the field. */
    hint: String?,
    canSend: Boolean,
    /** What can be asked next; none while something else is the next step. */
    next: List<String>,
    /** New suggestions rise when an answer brings them, not when Mia opens. */
    fresh: Boolean,
    onPick: (String) -> Unit,
    onSend: () -> Unit,
    onStop: () -> Unit,
    /** Reads a bill's PDF; null where Faturas cannot be reached. */
    onPdf: (() -> Unit)?,
    /** Over the field: Desfazer after a launch or Ignorar. */
    toast: @Composable () -> Unit,
) {
    val view = LocalView.current
    val busy = chat.pending != null
    var failed by remember { mutableStateOf(false) }
    val attach = rememberAttach(onFailed = { failed = it }) {
        chat.photo = it
        runCatching { input.requestFocus() }
    }
    val speak = rememberDictation(chat) { runCatching { input.requestFocus() } }
    Column(
        Modifier.padding(start = 12.dp, end = 12.dp, top = 10.dp, bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (chat.held && busy) Quiet(MiaWords.HELD)
        if (hint != null) Quiet(hint)
        if (failed) Quiet(MiaWords.Attach.FAILED)
        toast()
        if (next.isNotEmpty() && !chat.typing) key(chat.turns.size) { Suggestions(next, fresh, onPick) }
        chat.photo?.let { PhotoReady(it) { chat.photo = null } }
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            IconMenu(ClipIcon, MiaWords.Attach.OPEN, enabled = !attach.opening, size = 52.dp, onPage = true) { close ->
                AttachItem(MiaWords.Attach.PHOTO, ImageIcon) { close(); attach.pick() }
                if (attach.camera != null) AttachItem(MiaWords.Attach.CAMERA, CameraIcon) { close(); attach.camera.invoke() }
                if (onPdf != null) AttachItem(MiaWords.Attach.PDF, FileIcon) { close(); onPdf() }
            }
            Field(chat, input, speak, Modifier.weight(1f)) {
                when {
                    // Only a question's start: said again, what is missing (Enviar is off).
                    !canSend -> hint?.let { @Suppress("DEPRECATION") view.announceForAccessibility(it) }
                    // While she answers, Enviar on the keyboard keeps the question for when she is done.
                    busy -> chat.held = true
                    else -> onSend()
                }
            }
            if (busy) SendButton(StopIcon, "Parar", enabled = true, onStop) else SendButton(ArrowIcon, "Enviar", canSend, onSend)
        }
    }
}

@Composable
private fun AttachItem(text: String, icon: ImageVector, onClick: () -> Unit) {
    val l = LocalLedger.current
    DropdownMenuItem(
        text = { Text(text, color = l.text, style = LaunchType.answer.copy(fontWeight = FontWeight.Medium)) },
        trailingIcon = { Icon(icon, contentDescription = null, tint = l.muted, modifier = Modifier.size(18.dp)) },
        onClick = onClick,
    )
}

/** 52, in ink: the arrow sends, the square stops her. Off, it goes quiet instead of fading. */
@Composable
private fun SendButton(icon: ImageVector, name: String, enabled: Boolean, onClick: () -> Unit) {
    val l = LocalLedger.current
    Box(
        Modifier.size(52.dp).clip(CircleShape)
            .then(if (enabled) Modifier.background(l.text) else Modifier.quietTile(CircleShape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = name },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = null, tint = if (enabled) l.bg else l.faint, modifier = Modifier.size(20.dp)) }
}

@Composable
private fun Field(chat: Mia2Chat, input: FocusRequester, speak: (() -> Unit)?, modifier: Modifier, onDone: () -> Unit) {
    val l = LocalLedger.current
    var field by remember { mutableStateOf(TextFieldValue(chat.typed, TextRange(chat.typed.length))) }
    val style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp, color = l.text)
    val shape = RoundedCornerShape(26.dp)
    val hint = if (chat.photo != null) "Pergunte sobre a foto" else if (chat.pending != null) "Outra pergunta?" else "Pergunte à Mia"
    BasicTextField(
        // Text put in from outside (a chip, a question sent) leaves the cursor at its end.
        value = if (field.text == chat.typed) field else TextFieldValue(chat.typed, TextRange(chat.typed.length)),
        onValueChange = {
            field = if (it.text.length <= LONGEST) it else TextFieldValue(it.text.take(LONGEST), TextRange(LONGEST))
            chat.typed = field.text
            if (field.text.isBlank()) chat.held = false
        },
        // It grows with the question, up to four lines, so it is read whole before it goes.
        maxLines = 4,
        textStyle = style,
        cursorBrush = SolidColor(l.text),
        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
        keyboardActions = KeyboardActions(onSend = { onDone() }),
        modifier = modifier
            .focusRequester(input)
            .onFocusChanged { chat.typing = it.isFocused }
            // Enter on a keyboard sends, as in every chat; with Shift it starts a line.
            .onPreviewKeyEvent {
                val enter = it.key == Key.Enter && !it.isShiftPressed
                if (enter && it.type == KeyEventType.KeyDown) onDone()
                enter
            }
            .semantics { contentDescription = "Pergunta para a Mia" },
    ) { inner ->
        Row(
            Modifier.heightIn(min = 52.dp).quietTile(shape)
                .then(if (chat.typing) Modifier.border(1.5.dp, l.text, shape) else Modifier)
                .padding(start = 18.dp, end = if (speak == null) 18.dp else 2.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            Box(Modifier.weight(1f).heightIn(min = 52.dp).padding(vertical = 10.dp), contentAlignment = Alignment.CenterStart) {
                if (chat.typed.isEmpty()) Text(hint, color = l.muted, style = style, maxLines = 1)
                inner()
            }
            if (speak != null) Box(
                Modifier.padding(bottom = 2.dp).size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = speak)
                    .semantics { contentDescription = "Falar a pergunta" },
                contentAlignment = Alignment.Center,
            ) { Icon(MicIcon, contentDescription = null, tint = l.text, modifier = Modifier.size(20.dp)) }
        }
    }
}

/** The picture to send, over the field, with the way to take it out. */
@Composable
private fun PhotoReady(data: String, onRemove: () -> Unit) {
    val l = LocalLedger.current
    val picture = if (Format.hidden) null else rememberPhoto(data)
    Row(Modifier.padding(start = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        // Hidden values hide the picture too: it may show a balance.
        if (picture == null) SentNote(MiaWords.Attach.PHOTO)
        else Image(picture, "Foto para enviar", Modifier.size(72.dp).clip(RoundedCornerShape(Radii.icon)), contentScale = ContentScale.Crop)
        Box(
            Modifier.size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onRemove)
                .semantics { contentDescription = MiaWords.Attach.REMOVE },
            contentAlignment = Alignment.Center,
        ) { Icon(CloseIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(20.dp)) }
    }
}

/** "Foto enviada": that there was a picture, when it is not here to show. */
@Composable
internal fun SentNote(text: String, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Icon(ImageIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(16.dp))
        Text(text, color = l.muted, style = LaunchType.sub)
    }
}

@Composable
private fun Suggestions(next: List<String>, fresh: Boolean, onPick: (String) -> Unit) = Row(
    Modifier
        .rise(on = fresh)
        // As wide as the field, as on the site: only a row that goes on fades at the edge.
        .fillMaxWidth()
        .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
        .drawWithContent {
            drawContent()
            drawRect(Brush.horizontalGradient(0.88f to Color.Black, 1f to Color.Transparent), blendMode = BlendMode.DstIn)
        }
        .horizontalScroll(rememberScrollState()),
    horizontalArrangement = Arrangement.spacedBy(8.dp),
) {
    val l = LocalLedger.current
    // A suggested question: sent on a tap, or, for "Posso comprar…?", started in the field.
    next.forEach { q ->
        Box(
            Modifier.clip(CircleShape).quietTile(CircleShape)
                .clickable(role = Role.Button, onClickLabel = if (q in MiaWords.FILLS) "começar a pergunta no campo" else null) { onPick(q) }
                .heightIn(min = 48.dp).padding(horizontal = 14.dp),
            contentAlignment = Alignment.Center,
        ) { Text(q, color = l.text, style = LaunchType.action, maxLines = 1, softWrap = false) }
    }
}

/** The ways to a picture: the phone's own picker, which asks for no permission, and its camera. */
private class Attach(val opening: Boolean, val pick: () -> Unit, val camera: (() -> Unit)?)

@Composable
private fun rememberAttach(onFailed: (Boolean) -> Unit, onPhoto: (String) -> Unit): Attach {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var opening by remember { mutableStateOf(false) }
    val done by rememberUpdatedState(onPhoto)
    val fail by rememberUpdatedState(onFailed)
    fun take(uri: Uri, after: () -> Unit = {}) {
        fail(false)
        opening = true
        scope.launch {
            try {
                done(shrink(context, uri))
            } catch (c: CancellationException) {
                throw c
            } catch (_: Exception) {
                fail(true)
            } finally {
                opening = false
                after()
            }
        }
    }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> if (uri != null) take(uri) }
    // Kept over the camera's own screen, which may take this one's memory: the file's name is enough.
    var shot by rememberSaveable { mutableStateOf<String?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { taken ->
        val file = shot?.let { File(shots(context), it) } ?: return@rememberLauncherForActivityResult
        shot = null
        // What the camera wrote is not kept: only the small one goes, with the question.
        if (taken) take(uriOf(context, file)) { file.delete() } else file.delete()
    }
    fun opens(go: () -> Unit) = try {
        go()
    } catch (_: android.content.ActivityNotFoundException) {
        fail(true)
    }
    return Attach(
        opening,
        pick = { opens { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) } },
        camera = remember { context.packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_CAMERA_ANY) }.let { has ->
            if (!has) null else ({
                opens {
                    val file = File(shots(context).apply { mkdirs() }, "mia-${System.currentTimeMillis()}.jpg")
                    shot = file.name
                    camera.launch(uriOf(context, file))
                }
            })
        },
    )
}

private fun shots(context: Context) = File(context.cacheDir, "share")
private fun uriOf(context: Context, file: File) = FileProvider.getUriForFile(context, "${context.packageName}.share", file)

/**
 * Speaking instead of typing, with the phone's own recognition: the words go to the field, after
 * what was already typed, to be read before they are sent. Null where the phone has none.
 */
@Composable
private fun rememberDictation(chat: Mia2Chat, onWords: () -> Unit): (() -> Unit)? {
    val context = LocalContext.current
    val intent = remember {
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
            .putExtra(RecognizerIntent.EXTRA_PROMPT, "Pode falar")
    }
    val done by rememberUpdatedState(onWords)
    val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val words = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim()
        if (r.resultCode != Activity.RESULT_OK || words.isNullOrEmpty()) return@rememberLauncherForActivityResult
        chat.typed = listOf(chat.typed.trim(), words).filter { it.isNotEmpty() }.joinToString(" ").take(LONGEST)
        done()
    }
    if (remember { intent.resolveActivity(context.packageManager) } == null) return null
    return { runCatching { speech.launch(intent) } }
}
