package dev.johnlaff.neko.ui

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaDataSource
import android.media.MediaPlayer
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.ApiException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** "Ouvir": her voice, one at a time (web/mia/voice.ts). */

/** What is said: who she is, kept in the app, or an answer kept by the Worker. */
data class HerVoice(val sessao: String, val turno: Int) {
    val key get() = "$sessao:$turno"

    companion object {
        /** "Oi, eu sou a Mia." */
        val HELLO = HerVoice("oi", 0)
    }
}

/** A sound ready to play; the phone's own, or a silent one in the tests. */
interface Sound {
    /** False when another app does not give the sound up (a call). */
    fun play(): Boolean
    fun pause()
    fun close()
}

/** How many answers' voices are kept: a second tap on one, or coming back to her, spends nothing. */
private const val KEPT = 6

class MiaPlayer(
    private val chat: Mia2Chat,
    private val talk: Mia2Talk,
    private val scope: CoroutineScope,
    /** Opens the sound: her hello (null) or an answer's MP3, with what to do when it ends or is held. */
    private val open: suspend (mp3: ByteArray?, onEnd: () -> Unit, onHeld: () -> Unit) -> Sound,
) {
    enum class State { Loading, Playing, Paused }

    var key by mutableStateOf<String?>(null)
        private set
    var state by mutableStateOf(State.Paused)
        private set

    /** Why the last press gave no sound, and on which button. */
    var error by mutableStateOf<Pair<String, String>?>(null)
        private set
    private var sound: Sound? = null
    private var job: Job? = null

    fun hush() {
        job?.cancel()
        sound?.close()
        sound = null
        key = null
        state = State.Paused
    }

    /** The app left the screen: the voice waits where it was. */
    fun pause() {
        if (state != State.Playing) return
        sound?.pause()
        state = State.Paused
    }

    fun listen(v: HerVoice) {
        val same = key == v.key
        if (same && state == State.Loading) return
        val now = sound
        if (same && now != null) {
            if (state == State.Playing) pause() else if (now.play()) state = State.Playing
            return
        }
        hush()
        key = v.key
        state = State.Loading
        error = null
        job = scope.launch {
            try {
                val mp3 = if (v == HerVoice.HELLO) null else chat.voices[v.key] ?: talk.hear(v.sessao, v.turno).also {
                    chat.voices[v.key] = it
                    if (chat.voices.size > KEPT) chat.voices.remove(chat.voices.keys.first())
                }
                val s = open(mp3, { hush() }, { pause() })
                sound = s
                state = if (s.play()) State.Playing else State.Paused
            } catch (c: CancellationException) {
                throw c
            } catch (e: Exception) {
                hush()
                error = v.key to if (e is ApiException && e.status == 429) MiaWords.VOICE_REST else MiaWords.VOICE_FAILED
            }
        }
    }
}

/** The phone's own sound: as an assistant speaking, and other apps lower theirs while it does. */
private class PhoneSound(context: Context, private val player: MediaPlayer, onHeld: () -> Unit) : Sound {
    private val manager = context.getSystemService(AudioManager::class.java)
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(SPEECH)
        .setOnAudioFocusChangeListener { if (it < 0) onHeld() }
        .build()

    override fun play(): Boolean {
        if (manager.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false
        player.start()
        return true
    }

    override fun pause() {
        player.pause()
        manager.abandonAudioFocusRequest(focus)
    }

    override fun close() {
        player.release()
        manager.abandonAudioFocusRequest(focus)
    }
}

private val SPEECH = AudioAttributes.Builder()
    .setUsage(AudioAttributes.USAGE_ASSISTANT)
    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
    .build()

/** An MP3 in memory: what she says is never written to the phone. */
private class InMemory(private val bytes: ByteArray) : MediaDataSource() {
    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
        if (position >= bytes.size) return -1
        val n = minOf(size, bytes.size - position.toInt())
        bytes.copyInto(buffer, offset, position.toInt(), position.toInt() + n)
        return n
    }

    override fun getSize() = bytes.size.toLong()
    override fun close() = Unit
}

private suspend fun phoneSound(context: Context, mp3: ByteArray?, onEnd: () -> Unit, onHeld: () -> Unit): Sound {
    val player = MediaPlayer()
    try {
        player.setAudioAttributes(SPEECH)
        withContext(Dispatchers.IO) {
            if (mp3 == null) context.resources.openRawResourceFd(R.raw.mia_oi).use { player.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
            else player.setDataSource(InMemory(mp3))
            player.prepare()
        }
    } catch (e: Exception) {
        player.release()
        throw e
    }
    player.setOnCompletionListener { onEnd() }
    return PhoneSound(context, player, onHeld)
}

/** Her voice on this screen: it stops when the screen goes, and waits while the app is away. */
@Composable
fun rememberMiaPlayer(chat: Mia2Chat, talk: Mia2Talk): MiaPlayer {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val player = remember(chat, talk) { MiaPlayer(chat, talk, scope) { mp3, onEnd, onHeld -> phoneSound(context, mp3, onEnd, onHeld) } }
    DisposableEffect(player) { onDispose { player.hush() } }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { player.pause() }
    return player
}

/** "Ouvir · 0:11", one press to hear, another to pause. 36 drawn, 48 to tap. */
@Composable
internal fun Listen(player: MiaPlayer, voice: HerVoice, seconds: Double) {
    val l = LocalLedger.current
    val mine = player.key == voice.key
    val loading = mine && player.state == MiaPlayer.State.Loading
    val playing = mine && player.state == MiaPlayer.State.Playing
    val word = if (playing) "Pausar" else "Ouvir"
    Row(
        Modifier
            .minimumInteractiveComponentSize()
            .clip(CircleShape)
            .quietTile(CircleShape)
            .clickable(role = Role.Button) { player.listen(voice) }
            .semantics {
                contentDescription = word
                if (loading) stateDescription = "Carregando"
            }
            .heightIn(min = 36.dp)
            .padding(start = 5.dp, end = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.size(26.dp).background(l.text, CircleShape), contentAlignment = Alignment.Center) {
            if (loading) Spinner(l.bg)
            else Icon(if (playing) PauseIcon else PlayIcon, contentDescription = null, tint = l.bg, modifier = Modifier.size(12.dp))
        }
        // Said by the description above: how long it takes is for the eyes, as on the site.
        Text("$word · ${MiaWords.clock(seconds)}", Modifier.clearAndSetSemantics {}, color = l.text, style = LaunchType.action)
    }
}
