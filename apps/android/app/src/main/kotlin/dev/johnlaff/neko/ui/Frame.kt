package dev.johnlaff.neko.ui

import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.foundation.layout.statusBars
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.isSpecified
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.focus.FocusRequester
import dev.johnlaff.neko.R
import dev.johnlaff.neko.ui.Format.shortDate
import kotlinx.coroutines.launch

/** Room under the last panel so the floating dock and its fade never cover it (the site's 112). */
internal val DOCK_ROOM = 112.dp

/** The widest a screen's column gets, as on the site. */
private val MAX_WIDTH = 640.dp

/** The widest the two columns get on a wide window, the site's 72rem. */
private val WIDE_MAX_WIDTH = 1152.dp

/**
 * A screen's panels in the phone's order. On a wide window (the rail's) they stand in two columns,
 * as on the site: [column] starts the second one.
 */
class Panels {
    /** A panel and its key: one that comes or goes above a keyed panel never takes its place (and state). */
    internal class Panel(val key: String?, val content: @Composable () -> Unit)

    internal val columns = mutableListOf(mutableListOf<Panel>())
    internal var leadPanel: Panel? = null
    /** Every panel in order, as one column reads them. */
    internal val all get() = listOfNotNull(leadPanel) + columns.flatten()
    internal var heroState: HeroState? = null
    internal var heroStrip: (@Composable () -> Unit)? = null
    internal var heroContent: (@Composable () -> Unit)? = null
    internal var footContent: (@Composable () -> Unit)? = null

    /**
     * The screen's answer inside its top, in the colour of [state] (Hoje's figure): the head sits
     * in it too, everything white on the colour (Theme.kt onHero). [strip] is the answer in one line,
     * on a phone: once the top scrolls away it stays on the window's edge, in the same colour. A
     * picture of what the top already says, so TalkBack skips it: nothing in it takes a tap.
     */
    fun hero(state: HeroState, strip: (@Composable () -> Unit)? = null, content: @Composable () -> Unit) {
        heroState = state
        heroStrip = strip
        heroContent = content
    }

    /** What names all the columns (Cartões' "Seus cartões"): above them on a wide window. */
    fun lead(content: @Composable () -> Unit) {
        leadPanel = Panel(null, content)
    }

    /** `key` names a panel that holds state (what is being typed): it keeps it when others come or go. */
    fun item(key: String? = null, content: @Composable () -> Unit) {
        columns.last() += Panel(key, content)
    }

    /**
     * The page's answers, at the bottom of a phone's screen, by the thumb (Revisar's); what is
     * taller than the screen scrolls with them. On a wide window they follow the panels.
     */
    fun foot(content: @Composable () -> Unit) {
        footContent = content
    }

    /** The panels after this one go to the next column on a wide window. */
    fun column() {
        if (columns.last().isNotEmpty()) columns += mutableListOf<Panel>()
    }
}

/**
 * A page over a screen (a card's bill in Faturas), the site's Masthead `page`: its own name, which
 * TalkBack reads first, a line about it where the screens say when the sheet was read, and the way
 * back. The screen's own buttons show only on a wide window, and the line of the sheet only when a
 * read was asked for or failed.
 */
class Page(
    val title: String,
    val sub: String? = null,
    /** At the end of the row: `1 de 5` in a review. */
    val right: String? = null,
    /** The tabs stay under it; not in a review, whose answers sit there. */
    val dock: Boolean = true,
    /** Two words more than a screen's name (Ajustes' pages): one line on a phone. */
    val long: Boolean = false,
    val onBack: () -> Unit,
)

/**
 * What the head knows of the sheet's reading, for a top that draws its own head (Mês's): the line,
 * and whether it can be left to TalkBack because nothing is off and no read was just asked for.
 */
class TopHead(
    val said: String?,
    val warn: Boolean,
    val quiet: Boolean,
    val loading: Boolean,
    val onRefresh: () -> Unit,
)

/** Brings a keyed panel of the screen into view, from another one that speaks of it. */
val LocalShowPanel = staticCompositionLocalOf<(String) -> Unit> { {} }

/**
 * What every screen shares: the title with when the sheet was read, pull to read again, and the
 * calm loading and error panels while there is nothing to show yet. A screen with an answer in
 * its top (Panels.hero) draws the head inside that top, in the colour of its state.
 */
@OptIn(ExperimentalMaterial3Api::class, androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun <T> ScreenFrame(
    title: String,
    state: ScreenState<T>,
    readAt: (T) -> String,
    onRefresh: () -> Unit,
    trailing: @Composable () -> Unit = {},
    /** Ajustes, a page reached from Hoje: the way back before the title, and no tabs under it on a phone. */
    onBack: (() -> Unit)? = null,
    /** Hoje: the way to Ajustes, a round button in its top (Ajustes is no longer a tab). */
    onAjustes: (() -> Unit)? = null,
    /** Hoje: before the first reading the top is already in place, neutral, with the head in it. */
    loadingTop: Boolean = false,
    /**
     * Hoje: the day on this phone, which leads its head while the sheet is first read; a line under
     * the bar then says what it waits for.
     */
    openingDay: String? = null,
    /**
     * In a top, the day that leads its head ("Segunda, 5 de outubro"). When the sheet was read takes
     * its place when something is off, while the phone's own copy is on screen, or right after a read
     * the person asked for.
     */
    day: ((T) -> String)? = null,
    /** A page over the screen: its head instead of the screen's. */
    page: Page? = null,
    /** Mês: the whole inside of its top, head included; it gets null before the first reading. */
    ownTop: (@Composable (T?, TopHead) -> Unit)? = null,
    content: Panels.(T) -> Unit,
) {
    val l = LocalLedger.current
    val haptics = LocalHapticFeedback.current
    val v = state.view
    val pull = androidx.compose.material3.pulltorefresh.rememberPullToRefreshState()
    val refreshing = state.loading && v != null
    // A pull ends with a feel of how it went: done, or it could not read the sheet.
    var pulled by remember { mutableStateOf(false) }
    LaunchedEffect(state.loading) {
        if (pulled && !state.loading) {
            pulled = false
            haptics.performHapticFeedback(if (state.error == null) HapticFeedbackType.Confirm else HapticFeedbackType.Reject)
        }
    }
    // A read asked for has its answer in the head: when the sheet was read, not the day.
    var asked by remember { mutableStateOf(false) }
    LaunchedEffect(refreshing) { if (refreshing) asked = true }
    // The person's own: a top that draws its head leaves the app's own reads silent, as the site does.
    var wanted by remember { mutableStateOf(false) }
    val readAgain = {
        wanted = true
        onRefresh()
    }
    // A reading this long says so, so the wait never looks like a stuck screen.
    val reading = refreshing || (v == null && (state.loading || state.error == null))
    var slow by remember { mutableStateOf(false) }
    LaunchedEffect(reading) {
        slow = false
        if (reading) {
            kotlinx.coroutines.delay(SLOW_MS)
            slow = true
        }
    }
    PullToRefreshBox(
        isRefreshing = refreshing,
        state = pull,
        // Below the status bar and the camera, where the content starts.
        indicator = {
            androidx.compose.material3.pulltorefresh.PullToRefreshDefaults.Indicator(
                state = pull,
                isRefreshing = refreshing,
                modifier = Modifier.align(Alignment.TopCenter).windowInsetsPadding(
                    androidx.compose.foundation.layout.WindowInsets.safeDrawing
                        .only(androidx.compose.foundation.layout.WindowInsetsSides.Top),
                ),
            )
        },
        onRefresh = {
            // The pull let go past the line: a tick says the read started.
            haptics.performHapticFeedback(HapticFeedbackType.GestureThresholdActivate)
            pulled = true
            readAgain()
        },
        modifier = Modifier.fillMaxSize().background(l.bg),
    ) {
        val rail = LocalRail.current
        val panels = v?.let { Panels().apply { content(it) } }
        val at = v?.let(readAt).orEmpty()
        // A read that failed keeps the last one on screen and says so here, as the
        // lost connection does (as on the site).
        val failed = state.error != null
        // Offline is the one state the head must not let you miss: a solid dot before
        // the words, kept while a read again is on its way.
        val warn = failed && !state.loading
        // The day stays whole and so does the time, as on the site: a narrow head
        // breaks before the day, and with large text after its comma too.
        val moment = readAtText(at).replace(Regex("(?<!,) "), "\u00A0")
        val today = v?.let { day?.invoke(it) }?.takeIf { !failed && !refreshing && !asked && !state.kept }
        val read = when {
            // A page's own line; only a read the person pulled for takes its place.
            page != null && !warn && !(state.loading && (pulled || v == null)) -> page.sub
            // Before the first reading the line is already in place, and the reading
            // only changes its words.
            reading && (v == null || at.isNotEmpty()) -> if (slow) "Ainda lendo a planilha…" else "Lendo a planilha…"
            // Nothing read yet: the error under the head says why and how to try again.
            v == null -> if (state.error == ReadError.Offline) "Sem conexão" else "Falha ao ler"
            failed && at.isNotEmpty() && state.error == ReadError.Offline -> "Sem conexão · Lida $moment"
            failed && at.isNotEmpty() -> "Falha ao ler · Lida $moment"
            failed -> "Sem conexão. Esta é a última leitura"
            at.isNotEmpty() -> "Planilha lida $moment"
            else -> null
        }
        // In the top (inTop) the screen's name is for TalkBack only and the day leads the row, as on
        // the approved canvas and the site.
        val opening = openingDay?.takeIf { v == null && state.error == null }
        val head = @Composable { inTop: Boolean ->
                // The round buttons' touch is 48 around a 44 tile: 4 apart keeps the tiles 8 apart.
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    (page?.onBack ?: onBack)?.let { back -> RoundButton(R.drawable.ic_chevron_left, "Voltar", back) }
                    val lead = (opening ?: today)?.takeIf { inTop }
                    val named = if (inTop) {
                        Modifier.semantics(mergeDescendants = true) {
                            heading()
                            contentDescription = listOfNotNull(title, lead, read.takeIf { opening == null }).joinToString(". ")
                            // Pull to refresh has no button: the heading offers the same read.
                            customActions = listOf(CustomAccessibilityAction("Ler a planilha de novo") { onRefresh(); true })
                        }
                    } else Modifier
                    Column(Modifier.weight(1f).then(named)) {
                        if (page != null) PageTitle(
                            page.title,
                            style = MaterialTheme.typography.displayLarge.let { if (page.long) it.copy(fontSize = 22.sp, lineHeight = 26.sp) else it },
                        )
                        else if (!inTop) Text(title, style = MaterialTheme.typography.displayLarge, modifier = Modifier.semantics { heading() })
                        val ledger = LocalLedger.current
                        (lead ?: read)?.let {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                if (warn) Box(Modifier.size(8.dp).background(ledger.warn, CircleShape))
                                val base = if (inTop) {
                                    MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium)
                                } else MaterialTheme.typography.labelMedium
                                Text(
                                    it,
                                    color = if (warn) ledger.warn else ledger.muted,
                                    style = if (warn) base.copy(fontWeight = FontWeight.SemiBold) else base,
                                    // A new read (or the lost connection) is said, without cutting in.
                                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                                )
                            }
                        }
                    }
                    page?.right?.let { Text(it, color = LocalLedger.current.muted, style = MaterialTheme.typography.bodyMedium) }
                    HideValues()
                    // On a wide window, read with a mouse or a keyboard, the read again has a
                    // button of its own beside its name, as the site's head; a phone pulls.
                    if (rail) RoundButton(
                        R.drawable.ic_sheet_refresh, "Ler a planilha", onRefresh, named = true,
                        busy = "Lendo a planilha".takeIf { state.loading },
                    )
                    trailing()
                    onAjustes?.let { open -> RoundButton(R.drawable.tab_ajustes, "Ajustes", open, named = true) }
                }
        }
        // Before Hoje's first reading its top is already there, neutral, with the head in it: the
        // reading brings only the colour and the numbers, never a new layout (as on the site).
        val firstRead = loadingTop && v == null && state.error == null
        // A first reading that fails keeps the neutral top and its head, the error under it.
        val waiting = loadingTop && v == null
        val heroContent = panels?.heroContent ?: if (firstRead) ({ TopSkeleton(read.orEmpty()) }) else null
        val wideTop = rail && with(LocalDensity.current) {
            androidx.compose.ui.platform.LocalWindowInfo.current.containerSize.width.toDp()
        } >= WIDE_MAX_WIDTH
        // The top in the colour of the state: the head and the screen's answer on the glow, white.
        val heroState = panels?.heroState ?: if (waiting) HeroState.Neutral else null
        val hero = heroState?.let { st ->
            @Composable { shape: androidx.compose.ui.graphics.Shape, inner: Modifier ->
                // A launch or an undo that changes the month's state moves its colour with the
                // figure, in the same 250 ms (instant with Android's "Remove animations"). Only from
                // a colour already shown: the first, as the reading lands, comes at once with its
                // numbers (as on the site).
                val target = l.tone(st)
                var settled by remember { mutableStateOf(false) }
                LaunchedEffect(st) { if (st != HeroState.Neutral) settled = true }
                val spec: androidx.compose.animation.core.AnimationSpec<Color> =
                    if (settled) androidx.compose.animation.core.tween(Motion.CHANGE_MS, easing = Motion.Standard)
                    else androidx.compose.animation.core.snap()
                val t = HeroTone(
                    androidx.compose.animation.animateColorAsState(target.glow, spec, label = "glow").value,
                    androidx.compose.animation.animateColorAsState(target.side, spec, label = "side").value,
                    androidx.compose.animation.animateColorAsState(target.top, spec, label = "top").value,
                    androidx.compose.animation.animateColorAsState(target.bottom, spec, label = "bottom").value,
                    androidx.compose.animation.animateColorAsState(target.past, spec, label = "past").value,
                )
                // On the dark page the top's deep bottom nearly meets the ground: a white hairline
                // at 8% draws its edge (the site's --top-edge); the light page needs none.
                val edge = if (l.bg.luminance() < 0.5f) Color.White.copy(alpha = 0.08f) else Color.Unspecified
                // White on the colour, text without a colour of its own included (the theme's is for the page).
                MaterialTheme(colorScheme = MaterialTheme.colorScheme, typography = MaterialTheme.typography.inColor(Color.White)) {
                    CompositionLocalProvider(LocalLedger provides l.onHero(t), androidx.compose.material3.LocalContentColor provides Color.White) {
                        Column(
                            Modifier.fillMaxWidth().clip(shape).heroGround(t).topEdge(shape, edge).then(inner),
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            if (ownTop != null) {
                                val quiet = v != null && !wanted && !warn && !state.kept
                                ownTop(v, TopHead(read, warn, quiet, state.loading, readAgain))
                            } else {
                                head(true)
                                // As wide as the head; on a desk's top it takes two columns.
                                heroContent?.let {
                                    Box(Modifier.fillMaxWidth()) {
                                        CompositionLocalProvider(LocalWideTop provides wideTop) { it() }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        // The first reading on a wide window already takes this layout, so the answer lands in place.
        if (rail && (panels != null || waiting)) {
            // A wide window: the head (or the top with it) and the full-width panels, then the
            // columns side by side, each stacking its own panels so a short one leaves no hole
            // beside a tall one.
            Column(
                Modifier.fillMaxHeight().padding(start = RAIL_ROOM).widthIn(max = WIDE_MAX_WIDTH).fillMaxWidth()
                    .align(Alignment.TopCenter).safeDrawingPadding().verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (hero != null) hero(RoundedCornerShape(Radii.hero), Modifier.padding(start = 24.dp, end = 24.dp, top = 20.dp, bottom = 24.dp))
                else head(false)
                if (panels == null) {
                    if (state.error != null) ErrorPanel(state, onRefresh)
                    // As many as the columns that will follow, so a wide window does not wait on one.
                    else Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        Box(Modifier.weight(1f)) { if (opening != null) DeckSkeleton() else Skeleton(figure = false) }
                        Box(Modifier.weight(1f)) { Skeleton(figure = false) }
                    }
                } else {
                    val scope = rememberCoroutineScope()
                    val places = remember { mutableMapOf<String, androidx.compose.foundation.relocation.BringIntoViewRequester>() }
                    CompositionLocalProvider(LocalShowPanel provides { key -> places[key]?.let { scope.launch { it.bringIntoView() } } }) {
                        panels.leadPanel?.content()
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Top) {
                            panels.columns.forEach { col ->
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    col.forEach { p ->
                                        if (p.key == null) p.content() else androidx.compose.runtime.key(p.key) {
                                            val place = remember { androidx.compose.foundation.relocation.BringIntoViewRequester() }
                                            androidx.compose.runtime.SideEffect { places[p.key] = place }
                                            Box(Modifier.bringIntoViewRequester(place)) { p.content() }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    panels.footContent?.invoke()
                }
            }
            return@PullToRefreshBox
        }
        val foot = panels?.footContent
        if (panels != null && foot != null) {
            androidx.compose.foundation.layout.BoxWithConstraints(
                Modifier.fillMaxSize().safeDrawingPadding(),
                contentAlignment = Alignment.TopCenter,
            ) {
                Column(
                    Modifier.widthIn(max = MAX_WIDTH).fillMaxWidth().verticalScroll(rememberScrollState())
                        .heightIn(min = maxHeight).padding(16.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        head(false)
                        panels.all.forEach { it.content() }
                    }
                    Box(Modifier.padding(top = 16.dp)) { foot() }
                }
            }
            return@PullToRefreshBox
        }
        val top = androidx.compose.foundation.layout.WindowInsets.safeDrawing
            .only(androidx.compose.foundation.layout.WindowInsetsSides.Top)
        val side = Modifier.padding(horizontal = 16.dp)
        // Once the column stops at its width and no longer reaches the screen's edges (a tablet in
        // portrait), the top is a card of its own, round on every corner, as the site's from 34rem.
        val screenWidth = with(LocalDensity.current) { androidx.compose.ui.platform.LocalWindowInfo.current.containerSize.width.toDp() }
        val card = screenWidth - (if (rail) RAIL_ROOM else 0.dp) > MAX_WIDTH
        // While the top runs under the status bar its icons are white (the tops are dark in both themes).
        val list = androidx.compose.foundation.lazy.rememberLazyListState()
        androidx.compose.runtime.DisposableEffect(list) {
            DockScroll.list = list
            onDispose { if (DockScroll.list === list) DockScroll.list = null }
        }
        val barPx = androidx.compose.foundation.layout.WindowInsets.statusBars.getTop(LocalDensity.current)
        val underBar by remember(hero != null, card, barPx) {
            androidx.compose.runtime.derivedStateOf {
                hero != null && !card &&
                    list.layoutInfo.visibleItemsInfo.firstOrNull()?.let { it.index == 0 && it.offset + it.size > barPx } == true
            }
        }
        // Once the top's own round edge would pass the strip, the strip takes over (as the site's), so
        // one becomes the other. Not on a window too short to give it a row.
        val strip = panels?.heroStrip?.takeIf {
            hero != null && !card && with(LocalDensity.current) { androidx.compose.ui.platform.LocalWindowInfo.current.containerSize.height.toDp() } >= 480.dp
        }
        var stripPx by remember { mutableStateOf(0) }
        val stripOn by remember(strip != null) {
            androidx.compose.runtime.derivedStateOf {
                strip != null && stripPx > 0 &&
                    list.layoutInfo.visibleItemsInfo.firstOrNull()?.let { it.index > 0 || it.offset + it.size <= stripPx } == true
            }
        }
        WhiteStatusIcons(underBar || stripOn)
        // Only Hoje's top on a phone runs under the status bar; every other list starts below it.
        val bleed = hero != null && !card
        val topRoom = top.asPaddingValues().calculateTopPadding()
        // What the keyboard or a tap brings into view stops under the strip, never behind it.
        val clear = with(LocalDensity.current) { if (strip != null) stripPx.toFloat() + 8.dp.toPx() else 0f }
        val spec = remember(clear) { UnderStrip(clear) }
        val topGap = with(LocalDensity.current) { 12.dp.toPx() }
        val scope = rememberCoroutineScope()
        val show = { key: String ->
            // The head (or the top) is the list's first item; the panel lands clear of the strip.
            val at = panels?.all?.indexOfFirst { it.key == key } ?: -1
            if (at >= 0) scope.launch { list.animateScrollToItem(at + 1, -(clear + topGap).toInt()) }
            Unit
        }
        CompositionLocalProvider(androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides spec) {
        LazyColumn(
            // A phone-width column on tablets in portrait, not a stretched one. The top bleeds to the
            // edges and under the status bar; everything else keeps the 16 gutter.
            Modifier.fillMaxHeight().padding(start = if (rail) RAIL_ROOM else 0.dp)
                .widthIn(max = MAX_WIDTH).fillMaxWidth().align(Alignment.TopCenter)
                .windowInsetsPadding(
                    androidx.compose.foundation.layout.WindowInsets.safeDrawing.only(
                        androidx.compose.foundation.layout.WindowInsetsSides.Horizontal + androidx.compose.foundation.layout.WindowInsetsSides.Bottom,
                    ),
                ),
            state = list,
            contentPadding = PaddingValues(top = if (bleed) 0.dp else topRoom, bottom = if (rail || onBack != null || page?.dock == false) 16.dp else DOCK_ROOM),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (hero != null && card) item {
                Box(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)) {
                    hero(RoundedCornerShape(Radii.hero), Modifier.padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 22.dp))
                }
            } else if (hero != null) item {
                hero(
                    RoundedCornerShape(bottomStart = Radii.hero, bottomEnd = Radii.hero),
                    Modifier.windowInsetsPadding(top).padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 22.dp),
                )
            } else item { Box(Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp)) { head(false) } }
            when {
                v == null && state.error != null -> item { Box(side) { ErrorPanel(state, onRefresh) } }
                v == null -> item { Box(side) { if (opening != null) DeckSkeleton() else Skeleton(figure = !firstRead) } }
                else -> panels?.all?.forEach { panel ->
                    item(key = panel.key) { CompositionLocalProvider(LocalShowPanel provides show) { Box(side) { panel.content() } } }
                }
            }
        }
        }
        // What scrolls up meets the page's ground behind the status bar (Android's status bar
        // protection), so the clock never sits on a line of text; the top, while there, is the ground.
        if (!underBar) {
            Box(
                Modifier.align(Alignment.TopCenter).fillMaxWidth()
                    .windowInsetsTopHeight(top).background(l.bg.copy(alpha = 0.94f)),
            )
        }
        // While the top scrolls under the status bar, the bar shows the same piece of the top's ground
        // as below it, so there is no seam, and the top's words fade out before they reach the clock.
        val tone = heroState?.let { l.tone(it) }
        val heroPx by remember { androidx.compose.runtime.derivedStateOf { list.layoutInfo.visibleItemsInfo.firstOrNull { it.index == 0 }?.size ?: 0 } }
        val scrolled by remember { androidx.compose.runtime.derivedStateOf { list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset > 0 } }
        if (underBar && scrolled && tone != null && heroPx > 0) {
            val heroHeight = with(LocalDensity.current) { heroPx.toDp() }
            Box(
                Modifier.align(Alignment.TopCenter)
                    .widthIn(max = MAX_WIDTH).fillMaxWidth()
                    .windowInsetsPadding(
                        androidx.compose.foundation.layout.WindowInsets.safeDrawing.only(
                            androidx.compose.foundation.layout.WindowInsetsSides.Horizontal,
                        ),
                    )
                    .height(topRoom + BAR_FADE).clipToBounds().fadeBottom(BAR_FADE),
            ) {
                Box(
                    Modifier.fillMaxWidth().wrapContentHeight(Alignment.Top, unbounded = true).height(heroHeight)
                        .graphicsLayer { translationY = -list.firstVisibleItemScrollOffset.toFloat() }
                        .clip(RoundedCornerShape(bottomStart = Radii.hero, bottomEnd = Radii.hero))
                        .heroGround(tone),
                )
            }
        }
        if (strip != null && tone != null) {
            val shown by androidx.compose.animation.core.animateFloatAsState(
                if (stripOn) 1f else 0f,
                tween(Motion.EXIT_MS, easing = if (stripOn) Motion.Enter else Motion.Exit),
                label = "strip",
            )
            val shape = RoundedCornerShape(bottomStart = Radii.hero, bottomEnd = Radii.hero)
            // While it shows, a tap on it goes back up to the top, never through to a button hidden
            // under it; a drag that starts on it still scrolls the list, as on the site.
            val drag = androidx.compose.foundation.gestures.rememberScrollableState { d -> list.dispatchRawDelta(d) }
            val press = if (!stripOn) Modifier else Modifier
                .pointerInput(list) { detectTapGestures { scope.launch { list.animateScrollToItem(0) } } }
                .scrollable(drag, androidx.compose.foundation.gestures.Orientation.Vertical, reverseDirection = true)
            MaterialTheme(colorScheme = MaterialTheme.colorScheme, typography = MaterialTheme.typography.inColor(Color.White)) {
                CompositionLocalProvider(LocalLedger provides l.onHero(tone)) {
                    Box(
                        Modifier.align(Alignment.TopCenter).fillMaxWidth()
                            .onSizeChanged { stripPx = it.height }
                            .graphicsLayer { alpha = shown }
                            .then(press)
                            .clip(shape).heroGround(tone)
                            .topEdge(shape, if (l.bg.luminance() < 0.5f) Color.White.copy(alpha = 0.08f) else Color.Unspecified)
                            .windowInsetsPadding(top).padding(start = 20.dp, end = 20.dp, top = 16.dp, bottom = 18.dp)
                            .clearAndSetSemantics {},
                    ) { strip() }
                }
            }
        }
    }
}

/** How far under the status bar the top's words fade out as they scroll up. */
private val BAR_FADE = 16.dp

/** The last [tail] of what is drawn fades to nothing. */
private fun Modifier.fadeBottom(tail: androidx.compose.ui.unit.Dp) =
    graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }.drawWithContent {
        drawContent()
        drawRect(
            Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = size.height - tail.toPx(), endY = size.height),
            blendMode = androidx.compose.ui.graphics.BlendMode.DstIn,
        )
    }

/** After this long a reading says it is still going. */
private const val SLOW_MS = 8000L

/** Scrolls what must be seen as the list always does, but clear of the [clear] px the strip covers at its top. */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
private class UnderStrip(private val clear: Float) : androidx.compose.foundation.gestures.BringIntoViewSpec {
    override fun calculateScrollDistance(offset: Float, size: Float, containerSize: Float): Float =
        super.calculateScrollDistance(offset - clear, size, containerSize - clear)
}

/** How many tops run under each window's status bar now: while any does, its icons are white. */
private val topsUnderBar = java.util.WeakHashMap<android.view.Window, Int>()

/** The list on screen now, so a drag that starts on the band under the tabs scrolls it, as on the site. */
internal object DockScroll {
    var list: androidx.compose.foundation.gestures.ScrollableState? = null
}

/**
 * The status bar's icons over Hoje's top: white while the top runs under the bar (dark in both
 * themes), the theme's again once it scrolls away or the screen goes. Counted, so a screen sliding
 * out after the next one came in never undoes it.
 */
@Composable
internal fun WhiteStatusIcons(on: Boolean) {
    val view = androidx.compose.ui.platform.LocalView.current
    val dark = androidx.compose.foundation.isSystemInDarkTheme()
    androidx.compose.runtime.DisposableEffect(on, dark) {
        val window = view.context.findActivity()?.window
        val bars = window?.let { androidx.core.view.WindowCompat.getInsetsController(it, view) }
        fun count() = window?.let { topsUnderBar[it] } ?: 0
        if (on && window != null) topsUnderBar[window] = count() + 1
        bars?.isAppearanceLightStatusBars = !dark && count() == 0
        onDispose {
            if (on && window != null) topsUnderBar[window] = (count() - 1).coerceAtLeast(0)
            bars?.isAppearanceLightStatusBars = !dark && count() == 0
        }
    }
}

private tailrec fun android.content.Context.findActivity(): android.app.Activity? = when (this) {
    is android.app.Activity -> this
    is android.content.ContextWrapper -> baseContext.findActivity()
    else -> null
}

/**
 * The top's edge, inside its shape: all round on a card, only along the bottom and its corners on
 * a top that runs to the screen's edges (the site's inset box-shadow).
 */
internal fun Modifier.topEdge(shape: androidx.compose.ui.graphics.Shape, color: Color) =
    if (!color.isSpecified) this else drawWithContent {
        drawContent()
        val outline = shape.createOutline(size, layoutDirection, this)
        val px = 1.dp.toPx()
        // Twice as thick, half clipped away by the shape: 1 px inside.
        val bleeds = shape is RoundedCornerShape && outline is androidx.compose.ui.graphics.Outline.Rounded &&
            outline.roundRect.topLeftCornerRadius.x == 0f
        if (bleeds) {
            val r = outline.roundRect.bottomLeftCornerRadius.y
            clipRect(top = size.height - r - px) { drawOutline(outline, color, style = androidx.compose.ui.graphics.drawscope.Stroke(px * 2)) }
        } else {
            drawOutline(outline, color, style = androidx.compose.ui.graphics.drawscope.Stroke(px * 2))
        }
    }

/**
 * The top's ground, as the site's `.state-top`: a glow at the top left (an ellipse 120% wide and
 * 80% tall, gone at 62%), a second at the top right (100% by 75%, gone at 60%), over a wash from
 * the top colour to the bottom one. Drawn behind, so it runs under the status bar too.
 */
fun Modifier.heroGround(t: HeroTone) = drawBehind {
    drawRect(Brush.verticalGradient(listOf(t.top, t.bottom)))
    fun glow(color: Color, cx: Float, rx: Float, ry: Float, stop: Float) {
        if (rx <= 0f || ry <= 0f) return
        scale(1f, ry / rx, pivot = Offset(cx, 0f)) {
            drawRect(
                Brush.radialGradient(0f to color, stop to color.copy(alpha = 0f), center = Offset(cx, 0f), radius = rx),
                topLeft = Offset(0f, 0f),
                size = androidx.compose.ui.geometry.Size(size.width, size.height * rx / ry),
            )
        }
    }
    // The site's layers, bottom up: the wash, the right glow, then the left one over it.
    glow(t.side, size.width, size.width, size.height * 0.75f, 0.6f)
    glow(t.glow, 0f, size.width * 1.2f, size.height * 0.8f, 0.62f)
}

/**
 * A round button in a head (values, Ajustes, the way back), on a quiet tile as the site's: a glass
 * in the top, surface2 on the page. The tile is 44 like the site's; the touch is Android's 48.
 */
@Composable
internal fun RoundButton(icon: Int, label: String, onClick: () -> Unit, named: Boolean = false, busy: String? = null) =
    RoundButton(painterResource(icon), label, onClick, named, busy)

@Composable
internal fun RoundButton(
    icon: Painter,
    label: String,
    onClick: () -> Unit,
    named: Boolean = false,
    busy: String? = null,
    enabled: Boolean = true,
) {
    Box(
        Modifier
            .graphicsLayer { alpha = if (enabled) 1f else 0.45f }
            .heightIn(min = 48.dp)
            .widthIn(min = 48.dp)
            .clip(CircleShape)
            // While [busy] it says so, turns and takes no press, but keeps the focus (as the site's).
            .clickable(enabled = enabled, role = Role.Button) { if (busy == null) onClick() }
            .semantics {
                contentDescription = busy ?: label
                if (busy != null) disabled()
            },
        contentAlignment = Alignment.Center,
    ) {
        HeadTile(icon, (busy ?: label).takeIf { named }, busy = busy != null)
    }
}

/** A quiet tile on the page: on the light one it would disappear, so there it is a card's white with its hairline. */
@Composable
internal fun Modifier.quietTile(shape: Shape): Modifier {
    val l = LocalLedger.current
    return if (l.bg.luminance() > 0.5f) background(l.surface, shape).border(1.dp, l.border, shape) else background(l.surface2, shape)
}

/**
 * The 44 tile of a head's round button: a glass in the top, a quiet tile on the page. On a wide window
 * a button with a [name] says it beside its icon, as the site's from 52.5rem, on the dark glass in
 * the top (white words keep 4.5:1 over the brightest glow).
 */
@Composable
private fun HeadTile(icon: Painter, name: String? = null, busy: Boolean = false) {
    val l = LocalLedger.current
    val top = l.past.isSpecified
    val worded = name != null && LocalRail.current
    val tile = when {
        top && !worded -> Modifier.background(Color.White.copy(alpha = 0.14f), CircleShape)
        top -> Modifier.background(l.surface2, CircleShape)
        else -> Modifier.quietTile(CircleShape)
    }
    val glyph = @Composable { ink: Color ->
        if (busy) androidx.compose.material3.CircularProgressIndicator(Modifier.size(18.dp), color = ink, strokeWidth = 2.dp)
        else androidx.compose.material3.Icon(icon, contentDescription = null, tint = ink, modifier = Modifier.size(20.dp))
    }
    if (name != null && worded) {
        Row(
            Modifier.heightIn(min = 44.dp).then(tile).padding(start = 10.dp, end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val ink = if (top) l.text else l.muted
            glyph(ink)
            Text(name, color = ink, style = MaterialTheme.typography.labelLarge, maxLines = 1)
        }
        return
    }
    Box(
        Modifier.size(44.dp).then(tile),
        contentAlignment = Alignment.Center,
    ) {
        glyph(l.text)
    }
}

/**
 * While the first read is on its way: the shape of a screen (the figure, the ruler, lines, a button) with a soft
 * shimmer, the site's skeleton, instead of a sentence.
 */
@Composable
private fun Skeleton(figure: Boolean = true) {
    val l = LocalLedger.current
    val block = shimmer(l.surface2, l.text.copy(alpha = 0.06f))
    Panel(Modifier.semantics { contentDescription = "Lendo a planilha" }) {
        Box(Modifier.fillMaxWidth(0.4f).height(14.dp).clip(RoundedCornerShape(8.dp)).then(block))
        if (figure) {
            // Hoje's answer: the figure, then the ruler and its legend.
            Box(Modifier.fillMaxWidth(0.55f).height(48.dp).clip(RoundedCornerShape(Radii.inner)).then(block))
            Box(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(3.dp)).then(block))
        } else repeat(3) {
            // Under a top already in place: the rows of the first panel.
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(32.dp).clip(RoundedCornerShape(Radii.icon)).then(block))
                Box(Modifier.fillMaxWidth().height(14.dp).clip(RoundedCornerShape(8.dp)).then(block))
            }
        }
        if (figure) {
            Box(Modifier.fillMaxWidth(0.6f).height(14.dp).clip(RoundedCornerShape(8.dp)).then(block))
            Box(Modifier.fillMaxWidth().height(48.dp).clip(CircleShape).then(block))
        }
    }
}

/** The light that crosses the shapes of a screen on its way, over a [ground]. */
@Composable
private fun shimmer(ground: Color, light: Color): Modifier {
    val move = rememberInfiniteTransition(label = "shimmer")
    val x by move.animateFloat(-1f, 2f, infiniteRepeatable(tween(1600, easing = LinearEasing)), label = "x")
    return Modifier.drawWithContent {
        drawRect(ground)
        drawRect(Brush.horizontalGradient(listOf(Color.Transparent, light, Color.Transparent), startX = size.width * (x - 0.5f), endX = size.width * (x + 0.5f)))
    }
}

/**
 * Para lançar's shape under Hoje's top while the sheet is first read: its title, then a card with an
 * item, what changes and the button (the site's DeckShape). The line in the top says what is going
 * on, so TalkBack skips it.
 */
@Composable
private fun DeckSkeleton() {
    val l = LocalLedger.current
    val block = shimmer(l.surface2, l.text.copy(alpha = 0.06f))
    Column(Modifier.clearAndSetSemantics {}, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.padding(horizontal = 4.dp, vertical = 6.dp).size(120.dp, 20.dp).clip(CircleShape).then(block))
        Panel {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.size(44.dp).clip(RoundedCornerShape(Radii.icon)).then(block))
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.fillMaxWidth(0.6f).height(14.dp).clip(CircleShape).then(block))
                    Box(Modifier.fillMaxWidth(0.35f).height(14.dp).clip(CircleShape).then(block))
                }
            }
            Box(Modifier.fillMaxWidth().height(44.dp).clip(RoundedCornerShape(Radii.inner)).then(block))
            Box(Modifier.fillMaxWidth().height(48.dp).clip(CircleShape).then(block))
        }
    }
}

/**
 * Hoje's answer while the sheet is first read, in its top: the answer's own rows (the title and how
 * much is used, the figure and the bar), each a white glass shape inside a line of the same height,
 * so the reading brings the words and numbers at the height they will take. Under the bar, where its
 * two ends will be, [read] says what is happening. On a desk-wide top the same two columns as the
 * answer (as the site).
 */
@Composable
private fun TopSkeleton(read: String) {
    val l = LocalLedger.current
    val block = shimmer(l.pill, Color.White.copy(alpha = 0.06f))
    val density = LocalDensity.current
    val type = MaterialTheme.typography
    fun dp(sp: androidx.compose.ui.unit.TextUnit) = with(density) { sp.toDp() }
    // Round ends, as the site's shapes.
    val shape = @Composable { width: Dp, height: Dp -> Box(Modifier.widthIn(max = width).fillMaxWidth().height(height).clip(CircleShape).then(block)) }
    val big = topFigureSize()
    val answer = @Composable {
        Row(Modifier.fillMaxWidth().heightIn(min = 28.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.weight(1f, fill = !LocalWideTop.current)) { shape(dp(144.sp), 14.dp) }
            Box(Modifier.width(88.dp)) { shape(88.dp, 28.dp) }
        }
        Box(Modifier.height(dp(big)), contentAlignment = Alignment.CenterStart) { shape(dp(big) * 3.6f, dp(big) * 0.75f) }
    }
    val rest = @Composable {
        Column(verticalArrangement = Arrangement.spacedBy(if (shortPhone()) 6.dp else 10.dp)) {
            Box(Modifier.padding(top = 4.dp).fillMaxWidth().height(10.dp).clip(CircleShape).then(block))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                androidx.compose.material3.Icon(SheetIcon, contentDescription = null, tint = l.muted, modifier = Modifier.size(16.dp))
                Text(
                    read, Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    color = l.muted, style = type.bodyMedium.copy(fontSize = 13.5.sp),
                )
            }
        }
    }
    // The answer's height at the last reading lands the first reading in the same room.
    val room = TopRoom.read()
    // Shorter answers too (no ceiling yet): its height, the shapes past it cut.
    Box(if (room != null) Modifier.height(room).clipToBounds() else Modifier) {
        TopColumns(if (shortPhone()) 10.dp else 14.dp, answer, rest)
    }
}

/**
 * A screen of its own over the whole window (the login, the lock): two blocks placed by [rows], in a
 * column no wider than a phone's, that scrolls when the text is large or the window short.
 */
@Composable
internal fun WholeWindow(
    rows: Arrangement.Vertical,
    across: Alignment.Horizontal,
    room: Modifier,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) = androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.TopCenter) {
    Column(
        Modifier.verticalScroll(rememberScrollState()).heightIn(min = maxHeight).widthIn(max = 432.dp).fillMaxWidth().then(room),
        verticalArrangement = rows,
        horizontalAlignment = across,
        content = content,
    )
}

/**
 * Hoje's answer height at its last reading, on a window this wide with text this size: the next
 * visit's first reading lands in the same room, whatever the month's state makes the answer say
 * (as the site's).
 */
internal object TopRoom {
    private const val PREFS = "neko.ui"
    private const val KEY = "topHeight"

    /** Mês's own top. */
    const val MES = "mesTopHeight"

    @Composable
    private fun window(): String {
        val config = androidx.compose.ui.platform.LocalConfiguration.current
        return "${config.screenWidthDp}:${config.fontScale}"
    }

    @Composable
    fun read(key: String = KEY): androidx.compose.ui.unit.Dp? {
        val context = androidx.compose.ui.platform.LocalContext.current
        val window = window()
        return androidx.compose.runtime.remember(window) {
            val kept = context.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE).getString(key, null)
            kept?.takeIf { it.startsWith("$window:") }?.substringAfterLast(':')?.toFloatOrNull()?.takeIf { it > 0f }?.dp
        }
    }

    /** A setter for the answer to call with its height. */
    @Composable
    fun keeper(key: String = KEY): (androidx.compose.ui.unit.Dp) -> Unit {
        val context = androidx.compose.ui.platform.LocalContext.current
        val window = window()
        return { height ->
            context.getSharedPreferences(PREFS, android.content.Context.MODE_PRIVATE).edit()
                .putString(key, "$window:${height.value}").apply()
        }
    }
}

/**
 * `2026-10-05T01:00:00Z` → `4 out`: the day of a moment in São Paulo, like the site. A civil date
 * stays the day it says, and an unreadable one reads as nothing rather than breaking the screen.
 */
fun readDayText(iso: String): String = runCatching {
    if (Regex("\\d{4}-\\d{2}-\\d{2}").matches(iso)) shortDate(iso)
    else shortDate(java.time.Instant.parse(iso).atZone(java.time.ZoneId.of("America/Sao_Paulo")).toLocalDate().toString())
}.getOrDefault("")

/** `2026-10-05T11:00:00Z` → `5 out, 08:00`, in São Paulo time like the site. */
fun readAtText(iso: String): String = runCatching {
    val t = java.time.Instant.parse(iso).atZone(java.time.ZoneId.of("America/Sao_Paulo"))
    "${shortDate(t.toLocalDate().toString())}, ${"%02d:%02d".format(t.hour, t.minute)}"
}.getOrDefault("")

@Composable
private fun ErrorPanel(state: ScreenState<*>, onRetry: () -> Unit) {
    val l = LocalLedger.current
    // Centred, with the outlined pill, as the site's error block.
    Panel {
        val structure = state.error == ReadError.SheetStructure
        val centre = Modifier.align(Alignment.CenterHorizontally)
        QuietMark(64.dp, centre)
        Text(
            if (structure) "A planilha mudou de formato" else "A planilha não foi lida",
            style = MaterialTheme.typography.headlineSmall,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            modifier = centre,
        )
        Text(
            if (structure) listOfNotNull(state.detail, "Fora do formato esperado, nada foi calculado.").joinToString(" ")
            else "Pode ser a conexão ou o Google fora do ar. A planilha não foi alterada.",
            color = l.muted,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            modifier = centre,
        )
        // The Worker says where the sheet is when something in it is what to fix.
        val context = androidx.compose.ui.platform.LocalContext.current
        state.url?.let { url -> Answer("Abrir a planilha", centre, filled = true) { context.open(url) } }
        // Still focusable while it runs (said as off), so the keys stay on it if it fails again, as the site's.
        androidx.compose.material3.OutlinedButton(
            onClick = { if (!state.loading) onRetry() },
            shape = CircleShape,
            modifier = centre.heightIn(min = 48.dp).semantics { if (state.loading) disabled() },
            colors = androidx.compose.material3.ButtonDefaults.outlinedButtonColors(contentColor = l.text),
            border = androidx.compose.foundation.BorderStroke(1.dp, l.muted),
            contentPadding = PaddingValues(horizontal = 20.dp),
        ) {
            Text(if (state.loading) "Tentando…" else "Tentar de novo", style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** True on a wide window (tablet, unfolded phone, desktop): the dock stands on the left as a rail. */
val LocalRail = staticCompositionLocalOf { false }

/**
 * A top as wide as a desk's (1152dp and up, the site's 72rem): Hoje lays its answer on the left and
 * the ruler with its words on the right, instead of one column and an empty half.
 */
val LocalWideTop = staticCompositionLocalOf { false }

/**
 * The ways into Mia from the tabs (the head mark), null while she is off: opens her
 * about a screen ("hoje", "faturas", "mes") and, when she closes, hands the focus back to the way in.
 */
class MiaEntry(private val onOpen: (topic: String, by: String) -> Unit, val talking: () -> Boolean) {
    /** "head" right after she closes, until that way in has the focus again. */
    var returning by mutableStateOf<String?>(null)

    /** The question Mia's line on Hoje hands her screen, asked once as it opens. */
    private var queued: String? = null

    fun open(topic: String, by: String) {
        returning = null
        onOpen(topic, by)
    }

    /** Opens her on Hoje with a question to ask at once; null opens her as she is (her routine). */
    fun ask(pergunta: String?) {
        queued = pergunta
        open("hoje", "head")
    }

    /** Her screen takes the question, once. */
    fun takeQueued(): String? = queued.also { queued = null }
}

val LocalMia = staticCompositionLocalOf<MiaEntry?> { null }

/** The focus of a way into Mia, taken back when she closes onto it, as on the site. */
@Composable
fun rememberMiaReturn(by: String): FocusRequester {
    val entry = LocalMia.current
    val focus = remember { FocusRequester() }
    LaunchedEffect(entry?.returning) {
        if (entry == null || entry.returning != by) return@LaunchedEffect
        // Mia's screen may still be sliding out, or the way in not laid out yet: a few frames, then let go.
        repeat(30) {
            withFrameNanos { }
            if (runCatching { focus.requestFocus() }.isSuccess) {
                entry.returning = null
                return@LaunchedEffect
            }
        }
        entry.returning = null
    }
    return focus
}

/** The site's tab icons (icons.tsx), drawn the same on the dock and the rail. */
private val Tab.icon: Int
    get() = when (this) {
        Tab.Hoje -> R.drawable.tab_hoje
        Tab.Faturas -> R.drawable.tab_faturas
        Tab.Mes -> R.drawable.tab_mes
        Tab.Ajustes -> R.drawable.tab_ajustes
    }

/** Width from which the dock becomes a rail, Material's "expanded" window class. */
val RAIL_FROM = 840.dp
private val RAIL_ROOM = 128.dp

/** The tabs on the bar: Ajustes is a page reached from Hoje's top, not a tab. */
private val DOCK_TABS = listOf(Tab.Hoje, Tab.Faturas, Tab.Mes)

/** What Mia's round button asks her about: the tab under it (Ajustes opens her on Hoje). */
private val Tab.miaTopic: String
    get() = when (this) {
        Tab.Faturas -> "faturas"
        Tab.Mes -> "mes"
        else -> "hoje"
    }

/**
 * The tab bar, the site's (Visor's and Pierre's): a floating pill with the three tabs, the current
 * one with its name on a raised pill and the others by their icon, and Mia's round button beside
 * it. On a wide window it stands on the left, level with the screen's title, each tab its icon
 * over its name, with Mia under them.
 */
@Composable
fun Dock(current: Tab, onSelect: (Tab) -> Unit, modifier: Modifier = Modifier) {
    val l = LocalLedger.current
    val haptics = LocalHapticFeedback.current
    val rail = LocalRail.current
    val dark = l.bg.luminance() < 0.5f
    // The site's shadow: deeper on the dark ground, a soft brown one on the light.
    val lift = Shadow(
        radius = if (dark) 30.dp else 28.dp,
        color = if (dark) Color.Black.copy(alpha = 0.45f) else Color(0x24281E14),
        spread = if (dark) (-8).dp else 0.dp,
        offset = androidx.compose.ui.unit.DpOffset(0.dp, if (dark) 10.dp else 8.dp),
    )
    // Tab names grow with the system text up to 130%: past that the pill no longer fits, and the
    // screens above already carry the large text.
    val density = LocalDensity.current
    val scale = density.fontScale
    val size = MaterialTheme.typography.labelLarge.fontSize * (minOf(scale, 1.3f) / scale)
    // A bar too narrow for the current name beside two icons (a small phone, large text) keeps its
    // icon and its pill; the name stays for screen readers (the site's container query).
    var named by remember { mutableStateOf(true) }
    val item: @Composable (Tab, Modifier) -> Unit = { tab, m ->
        val on = tab == current
        val pill by animateColorAsState(if (on) l.surface3 else Color.Transparent, tween(Motion.CHANGE_MS, easing = Motion.Standard), label = "pill")
        val ink by animateColorAsState(if (on) l.text else l.muted, tween(Motion.CHANGE_MS, easing = Motion.Standard), label = "ink")
        // Without its name, the current tab also takes a ring: the pill alone is under 3:1 on the bar.
        // On the rail too, where the current tab's pill is under 3:1 on the bar.
        val ring = if (on && (!named || rail)) Modifier.border(1.5.dp, l.muted, CircleShape) else Modifier
        // On the rail the pill is drawn, not clipped: a name grown with the text may pass its round
        // edge, as on the site, instead of being cut.
        val shaped = if (rail) {
            Modifier.background(pill, CircleShape).then(ring)
        } else Modifier.clip(CircleShape).background(pill).then(ring)
        val click = shaped
            .clickable(
                interactionSource = null,
                indication = if (rail) androidx.compose.material3.ripple(bounded = false, radius = 30.dp) else androidx.compose.material3.ripple(),
                role = Role.Tab,
            ) {
                if (!on) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                onSelect(tab)
            }
            .semantics(mergeDescendants = true) {
                selected = on
                // Only the current tab shows its name; the others say it to a screen reader.
                if ((!on || !named) && !rail) contentDescription = tab.label
            }
        val icon = @Composable {
            androidx.compose.material3.Icon(
                androidx.compose.ui.res.painterResource(tab.icon),
                contentDescription = null,
                tint = ink,
                modifier = Modifier.size(22.dp),
            )
        }
        val name = @Composable { weight: FontWeight, fontSize: androidx.compose.ui.unit.TextUnit ->
            Text(
                tab.label,
                color = ink,
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = weight, fontSize = fontSize),
                maxLines = 1,
                softWrap = false,
            )
        }
        if (rail) {
            Column(
                m.then(click).heightIn(min = 68.dp).padding(vertical = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
            ) {
                icon()
                // Grows with the text up to 108%, as the site's: past it "Faturas" nears the current
                // tab's ring where the pill rounds.
                name(FontWeight.Medium, MaterialTheme.typography.labelSmall.fontSize * (minOf(scale, 1.08f) / scale))
            }
        } else {
            Row(
                m.then(click).heightIn(min = 48.dp).widthIn(min = 48.dp).padding(horizontal = if (on && named) 14.dp else 13.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            ) {
                icon()
                if (on && named) name(FontWeight.SemiBold, size)
            }
        }
    }
    val bar = Modifier
        .dropShadow(CircleShape, lift)
        .background(l.surface, CircleShape)
        .border(1.dp, l.border, CircleShape)
    if (rail) {
        // 72 wide, as the site's rail (its 100 less 14 each side).
        Column(
            modifier.safeDrawingPadding().padding(start = 16.dp, top = 20.dp).width(72.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val shape = CircleShape
            Column(
                Modifier.fillMaxWidth().dropShadow(shape, lift).background(l.surface, shape).border(1.dp, l.border, shape)
                    .selectableGroup().padding(6.dp),
                // 8 apart, as the site's: a focused tab's ring never touches the current tab's pill.
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                DOCK_TABS.forEach { item(it, Modifier.fillMaxWidth()) }
            }
            MiaTab(current.miaTopic, Modifier.dropShadow(CircleShape, lift))
        }
    } else {
        // What scrolls under the bar fades out before it, so the bar never sits on a cut line, and
        // from the bar's top down the page's ground hides what is under it. The fade and the ground
        // take a press and do nothing, so nothing half hidden there can be pressed; a drag that
        // starts on them still scrolls the list (DockScroll), as on the site.
        val ground = l.bg
        val drag = androidx.compose.foundation.gestures.rememberScrollableState { d -> DockScroll.list?.dispatchRawDelta(d) ?: 0f }
        Column(
            modifier.fillMaxWidth().pointerInput(Unit) { detectTapGestures {} }
                .scrollable(drag, androidx.compose.foundation.gestures.Orientation.Vertical, reverseDirection = true),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(Modifier.fillMaxWidth().height(32.dp).background(Brush.verticalGradient(listOf(Color.Transparent, ground))))
            Row(
                Modifier.fillMaxWidth().background(ground)
                    .navigationBarsPadding().padding(start = 16.dp, end = 16.dp, bottom = 16.dp).wrapContentWidth()
                    .widthIn(max = 416.dp).fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    Modifier.weight(1f)
                        .onSizeChanged { px ->
                            // Two icon tabs (48 each), the named one and the pill's edges, with the
                            // name at its size (capped at 130%).
                            named = px.width >= with(density) { (200.dp + 40.dp * minOf(scale, 1.3f)).toPx() }
                        }
                        .then(bar).selectableGroup().heightIn(min = 62.dp).padding(7.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    DOCK_TABS.forEach { item(it, Modifier) }
                }
                MiaTab(current.miaTopic, Modifier.dropShadow(CircleShape, lift))
            }
        }
    }
}

/** One list line: an avatar, the name with the value on its right, and the detail below. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ListRow(
    name: String,
    value: String,
    modifier: Modifier = Modifier,
    avatar: String? = null,
    /** An icon in the avatar instead of its letters. */
    avatarIcon: Int? = null,
    /** A line's category icon (Categories.kt); wins over avatarIcon. */
    avatarVector: androidx.compose.ui.graphics.vector.ImageVector? = null,
    /** A card's name: when it names a known bank, the avatar is that bank's mark. */
    card: String? = null,
    /** A person, not a card or a store: the one round avatar, as on the site (.avatar.person). */
    person: Boolean = false,
    meta: String? = null,
    valueColor: Color = LocalLedger.current.text,
    accent: Boolean = false,
    chips: @Composable () -> Unit = {},
    /** Chips right after the name, wrapping under it when they don't fit (the site's subscriptions). */
    inlineChips: Boolean = false,
    below: @Composable () -> Unit = {},
    /** A line that opens: a chevron after the value, turning as it opens (as on the site). */
    open: Boolean? = null,
    /** A line that opens a page or a sheet of its own: a chevron pointing on, after the value. */
    next: Boolean = false,
    /** The name's style: a sheet's item takes the answer size (headlineSmall). */
    nameStyle: androidx.compose.ui.text.TextStyle = androidx.compose.ui.text.TextStyle.Default,
) {
    val l = LocalLedger.current
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
        val bank = card?.let(::institutionOf)
        if (bank != null) {
            Box(Modifier.size(36.dp).background(Color(bank.bg), androidx.compose.foundation.shape.RoundedCornerShape(Radii.icon)), contentAlignment = Alignment.Center) {
                androidx.compose.material3.Icon(androidx.compose.ui.res.painterResource(bank.mark), contentDescription = null, tint = Color(bank.fg), modifier = Modifier.size(22.dp))
            }
            Spacer(Modifier.width(12.dp))
        } else avatar?.let {
            Box(
                Modifier.size(36.dp).background(
                    l.surface2,
                    if (person) CircleShape else androidx.compose.foundation.shape.RoundedCornerShape(Radii.icon),
                ),
                contentAlignment = Alignment.Center,
            ) {
                if (avatarVector != null) {
                    androidx.compose.material3.Icon(avatarVector, contentDescription = null, tint = if (accent) l.accent else l.muted, modifier = Modifier.size(18.dp))
                } else if (avatarIcon != null) {
                    androidx.compose.material3.Icon(androidx.compose.ui.res.painterResource(avatarIcon), contentDescription = null, tint = if (accent) l.accent else l.muted, modifier = Modifier.size(18.dp))
                } else Text(it, color = if (accent) l.accent else l.muted, style = MaterialTheme.typography.labelMedium)
            }
            Spacer(Modifier.width(12.dp))
        }
        // The value shares only the name's line; chips and bars below get the full width, so they
        // don't clip on a small phone with large text.
        Column(Modifier.weight(1f).padding(top = if (avatar != null || bank != null) 6.dp else 0.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                // Two lines before cutting: "Financiamento Carro 07/48" fits on a small phone.
                if (inlineChips) FlowRow(
                    Modifier.weight(1f),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(name, maxLines = 2, overflow = TextOverflow.Ellipsis, style = LocalTextStyle.current.merge(nameStyle))
                    chips()
                } else Text(name, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f), style = LocalTextStyle.current.merge(nameStyle))
                Spacer(Modifier.width(12.dp))
                Text(value, color = valueColor, textAlign = TextAlign.End)
                if (open != null) {
                    Spacer(Modifier.width(4.dp))
                    Disclosure(open, l.faint, Modifier.padding(top = 5.dp))
                }
                if (next) {
                    Spacer(Modifier.width(4.dp))
                    androidx.compose.material3.Icon(
                        androidx.compose.ui.res.painterResource(R.drawable.ic_chevron_right),
                        contentDescription = null,
                        tint = l.faint,
                        modifier = Modifier.padding(top = 3.dp).size(14.dp),
                    )
                }
            }
            // Chips get their own line: beside the name they squeezed it out on narrow phones,
            // and they wrap instead of clipping when two don't fit.
            if (!inlineChips) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) { chips() }
            meta?.let { Text(it, color = l.faint, style = MaterialTheme.typography.labelMedium) }
            below()
        }
    }
}

/** Two letters for a card's avatar: "Mercado Pago" → "MP", "Amazon" → "AM". */
fun monogram(name: String): String {
    val words = name.split(Regex("\\s+")).filter { it.isNotEmpty() }
    val letters = if (words.size > 1) "${words[0][0]}${words[1][0]}" else name.take(2)
    return letters.uppercase()
}

/** A thin bar, display only: `share` comes from the API's numbers, already a fraction. */
@Composable
fun Meter(share: Float, modifier: Modifier = Modifier, color: Color = LocalLedger.current.muted, height: Dp = 4.dp) {
    val l = LocalLedger.current
    val shape = RoundedCornerShape(height / 2)
    Box(modifier.fillMaxWidth().height(height).background(l.surface2, shape)) {
        Box(Modifier.fillMaxWidth(share.coerceIn(0f, 1f)).height(height).background(color, shape))
    }
}

data class Bar(
    val key: String,
    val label: String,
    val value: Long,
    val description: String,
    /** The picked column, drawn in ink: green keeps meaning "good", never just "selected" (as on the site). */
    val picked: Boolean = false,
    val faint: Boolean = false,
    /** What it is made of, from the bottom up, each in its own colour (the month's bills by bank). */
    val parts: List<BarPart> = emptyList(),
)

data class BarPart(val amount: Long, val color: Color)

/**
 * Columns from a zero line, scaled to the largest absolute value, like the site's Columns. Display
 * only: the values come from the API, this turns them into heights. Tap a column to pick it.
 */
@Composable
fun Columns(
    items: List<Bar>,
    onSelect: (String) -> Unit,
    guide: Long? = null,
    modifier: Modifier = Modifier,
    height: Dp = 96.dp,
    /** Faturas' months (the site's `.bill-columns`): wide bars split by bank, the months ahead dashed. */
    bills: Boolean = false,
    /** Mês's year (the site's `.year-bars`): thick round bars, coral below zero on a card. */
    thick: Boolean = false,
    /** What the columns are, for TalkBack: said once, as a finger enters them. */
    description: String? = null,
) {
    val l = LocalLedger.current
    val top = maxOf(0L, items.maxOfOrNull { it.value } ?: 0L, guide ?: 0L)
    val bottom = minOf(0L, items.minOfOrNull { it.value } ?: 0L)
    val span = (top - bottom).coerceAtLeast(1L).toFloat()
    val haptics = LocalHapticFeedback.current
    val pick = rememberUpdatedState { n: Int ->
        items.getOrNull(n)?.takeIf { !it.picked }?.let {
            haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
            onSelect(it.key)
        }
    }
    Column(
        modifier.fillMaxWidth().then(if (description != null) Modifier.selectableGroup().semantics { contentDescription = description } else Modifier),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.fillMaxWidth().height(height)) {
            // Each column's whole slot is its target, with no gaps, and a finger can slide across
            // them to read one after another.
            Row(
                Modifier.fillMaxSize().pointerInput(items.size) {
                    detectHorizontalDragGestures { change, _ ->
                        pick.value((change.position.x / size.width * items.size).toInt().coerceIn(0, items.size - 1))
                    }
                },
            ) {
                items.forEachIndexed { n, c ->
                    val color = when {
                        // In the top everything is white: the bar hanging from the line says it.
                        thick && c.value < 0 && l.past == Color.Unspecified -> l.neg
                        c.picked -> l.text
                        c.faint -> l.faint
                        else -> l.borderInput
                    }
                    Canvas(
                        Modifier.weight(1f).fillMaxSize()
                            .clickable(role = Role.Button) { pick.value(n) }
                            .semantics { contentDescription = c.description; selected = c.picked },
                    ) {
                        // A thick bar is never shorter than it is wide, so the zero line leaves it room.
                        val least = 14.dp.toPx()
                        val zero = (size.height * (top / span)).let {
                            if (!thick) it
                            else it.coerceIn(if (items.any { x -> x.value >= 0 }) least else 0f, size.height - if (bottom < 0) least else 0f)
                        }
                        val h = if (c.value >= 0) zero * (c.value / top.coerceAtLeast(1L).toFloat())
                        else (size.height - zero) * (c.value / bottom.coerceAtMost(-1L).toFloat())
                        // A thin pill centred in its slot, as the site's `.columns .bar` (10px, round).
                        val w = (if (bills) 20.dp else if (thick) 14.dp else 10.dp).toPx().coerceAtMost(size.width)
                        val bar = h.coerceAtLeast((if (thick) 14.dp else if (bills && c.faint) 10.dp else 2.dp).toPx())
                        val round = if (bills) 7.dp.toPx() else w / 2
                        if (c.parts.isNotEmpty()) {
                            val left = (size.width - w) / 2
                            val clip = Path().apply {
                                addRoundRect(androidx.compose.ui.geometry.RoundRect(left, zero - bar, left + w, zero, androidx.compose.ui.geometry.CornerRadius(round, round)))
                            }
                            // Each bank's share, a sliver of the panel between two so they never run together.
                            val gap = 1.5.dp.toPx()
                            val whole = c.parts.sumOf { it.amount }.coerceAtLeast(1L).toFloat()
                            val room = (bar - gap * (c.parts.size - 1)).coerceAtLeast(0f)
                            clipPath(clip) {
                                var y = zero
                                c.parts.forEach { p ->
                                    val part = (room * p.amount / whole).coerceAtLeast(1.dp.toPx())
                                    drawRect(p.color, Offset(left, y - part), androidx.compose.ui.geometry.Size(w, part))
                                    y -= part + gap
                                }
                            }
                            return@Canvas
                        }
                        // A forecast month is an outline, told apart by shape, not by a pale fill (as on the site).
                        // Picked, it stays an outline, only darker and thicker: still just what the sheet has.
                        val line = (if (c.picked && thick) 2.5.dp else if (c.picked && !bills) 2.dp else 1.5.dp).toPx()
                        val inset = if (c.faint) line / 2 else 0f
                        drawRoundRect(
                            color,
                            topLeft = Offset((size.width - w) / 2 + inset, (if (c.value >= 0) zero - bar else zero) + inset),
                            size = androidx.compose.ui.geometry.Size(w - inset * 2, (bar - inset * 2).coerceAtLeast(0f)),
                            cornerRadius = androidx.compose.ui.geometry.CornerRadius(round, round),
                            style = if (inset > 0f) Stroke(width = line, pathEffect = if (bills) PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 3.dp.toPx())) else null) else androidx.compose.ui.graphics.drawscope.Fill,
                        )
                    }
                }
            }
            guide?.let { g ->
                Canvas(Modifier.fillMaxSize()) {
                    val y = size.height * ((top - g) / span)
                    drawLine(
                        l.muted,
                        Offset(0f, y),
                        Offset(size.width, y),
                        strokeWidth = 2f,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f)),
                    )
                }
            }
        }
        // Capped by the screen, so eight months of large text stay apart (the site's min(0.75rem, 4.8vw)).
        val label = if (bills) {
            val window = androidx.compose.ui.platform.LocalWindowInfo.current.containerSize.width
            with(LocalDensity.current) { MaterialTheme.typography.labelMedium.copy(fontSize = minOf(12.sp.toPx(), window * 0.048f).toSp()) }
        } else MaterialTheme.typography.labelMedium
        Row(Modifier.fillMaxWidth()) {
            items.forEachIndexed { n, c ->
                Text(
                    c.label,
                    color = if (c.picked) l.text else l.faint,
                    fontWeight = if ((bills || thick) && c.picked) FontWeight.SemiBold else null,
                    style = label,
                    textAlign = TextAlign.Center,
                    // One line always: a label split in two reads as two words.
                    maxLines = 1,
                    softWrap = false,
                    // The label belongs to its column: tapping it picks the same month.
                    modifier = Modifier.weight(1f).clearAndSetSemantics {}.clickable { pick.value(n) },
                )
            }
        }
    }
}

/** A save that did not go through, said where it was tried (the site's `.setting-error`). */
@Composable
fun SaveFailed() {
    Text(
        "Não salvou. Tente de novo.",
        color = LocalLedger.current.neg,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.padding(vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** A small text action, like the site's text links. */
@Composable
fun TextAction(
    text: String,
    onClick: () -> Unit,
    color: Color = LocalLedger.current.muted,
    open: Boolean? = null,
    enabled: Boolean = true,
    style: androidx.compose.ui.text.TextStyle = MaterialTheme.typography.labelLarge,
    modifier: Modifier = Modifier,
) {
    // A finger-sized target around a short line of text; a disclosure says whether it is open.
    Row(
        modifier
            // Read as a button, as the site's <button> and <summary> are.
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics { if (open != null) stateDescription = if (open) "Aberto" else "Fechado" }
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // A trailing "›" is drawn, never read aloud (the site hides it the same way).
        val arrow = text.endsWith(" ›")
        // A quiet underline under each line says it is a link, as on the site; a disclosure has its chevron.
        if (open != null) Text(text.removeSuffix(" ›"), color = color, style = style)
        else RuledText(text.removeSuffix(" ›"), color, style)
        if (arrow) Text("›", Modifier.clearAndSetSemantics {}, color = color, style = style)
        // A disclosure points down when closed and turns up as it opens, as on the site.
        if (open != null) Disclosure(open, color)
    }
}

/**
 * The words of a text action with its quiet underline, one rule under each line, as the site's
 * text links: for actions whose row is drawn by hand (Atualizar, Entrar, Desligar, Sair, Adicionar).
 */
@Composable
fun RuledText(text: String, color: Color, style: androidx.compose.ui.text.TextStyle, modifier: Modifier = Modifier) {
    val rule = LocalLedger.current.borderInput
    var layout by remember { mutableStateOf<androidx.compose.ui.text.TextLayoutResult?>(null) }
    Text(
        text,
        color = color,
        style = style,
        onTextLayout = { layout = it },
        modifier = modifier.drawBehind {
            val t = layout ?: return@drawBehind
            for (i in 0 until t.lineCount) {
                val y = t.getLineBaseline(i) + 3.dp.toPx()
                drawLine(rule, Offset(t.getLineLeft(i), y), Offset(t.getLineRight(i), y), 1.dp.toPx())
            }
        },
    )
}

/** A disclosure's chevron: points down when closed and turns up as it opens, as on the site. */
@Composable
fun Disclosure(open: Boolean, color: Color, modifier: Modifier = Modifier) {
    val turn by animateFloatAsState(if (open) 180f else 0f, tween(180, easing = Motion.Settle), label = "chevron")
    // The site's IconChevron: a 24-unit box drawn at 16, the path m9 6 6 6-6 6 turned down, stroke 1.75.
    Canvas(modifier.size(16.dp).graphicsLayer { rotationZ = turn }) {
        val u = size.width / 24f
        val path = Path().apply {
            moveTo(6 * u, 9 * u)
            lineTo(12 * u, 15 * u)
            lineTo(18 * u, 9 * u)
        }
        drawPath(path, color, style = Stroke(width = 1.75f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/**
 * "Esconder valores" in every screen's head, as in the site's: every amount reads R$ •••• until
 * it is tapped again, here and on the widget. A setting of this phone (security/Privacy).
 */
@Composable
fun HideValues() {
    val context = androidx.compose.ui.platform.LocalContext.current
    val hidden = Format.hidden
    Box(
        Modifier
            .heightIn(min = 48.dp)
            .widthIn(min = 48.dp)
            .clip(CircleShape)
            // A button named by what a tap does now, the words it shows on a wide window, as the
            // site's (WCAG 2.5.3: the name a screen reader or Voice Access uses is the one seen).
            .clickable(role = Role.Button) { dev.johnlaff.neko.security.Privacy.toggle(context) }
            .semantics { contentDescription = if (hidden) "Mostrar valores" else "Esconder valores" },
        contentAlignment = Alignment.Center,
    ) {
        HeadTile(painterResource(if (hidden) R.drawable.ic_eye_off else R.drawable.ic_eye), if (hidden) "Mostrar valores" else "Esconder valores")
    }
}
