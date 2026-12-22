package dev.johnlaff.neko.widget

import android.content.Context
import android.os.Build
import androidx.core.content.edit
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.updateAll
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.johnlaff.neko.BuildConfig
import dev.johnlaff.neko.NekoApp
import dev.johnlaff.neko.reminders.Reminders
import dev.johnlaff.neko.shortcuts.Shortcuts
import dev.johnlaff.neko.data.ApiException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Reads Hoje every few hours with the network on, so the widget follows the day (and a new
 * purchase on the sheet) without opening the app, and picks up the server's alerts. The Worker
 * caches per sheet version, so an unchanged sheet costs one Drive call.
 */
class RefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as NekoApp
        return try {
            // Refused after signing out, so the shortcut to the sheet does not come back.
            app.today.refresh { Shortcuts.lancar(applicationContext, it.todayUrl) }
            WidgetRefresh.now(applicationContext)
            // The phone has no push service: the server's alerts come along with this read.
            if (Reminders.enabled(applicationContext)) {
                runCatching { Reminders.showNotices(applicationContext, app.api.notices().notices) }
            }
            Result.success()
        } catch (e: ApiException) {
            // Signed out or the sheet changed shape: retrying will not help until something changes.
            Result.success()
        } catch (e: Exception) {
            Result.retry()
        }
    }
}

object WidgetRefresh {
    private const val NAME = "today-refresh"

    fun schedule(context: Context) {
        val request = PeriodicWorkRequestBuilder<RefreshWorker>(3, TimeUnit.HOURS)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(NAME, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /**
     * Hands Android 15+ the picker's previews, once per app version: the previews only change when the
     * app does, and Android takes about two calls an hour, one for each widget.
     */
    fun publishPreview(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return
        val prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE)
        val due = mapOf("preview" to TodayWidgetReceiver::class, "preview-small" to TodaySmallWidgetReceiver::class)
            .filterKeys { prefs.getLong(it, 0) != BuildConfig.VERSION_CODE.toLong() }
        if (due.isEmpty()) return
        CoroutineScope(Dispatchers.Default).launch {
            due.forEach { (key, receiver) ->
                val result = runCatching { GlanceAppWidgetManager(context).setWidgetPreviews(receiver) }.getOrNull()
                if (result == GlanceAppWidgetManager.SET_WIDGET_PREVIEWS_RESULT_SUCCESS) {
                    prefs.edit { putLong(key, BuildConfig.VERSION_CODE.toLong()) }
                }
            }
        }
    }

    /** Goes up when the phone's copy of Hoje changes, for a widget Glance still has composed. */
    internal val readings = MutableStateFlow(0)

    /** Draws the widgets again from the phone's copy. */
    suspend fun now(context: Context) {
        readings.update { it + 1 }
        TodayWidget().updateAll(context)
    }

    /** The same, after the app read the sheet or signed out. */
    fun redraw(context: Context) {
        CoroutineScope(Dispatchers.Default).launch { runCatching { now(context) } }
    }
}
