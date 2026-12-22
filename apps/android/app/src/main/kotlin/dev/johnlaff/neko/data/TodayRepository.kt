package dev.johnlaff.neko.data

/**
 * The last Hoje read from the Worker, kept on disk: the widget draws from it, and the app shows it
 * at once while a fresh read is on the way (or when the phone is offline).
 */
class TodayRepository(private val api: Api, private val cache: ViewCache<TodayView>) {
    suspend fun cached(): TodayView? = cache.read()

    /** The widget's read: Glance calls it on a background thread. */
    fun cachedNow(): TodayView? = cache.readNow()

    /** [then] gets the reading before a sign-out can clear it (ViewCache.keep). */
    suspend fun refresh(then: (TodayView) -> Unit = {}): TodayView = cache.keep(then) { api.today() }

    fun clear() = cache.clear()
}
