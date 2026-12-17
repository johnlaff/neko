package dev.johnlaff.neko

import android.content.Context
import android.graphics.drawable.Animatable
import android.util.TypedValue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * The splash's mark draws itself on Android 12+ (Theme.Neko.Starting in values-v31/themes.xml): it
 * must inflate as an animated drawable, be the one the starting theme names, and last under the
 * platform's 1000 ms. Android 9-11 get the same mark still.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = android.app.Application::class)
class SplashTest {
    private val context: Context = RuntimeEnvironment.getApplication()

    @Test fun theMarkIsAnAnimatedDrawable() {
        val mark = context.getDrawable(R.drawable.splash_mark)
        assertTrue("splash_mark is ${mark?.javaClass}", mark is Animatable)
        val still = context.getDrawable(R.drawable.splash_mark_still)
        assertTrue("splash_mark_still is ${still?.javaClass}", still != null && still !is Animatable)
    }

    @Test fun theStartingThemeDrawsItForUnderASecond() {
        val theme = context.resources.newTheme().apply { applyStyle(R.style.Theme_Neko_Starting, true) }
        val icon = TypedValue()
        theme.resolveAttribute(androidx.core.splashscreen.R.attr.windowSplashScreenAnimatedIcon, icon, true)
        assertEquals(R.drawable.splash_mark, icon.resourceId)
        val duration = TypedValue()
        theme.resolveAttribute(androidx.core.splashscreen.R.attr.windowSplashScreenAnimationDuration, duration, true)
        assertTrue("duration ${duration.data} ms", duration.data in 1..999)
    }
}
