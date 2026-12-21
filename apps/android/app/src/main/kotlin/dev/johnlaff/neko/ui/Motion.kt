package dev.johnlaff.neko.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer

/**
 * The site's motion (styles.css "Motion"): a screen opens with its values in place (nothing counts,
 * grows or cascades in); only what a tap changed moves, in [CHANGE_MS] or less. Android's "Remove
 * animations" setting scales every duration here to zero, as the site's prefers-reduced-motion does.
 */
object Motion {
    /** A value you changed (a launch, an undo, fresh data) moving to its new place: --t-change. */
    const val CHANGE_MS = 250
    /** What you open or bring comes in (a tab, the next item to launch): --t-enter. */
    const val ENTER_MS = 280
    /** What you dismiss leaves, quicker than it came: --t-exit. */
    const val EXIT_MS = 200
    /** Material's standard curve, the site's --ease-change, cubic-bezier(0.2, 0, 0, 1). */
    val Standard = CubicBezierEasing(0.2f, 0f, 0f, 1f)
    /** Settling curve for bars and arcs drawing in. */
    val Settle = CubicBezierEasing(0.2f, 0.7f, 0.2f, 1f)
    /** Coming in, slowing down: the site's --ease-enter. */
    val Enter = CubicBezierEasing(0.2f, 0.8f, 0.2f, 1f)
    /** Leaving, speeding up: the site's --ease-exit. */
    val Exit = CubicBezierEasing(0.3f, 0f, 1f, 1f)
}

/**
 * How long a new answer takes to move into place (the site's MORPH_MS): long enough to follow a
 * line, short enough that a tap still feels instant (Material's medium durations run 250-400 ms).
 */
const val MORPH_MS = 360

/**
 * Words that change with an answer fade through, as Material's fade through: the old ones leave
 * quickly, the new ones come in, and the space they take follows the new size instead of jumping.
 * Only a new [key] fades; the same key takes the new words in place (a number while typing).
 */
@Composable
fun <T> Swap(state: T, modifier: Modifier = Modifier, key: (T) -> Any? = { it }, content: @Composable (T) -> Unit) {
    AnimatedContent(
        state,
        modifier,
        contentKey = key,
        transitionSpec = {
            (fadeIn(tween(210, delayMillis = 90, easing = Motion.Settle)) togetherWith fadeOut(tween(90)))
                .using(SizeTransform(clip = false) { _, _ -> tween(MORPH_MS, easing = Motion.Settle) })
        },
        label = "swap",
    ) { content(it) }
}

/**
 * 0 → 1 once, after [delay] ms: the progress a bar or arc draws with. Once per place: back on a
 * tab, or scrolled back into view, the figure is already there instead of drawing again.
 */
@Composable
fun arrival(duration: Int, delay: Int = 0): Float {
    var done by rememberSaveable { mutableStateOf(false) }
    val a = remember { Animatable(if (done) 1f else 0f) }
    LaunchedEffect(Unit) {
        if (!done) {
            a.animateTo(1f, tween(duration, delay, Motion.Settle))
            done = true
        }
    }
    return a.value
}

/**
 * Fades in and rises [distance] into place once, like the site's `mia-rise` and `mia-q-in`; simply
 * there when not [on] (an answer already read).
 */
@Composable
fun Modifier.rise(distance: Dp = 4.dp, duration: Int = 200, on: Boolean = true): Modifier {
    if (!on) return this
    val t = arrival(duration)
    val d = with(LocalDensity.current) { distance.toPx() }
    return graphicsLayer {
        alpha = t
        translationY = (1f - t) * d
    }
}

/** Fades and grows a little into place once, like the site's `appear`. */
@Composable
fun Modifier.appear(duration: Int = 320, delay: Int = 0): Modifier {
    val t = arrival(duration, delay)
    return graphicsLayer {
        alpha = t
        val s = 0.96f + 0.04f * t
        scaleX = s
        scaleY = s
    }
}

/**
 * A tab change: the new screen comes in from the side of the dock it sits on, the old one leaves
 * the other way, shorter than the entry (the site's view transition).
 */
fun tabChange(from: Tab, to: Tab, shift: Int): ContentTransform = slide(if (to.ordinal >= from.ordinal) 1 else -1, shift)

/** The same move for a page over a screen: it comes from the right and the way back returns there. */
fun pageChange(opens: Boolean, shift: Int): ContentTransform = slide(if (opens) 1 else -1, shift)

private fun slide(dir: Int, shift: Int): ContentTransform {
    val enter = fadeIn(tween(Motion.ENTER_MS, easing = Motion.Enter)) + slideInHorizontally(tween(Motion.ENTER_MS, easing = Motion.Enter)) { shift * dir }
    val exit = fadeOut(tween(Motion.EXIT_MS, easing = Motion.Exit)) + slideOutHorizontally(tween(Motion.EXIT_MS, easing = Motion.Exit)) { -shift * 2 / 3 * dir }
    return enter togetherWith exit
}

/** A disclosure's content opening and closing by height, like the site's `details`. */
@Composable
fun ColumnScope.Reveal(visible: Boolean, content: @Composable () -> Unit) {
    AnimatedVisibility(
        visible,
        enter = expandVertically(tween(240, easing = Motion.Settle)) + fadeIn(tween(200)),
        exit = shrinkVertically(tween(200, easing = Motion.Settle)) + fadeOut(tween(150)),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { content() }
    }
}

