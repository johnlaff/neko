package dev.johnlaff.neko.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer

/**
 * A screen's last reading, sealed on disk: the screen opens with it at once (or offline) while a
 * fresh read is on the way. Every read and write runs off the main thread.
 *
 * A view that gains a field the screen cannot do without takes a new file name, and `old` is the one
 * an update leaves behind: never shown again, and deleted.
 */
class ViewCache<T>(
    private val file: SealedFile,
    private val serializer: KSerializer<T>,
    private val old: SealedFile? = null,
) {
    /** How many times it was cleared: a read from before a sign-out is not kept after it. */
    private var cleared = 0

    suspend fun read(): T? = withContext(Dispatchers.IO) {
        old?.delete()
        file.read()?.let { runCatching { json.decodeFromString(serializer, it) }.getOrNull() }
    }

    /** For the widget, which already runs off the main thread. */
    fun readNow(): T? = file.read()?.let { runCatching { json.decodeFromString(serializer, it) }.getOrNull() }

    suspend fun write(view: T) = withContext(Dispatchers.IO) { file.write(json.encodeToString(serializer, view)) }

    /**
     * Reads with [fetch] and keeps the answer. When the owner signed out while it was read, it fails
     * as the Worker would answer now, so no caller (a screen, the widget, a shortcut) shows it.
     * [then] runs before a sign-out can clear the copy: what it puts outside the app is there for the
     * sign-out to take away, never after it.
     */
    suspend fun keep(then: (T) -> Unit = {}, fetch: suspend () -> T): T {
        val before = synchronized(this) { cleared }
        val view = fetch()
        return withContext(Dispatchers.IO) {
            val text = json.encodeToString(serializer, view)
            synchronized(this@ViewCache) {
                if (cleared != before) throw ApiException(401, "unauthorized", "Você saiu da conta.")
                file.write(text)
                then(view)
            }
            view
        }
    }

    fun clear() = synchronized(this) {
        cleared++
        file.delete()
        old?.delete()
    }
}

/** The other screens' last readings, cleared together on sign-out. */
class Caches(
    val invoices: ViewCache<InvoicesView>,
    val months: ViewCache<MonthsView>,
    val ajustes: ViewCache<AjustesView>,
    val history: ViewCache<HistoryView>,
) {
    fun clear() {
        invoices.clear()
        months.clear()
        ajustes.clear()
        history.clear()
    }
}
