package dev.johnlaff.neko.ui

import android.graphics.Bitmap
import android.util.Log
import android.view.WindowManager
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.Story
import dev.johnlaff.neko.data.StoryPage
import dev.johnlaff.neko.data.StoryRow
import dev.johnlaff.neko.data.json
import dev.johnlaff.neko.share.WinCard
import kotlin.coroutines.cancellation.CancellationException
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Past this width a story is a card in the middle, the page dimmed behind it (the site's 34rem). */
private val STORY_CARD_FROM = 544.dp

/** A finger dragged sideways this far turns the page. */
private val SWIPE = 48.dp

/**
 * A moment over the whole screen (the site's Story, specs/009-momentos): a window of its own, so
 * TalkBack and the keyboard stay in it and back closes it. Comes in and leaves with the app's motion.
 */
@Composable
fun StoryDialog(story: Story, onClose: () -> Unit) {
    val shown = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { shown.animateTo(1f, tween(Motion.ENTER_MS, easing = Motion.Enter)) }
    var leaving by remember { mutableStateOf(false) }
    val leave = {
        if (!leaving) {
            leaving = true
            scope.launch {
                shown.animateTo(0f, tween(Motion.EXIT_MS, easing = Motion.Exit))
                onClose()
            }
        }
    }
    Dialog(leave, DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false, dismissOnClickOutside = false)) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect {
            window ?: return@SideEffect
            window.setWindowAnimations(0)
            window.setDimAmount(0f)
            window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT)
            // White icons on the story's colour, as on Hoje's top.
            WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = false
            WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = false
        }
        StoryScreen(story, leave, progress = { shown.value }, leaving = leaving)
    }
}

/** The story itself, on its state's ground; a phone's whole screen, a card on a wide window. */
@Composable
internal fun StoryScreen(
    story: Story,
    onClose: () -> Unit,
    /** 0 while it comes in or once it left, 1 on screen. */
    progress: () -> Float = { 1f },
    leaving: Boolean = false,
    /** The page it opens on, for the prints. */
    page: Int = 0,
) = BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    val card = maxWidth >= STORY_CARD_FROM
    var at by rememberSaveable(story.id) { mutableIntStateOf(page) }
    val turn = { by: Int -> if (at + by in 0..story.pages.lastIndex) at += by }
    // On a wide window the card's sides go on over the dimmed page, to the screen's edges.
    if (card) Box(
        Modifier.fillMaxSize().graphicsLayer { alpha = progress() }.background(Color.Black.copy(alpha = 0.55f))
            .pointerInput(story.id) { detectTapGestures { turn(if (it.x < size.width / 2f) -1 else 1) } },
    )
    val l = LocalLedger.current
    val t = l.tone(if (story.tone == "good") HeroState.Good else HeroState.Neutral)
    val shape = RoundedCornerShape(if (card) Radii.hero else 0.dp)
    MaterialTheme(colorScheme = MaterialTheme.colorScheme, typography = MaterialTheme.typography.inColor(Color.White)) {
        CompositionLocalProvider(LocalLedger provides l.onHero(t), LocalContentColor provides Color.White) {
            Box(
                Modifier.graphicsLayer {
                    alpha = progress()
                    translationY = if (leaving) 0f else (1f - progress()) * 24.dp.toPx()
                }
                    .then(if (card) Modifier.widthIn(max = 480.dp).height(minOf(832.dp, maxHeight - 48.dp)) else Modifier.fillMaxSize())
                    .clip(shape).heroGround(t),
            ) { Pages(story, if (Format.hidden) remember(story) { hiddenStory(story) } else story, onClose, at, turn, card) }
        }
    }
}

/** The story with every amount in it hidden: titles, figures, labels and what is only heard. */
internal fun hiddenStory(story: Story): Story = json.decodeFromString(Format.hideMoneyIn(json.encodeToString(story)))

@Composable
private fun Pages(
    /** As it came: what is shared has its own switch for the amounts (ShareSheet). */
    asCame: Story,
    story: Story,
    onClose: () -> Unit,
    at: Int,
    turn: (Int) -> Unit,
    card: Boolean,
) {
    var sharing by remember { mutableStateOf(false) }
    val last = story.pages.lastIndex
    val shift = with(LocalDensity.current) { 24.dp.roundToPx() }
    val window = LocalWindowInfo.current.containerSize
    val high = with(LocalDensity.current) { window.height.toDp() }
    // Large text or a phone on its side: the page and its buttons scroll together, under the ×.
    val whole = high < 480.dp || largeText()
    val scroll = rememberScrollState()
    LaunchedEffect(at) { scroll.scrollTo(0) }
    // The gestures outlive a page: they read the way to turn as it is now.
    val go by rememberUpdatedState(turn)
    Column(
        Modifier.fillMaxSize()
            // The left third goes back and the right one on, as the hint says; the middle is for reading.
            .pointerInput(story.id) {
                detectTapGestures { if (it.x < size.width / 3f) go(-1) else if (it.x > size.width * 2 / 3f) go(1) }
            }
            .pointerInput(story.id) {
                var far = 0f
                detectHorizontalDragGestures(
                    onDragStart = { far = 0f },
                    onDragEnd = { if (abs(far) >= SWIPE.toPx()) go(if (far < 0) 1 else -1) },
                ) { _, by -> far += by }
            }
            .onKeyEvent { e ->
                if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
                when (e.key) {
                    Key.DirectionRight -> { turn(1); true }
                    Key.DirectionLeft -> { turn(-1); true }
                    else -> false
                }
            }
            .then(if (card) Modifier.padding(vertical = 8.dp) else Modifier.safeDrawingPadding())
            .padding(top = 12.dp),
    ) {
        Head(story, at, onClose)
        Column(Modifier.weight(1f).then(if (whole) Modifier.verticalScroll(scroll) else Modifier).padding(bottom = 16.dp)) {
            AnimatedContent(
                at,
                if (whole) Modifier else Modifier.weight(1f),
                transitionSpec = { pageChange(targetState > initialState, shift) },
                label = "page",
            ) { i ->
                val page = story.pages.getOrNull(i) ?: return@AnimatedContent
                Page(page, story.label, i, last, whole, high, turn)
            }
            Column(Modifier.padding(start = 22.dp, end = 22.dp, top = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Button(
                        onClick = { if (at < last) turn(1) else onClose() },
                        modifier = Modifier.weight(1f).heightIn(min = 54.dp),
                        shape = CircleShape,
                        colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = LocalLedger.current.bg),
                    ) { Text(if (at < last) "Seguir" else "Continuar", color = LocalLedger.current.bg, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold) }
                    if (story.pages.getOrNull(at)?.share != null) RoundGlass(R.drawable.ic_share, "Compartilhar", 54.dp) { sharing = true }
                }
                // For the eye and the finger: TalkBack turns the pages with the button and its own action.
                if (last > 0) Text(
                    "Os lados da tela também voltam e seguem",
                    Modifier.fillMaxWidth().clearAndSetSemantics {},
                    color = LocalLedger.current.muted, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center,
                )
            }
        }
    }
    asCame.pages.getOrNull(at)?.takeIf { sharing }?.let { p ->
        // On the page's own colours, not the story's.
        NekoTheme { ShareSheet(p, story.label) { sharing = false } }
    }
}

@Composable
private fun Head(story: Story, at: Int, onClose: () -> Unit) {
    Column(Modifier.padding(start = 22.dp, end = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (story.pages.size > 1) Row(Modifier.fillMaxWidth().padding(end = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            repeat(story.pages.size) {
                Box(Modifier.weight(1f).height(4.dp).background(Color.White.copy(alpha = if (it <= at) 1f else 0.3f), CircleShape))
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(story.label, Modifier.weight(1f), style = MaterialTheme.typography.labelLarge)
            RoundGlass(R.drawable.ic_close, "Fechar", 48.dp, onClick = onClose)
        }
    }
}

/** A round button on a darker glass. */
@Composable
private fun RoundGlass(icon: Int, label: String, size: Dp, onClick: () -> Unit) = Box(
    Modifier.size(size).clip(CircleShape).background(LocalLedger.current.surface2).clickable(role = Role.Button, onClick = onClick),
    contentAlignment = Alignment.Center,
) { Icon(painterResource(icon), label, tint = Color.White, modifier = Modifier.size(20.dp)) }

/** What goes on under the button fades instead of being cut (the site's mask). */
private fun Modifier.fadeEnd() = graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
    drawContent()
    val from = size.height - 24.dp.toPx()
    drawRect(
        Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = from, endY = size.height),
        topLeft = Offset(0f, from), blendMode = BlendMode.DstIn,
    )
}

@Composable
private fun Page(page: StoryPage, label: String, i: Int, last: Int, whole: Boolean, high: Dp, turn: (Int) -> Unit) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    val where = if (last > 0) "$label, página ${i + 1} de ${last + 1}" else label
    Column(
        Modifier.fillMaxWidth()
            .then(if (whole) Modifier else Modifier.fillMaxHeight().fadeEnd().verticalScroll(rememberScrollState()))
            .padding(start = 22.dp, end = 22.dp, top = (high * 0.05f).coerceIn(16.dp, 44.dp), bottom = 24.dp)
            .semantics { paneTitle = where },
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val body = MaterialTheme.typography.bodyLarge
            Text(page.kicker, color = LocalLedger.current.muted, style = body)
            // The site's min(2.25rem, 10vw): a large system text never cuts an amount in two.
            val window = LocalWindowInfo.current.containerSize.width
            val size = with(LocalDensity.current) { minOf(36.sp.toPx(), minOf(window.toFloat(), 480.dp.toPx()) * 0.1f).toSp() }
            Text(
                page.title,
                Modifier.focusRequester(focus).focusable().semantics {
                    heading()
                    customActions = listOfNotNull(
                        if (i > 0) CustomAccessibilityAction("Voltar uma página") { turn(-1); true } else null,
                        if (i < last) CustomAccessibilityAction("Seguir") { turn(1); true } else null,
                    )
                },
                style = MaterialTheme.typography.displayLarge.copy(
                    fontSize = size, lineHeight = size * 1.1f, letterSpacing = (-0.04).em, lineBreak = LineBreak.Heading,
                ),
            )
            if (page.text.isNotEmpty()) Text(strongMoney(page.text), style = body)
        }
        page.figure?.let { StoryFigureView(it, high) }
        if (page.rows.isNotEmpty()) Rows(page.rows)
    }
}

/** A sentence with its amounts in semibold. */
private fun strongMoney(text: String): AnnotatedString = buildAnnotatedString {
    append(text)
    Format.moneyIn(text).forEach { addStyle(SpanStyle(fontWeight = FontWeight.SemiBold), it.first, it.last + 1) }
}

@Composable
private fun Rows(rows: List<StoryRow>) = Column(
    Modifier.fillMaxWidth().background(LocalLedger.current.surface2, RoundedCornerShape(22.dp)).padding(horizontal = 18.dp, vertical = 4.dp),
) {
    val style = MaterialTheme.typography.bodyLarge.copy(lineHeight = 20.sp)
    rows.forEachIndexed { i, r ->
        if (i > 0) HorizontalDivider(color = Color.White.copy(alpha = 0.1f))
        Box(Modifier.padding(vertical = 14.dp).semantics(mergeDescendants = true) {}) {
            TwoEnds(
                // A whole word of the label fits at any text size, or the value goes under it.
                room = 96.sp,
                first = { Text(r.label, style = style) },
                second = { Text(r.value, style = style, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End) },
            )
        }
    }
}

/**
 * A story's page as a picture (the site's ShareSheet): seen first, then shared. It says the
 * achievement, never an amount; the amounts go only when asked for here, one picture at a time.
 */
@Composable
private fun ShareSheet(page: StoryPage, label: String, onClose: () -> Unit) = Sheet("Compartilhar", onClose) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var amounts by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val p = pictureOf(page, label, amounts)
    var drawn by remember { mutableStateOf<Bitmap?>(null) }
    // Drawing or handing it over may fail (no room for the file, no app to take it): said, not fatal.
    suspend fun tried(work: suspend () -> Unit) {
        failed = false
        try {
            work()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w("neko", "share card", e)
            failed = true
        }
    }
    LaunchedEffect(p) { tried { drawn = withContext(Dispatchers.Default) { WinCard.draw(context, p.title, p.lines, p.note, p.bars) } } }
    Box(
        Modifier.align(Alignment.CenterHorizontally).widthIn(max = 272.dp).fillMaxWidth().aspectRatio(4f / 5f)
            .clip(RoundedCornerShape(Radii.inner)).background(LocalLedger.current.surface2),
    ) {
        drawn?.let { Image(it.asImageBitmap(), listOf(p.title, *p.lines.toTypedArray(), p.note).filter(String::isNotEmpty).joinToString(". "), Modifier.fillMaxSize()) }
    }
    if (failed) Text(
        "A imagem não foi criada. Feche e tente de novo.",
        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        color = LocalLedger.current.neg, style = MaterialTheme.typography.bodyMedium,
    )
    Setting(
        "Mostrar valores",
        if (amounts) "A imagem leva os valores em reais" else "A imagem não leva valores em reais",
        modifier = Modifier.toggleable(amounts, role = Role.Switch, onValueChange = toggled { amounts = it }),
    ) { Switch(checked = amounts, onCheckedChange = null, colors = switchColors()) }
    val l = LocalLedger.current
    Button(
        onClick = {
            busy = true
            scope.launch {
                tried { WinCard.share(context, p.title, p.lines, p.note, p.bars) }
                busy = false
            }
        },
        enabled = drawn != null && !busy,
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(containerColor = l.text, contentColor = l.bg),
    ) { Text("Compartilhar", color = l.bg, style = MaterialTheme.typography.labelLarge) }
}

internal data class Picture(val title: String, val lines: List<String>, val note: String = "", val bars: List<dev.johnlaff.neko.data.StoryBar> = emptyList())

/** What the picture says, the same as the site's `pictureOf`. */
internal fun pictureOf(page: StoryPage, label: String, amounts: Boolean): Picture {
    val s = page.share
    val bars = page.figure?.takeIf { s?.bars == true && it.kind == "bars" }?.bars.orEmpty()
    return when {
        amounts -> Picture(label, listOf(page.title), page.text, bars)
        s == null -> Picture(label, listOf(page.title))
        s.lines.isNotEmpty() -> Picture(s.title, s.lines, bars = bars)
        else -> Picture(label, listOf(s.title), bars = bars)
    }
}
