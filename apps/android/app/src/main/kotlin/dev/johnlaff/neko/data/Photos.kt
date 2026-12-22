package dev.johnlaff.neko.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer

/**
 * The photos of the owner and of the people they split with, sealed on this phone and nowhere
 * else: the Worker never sees one. Signing out deletes them. Each is a small square JPEG in base64.
 */
class Photos(private val file: SealedFile) {
    private val serializer = MapSerializer(String.serializer(), String.serializer())
    private val _all = MutableStateFlow<Map<String, String>>(emptyMap())

    /** By the person's name as [normalizeName] writes it; the owner's under [OWN]. */
    val all: StateFlow<Map<String, String>> = _all

    /** How many times it was cleared: a photo from before a sign-out is not kept after it. */
    private var cleared = 0

    suspend fun read() = withContext(Dispatchers.IO) {
        synchronized(this@Photos) {
            _all.value = file.read()?.let { runCatching { json.decodeFromString(serializer, it) }.getOrNull() }.orEmpty()
        }
    }

    /** Keeps [photo] under [key], or takes it away (null); [was] is the key before a new name. */
    suspend fun set(key: String, photo: String?, was: String? = null) {
        val before = synchronized(this) { cleared }
        withContext(Dispatchers.IO) {
            synchronized(this@Photos) {
                if (cleared != before) return@synchronized
                val next = _all.value - setOfNotNull(was, key) + listOfNotNull(photo?.let { key to it })
                if (next.isEmpty()) file.delete() else file.write(json.encodeToString(serializer, next))
                _all.value = next
            }
        }
    }

    fun clear() = synchronized(this) {
        cleared++
        _all.value = emptyMap()
        file.delete()
    }

    companion object {
        /** Names have no space around them, so no person's is this one. */
        const val OWN = " own"
    }
}

private val MARKS = Regex("\\p{Mn}+")
private val SPACES = Regex("\\s+")
private val TAIL = Regex("\\s*\\([^)]*\\)\\s*$")

/** A name as the engine compares it (packages/engine normalizeName): "José" and "jose" are one. */
fun normalizeName(name: String): String =
    java.text.Normalizer.normalize(name.substringBefore('#').replace(TAIL, ""), java.text.Normalizer.Form.NFD)
        .replace(MARKS, "").lowercase().replace(SPACES, " ").trim()
