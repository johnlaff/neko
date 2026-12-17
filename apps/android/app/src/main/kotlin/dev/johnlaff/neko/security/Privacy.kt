package dev.johnlaff.neko.security

import android.content.Context
import androidx.core.content.edit
import androidx.glance.appwidget.updateAll
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.widget.TodayWidget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * "Esconder valores", for showing the screen to someone else, as on the site: a setting of this
 * phone, not of the account. The app and the widget read it; the recent-apps picture shows the
 * screen as it is, so it is hidden there too.
 */
object Privacy {
    private const val PREFS = "privacy"
    private const val HIDE = "hideValues"

    /** Reads the switch once, before anything is drawn: the app's start and the widget's. */
    fun load(context: Context) {
        Format.hidden = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(HIDE, false)
    }

    fun toggle(context: Context) {
        val hide = !Format.hidden
        Format.hidden = hide
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit { putBoolean(HIDE, hide) }
        // The widget on the home screen follows at once, not at its next read.
        val app = context.applicationContext
        CoroutineScope(Dispatchers.Default).launch { runCatching { TodayWidget().updateAll(app) } }
    }
}
