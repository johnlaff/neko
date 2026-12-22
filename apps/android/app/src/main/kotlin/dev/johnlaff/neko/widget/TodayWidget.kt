package dev.johnlaff.neko.widget

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import dev.johnlaff.neko.MainActivity
import dev.johnlaff.neko.NekoApp
import dev.johnlaff.neko.R
import dev.johnlaff.neko.data.TodayView
import dev.johnlaff.neko.security.Privacy
import dev.johnlaff.neko.shortcuts.PARA_LANCAR
import dev.johnlaff.neko.ui.BarParts
import dev.johnlaff.neko.ui.Format
import dev.johnlaff.neko.ui.HeroState
import dev.johnlaff.neko.ui.answerOf
import dev.johnlaff.neko.ui.barOf
import dev.johnlaff.neko.ui.barWidths
import dev.johnlaff.neko.ui.toLaunch

/** What the widgets say, decided apart from drawing so it can be tested. */
internal data class WidgetText(
    /** The ground's colour, as Hoje's top. */
    val state: HeroState,
    /** "Ainda cabem no teto", as on Hoje, and in a word for the small one: "Cabem". */
    val caption: String,
    val short: String,
    /** "R$ 1.900,00", and whole for the small one: "R$ 1.900". */
    val figure: String,
    val round: String,
    /** "24% usado". */
    val used: String? = null,
    /** After it: the days left, or what the amber means. */
    val also: String? = null,
    /** The state in words where there is no room for more: only when the colour alone would say it. */
    val cue: String? = null,
    /** "lido 5 out", when the figure is not from today's reading. */
    val read: String? = null,
    val bar: BarParts? = null,
    /** "6 para lançar"; null when nothing waits. */
    val toLaunch: String? = null,
)

/** The state's colour in a few words, where Hoje's box or its percent says it: amber never speaks alone. */
private const val AHEAD_OF_DIARIO = "acima do previsto"
private const val AHEAD_OF_PACE = "acima do ritmo"

/** Before the day of a reading that is not today's. */
private const val READ = "lido "

/** [today] is the phone's day: a copy read before it never counts the days as if it were now. */
internal fun widgetText(v: TodayView?, today: String): WidgetText {
    if (v == null) return WidgetText(HeroState.Neutral, "Neko", "Neko", "Entrar", "Entrar", also = "Toque para abrir")
    val waiting = toLaunch(v).takeIf { it > 0 }?.let { "$it para lançar" }
    val cs = v.canSpend ?: return WidgetText(
        HeroState.Neutral, "Nenhum cartão na planilha", "Neko", "Sem teto", "Sem teto", also = "Toque para abrir", toLaunch = waiting,
    )
    // The month (or the card's cycle) this copy speaks of is over: its figure would be a wrong one.
    if (cs.closing < today) return WidgetText(
        HeroState.Neutral, if (cs.mode == "cycle") "O ciclo fechou" else "O mês virou", if (cs.mode == "cycle") "Ciclo fechou" else "Mês virou", "Abra o Neko", "Abra o Neko",
        also = "Última leitura: ${Format.shortDate(v.today)}",
    )
    val a = answerOf(cs)
    val kept = v.today != today
    return WidgetText(
        state = a.tone,
        caption = a.title,
        short = if (a.over) "Passou" else "Cabem",
        figure = Format.money(a.amount),
        round = Format.wholeMoney(a.amount, up = a.over),
        used = a.used,
        also = when {
            a.ahead -> if (cs.mode == "month") AHEAD_OF_DIARIO else AHEAD_OF_PACE
            // The days left are that day's, not today's.
            kept -> null
            // daysLeft counts today, and today is still his to spend: 1 is the last day.
            cs.daysLeft <= 1 -> if (cs.mode == "cycle") "fecha hoje" else "último dia"
            cs.daysLeft == 2 -> "falta 1 dia"
            else -> "faltam ${Format.days(cs.daysLeft - 1)}"
        },
        cue = when {
            a.ahead -> if (cs.mode == "month") AHEAD_OF_DIARIO else AHEAD_OF_PACE
            a.tone == HeroState.Attention -> a.used
            else -> null
        },
        read = if (kept) READ + Format.shortDate(v.today) else null,
        bar = barOf(cs),
        toLaunch = waiting,
    )
}

/** Invented numbers for the picker, never the owner's: anyone can browse widgets on the phone. */
internal val PREVIEW = WidgetText(
    HeroState.Good, "Ainda cabem no teto", "Cabem", "R$\u00A01.900,00", "R$\u00A01.900",
    "24% usado", "faltam 26 dias", bar = BarParts(250_000, 45_000, 15_000, false), toLaunch = "6 para lançar",
)

/** The widest a widget may be and still be the small one, and the shortest with room for more than a line and a figure. */
private val LARGE_FROM = 220.dp
private val TALL_FROM = 100.dp

/** The least the words may shrink to: 12 of their 13 (DESIGN.md's smallest text). Under it a part goes instead. */
private const val READABLE = 0.92f

/** Over and under the large one's words when the bar is gone. */
private val TIGHT = 10.dp

/**
 * How much still fits, on the home screen, as Hoje's top: the ground in the colour of the month's
 * state and everything white on it. Four cells wide, the figure, the bar, how much is used and what
 * waits in Para lançar; two cells wide, the figure alone; in one row (the first widget's size, still
 * on phones), what fits in it. A tap opens Hoje; the count opens Para lançar.
 */
class TodayWidget : GlanceAppWidget() {
    // The bar is drawn in dp, so the widget is composed at the very size the launcher gives it.
    override val sizeMode = SizeMode.Exact
    override val previewSizeMode = SizeMode.Responsive(setOf(DpSize(160.dp, 160.dp), DpSize(350.dp, 160.dp)))

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        // "Esconder valores" covers the home screen too: the amounts read R$ •••• there as well.
        Privacy.load(context)
        val app = context.applicationContext as NekoApp
        provideContent {
            // Glance keeps this alive for a while: a reading that lands meanwhile is read here again.
            val reading by WidgetRefresh.readings.collectAsState()
            val view = remember(reading) { app.today.cachedNow() }
            Content(widgetText(view, Format.today()))
        }
    }

    /** The widget picker's picture (Android 15+): the real look with an invented figure. */
    override suspend fun providePreview(context: Context, widgetCategory: Int) {
        provideContent { Content(PREVIEW) }
    }

    @Composable
    internal fun Content(t: WidgetText) {
        val size = LocalSize.current
        val large = size.width >= LARGE_FROM
        val tall = size.height >= TALL_FROM
        val phone = LocalContext.current.resources.configuration.fontScale
        val whole = if (large && tall) largeWords(t, size, phone) else null
        val row = if (whole != null || (tall && !large)) null else rowWords(t, size, large, phone)
        Box(
            GlanceModifier
                .fillMaxSize()
                // Marks the background so the launcher opens the app from the widget's shape.
                .appWidgetBackground()
                // A colour whose words found no room says nothing: the ground goes neutral.
                .background(ImageProvider(ground(if (row?.mute == true) HeroState.Neutral else t.state)), ContentScale.FillBounds)
                .cornerRadius(28.dp)
                .clickable(actionStartActivity<MainActivity>())
                // Read as one sentence; the count is a button of its own.
                .semantics { contentDescription = listOfNotNull("${t.caption} ${if (large) t.figure else t.round}", t.used, t.also, t.read).joinToString(", ") },
        ) {
            when {
                row != null -> Row(row)
                whole != null -> Large(t, whole)
                else -> Small(t, size)
            }
            // Over the words, so the thumb has 48 to find; not where one row leaves no room for two targets.
            if (whole?.toLaunch != null) {
                val toQueue = Intent(LocalContext.current, MainActivity::class.java).setAction(PARA_LANCAR)
                Box(GlanceModifier.fillMaxSize(), contentAlignment = Alignment.BottomEnd) {
                    Spacer(
                        GlanceModifier.size(140.dp, 52.dp)
                            .clickable(androidx.glance.appwidget.action.actionStartActivity(toQueue))
                            .semantics { contentDescription = "${whole.toLaunch}, abrir" },
                    )
                }
            }
        }
    }

    /** The large one, as [largeWords] laid it out. */
    @Composable
    private fun Large(t: WidgetText, w: LargeWords) {
        val text = w.text
        Column(GlanceModifier.fillMaxSize().padding(horizontal = w.side, vertical = w.pad)) {
            Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(w.caption, GlanceModifier.defaultWeight(), style = soft(text.fit(w.caption, 14f, w.inner - BESIDE_MARK)), maxLines = 1)
                Image(ImageProvider(R.drawable.widget_mark), null, GlanceModifier.size(26.dp, 17.dp))
            }
            Spacer(GlanceModifier.defaultWeight())
            Text(t.figure, style = strong(text.fit(t.figure, 36f, w.inner)), maxLines = 1)
            Spacer(GlanceModifier.defaultWeight())
            t.bar?.takeIf { w.bar }?.let {
                Bar(it, t.state, w.inner)
                Spacer(GlanceModifier.defaultWeight())
            }
            Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(w.foot, GlanceModifier.defaultWeight(), style = soft(text.fit(w.foot, 13f, w.room)), maxLines = 1)
                w.toLaunch?.let { Text(it, style = strong(text(13f)), maxLines = 1) }
            }
        }
    }

    @Composable
    private fun Small(t: WidgetText, size: DpSize) {
        val pad = if (size.width < 130.dp) 12.dp else 16.dp
        val inner = size.width - pad * 2
        val under = t.cue ?: t.read
        val lines = 16f + 31f + if (under != null) 16f else 0f
        // The mark gives its room to the words on a widget one short row tall.
        val marked = Scale(size, pad, lines, fixed = 18f + 4f)
        val mark = marked.most >= READABLE
        val text = if (mark) marked else Scale(size, pad, lines, fixed = 0f)
        Column(GlanceModifier.fillMaxSize().padding(pad)) {
            if (mark) Image(ImageProvider(R.drawable.widget_mark), null, GlanceModifier.size(28.dp, 18.dp))
            Spacer(GlanceModifier.defaultWeight())
            // What the colour means keeps the line under the figure; the day of the reading goes over it.
            val over = if (t.cue != null && t.read != null) dated(t, t.read, text, 13f, inner) else t.short
            Text(over, style = soft(text.fit(over, 13f, inner)), maxLines = 1)
            Text(t.round, style = strong(text.fit(t.round, 26f, inner)), maxLines = 1)
            under?.let { Text(it, style = soft(text.fit(it, 13f, inner)), maxLines = 1) }
        }
    }

    /** One launcher row, as [rowWords] laid it out. */
    @Composable
    private fun Row(w: RowWords) {
        val (text, room) = w.text to w.room
        Row(GlanceModifier.fillMaxSize().padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(GlanceModifier.defaultWeight()) {
                Text(w.caption, style = soft(text.fit(w.caption, 12f, room)), maxLines = 1)
                Text(w.figure, style = strong(text.fit(w.figure, 22f, room)), maxLines = 1)
                w.under?.let { Text(it, style = soft(text.fit(it, 12f, room)), maxLines = 1) }
            }
            if (w.beside.isNotEmpty()) Column(horizontalAlignment = Alignment.End) {
                w.beside.forEach { Text(it, style = if (it == w.toLaunch) strong(text(12f)) else soft(text(12f)), maxLines = 1) }
            }
        }
    }

    /** Hoje's bar in dp: two rounded parts on a quiet track. */
    @Composable
    private fun Bar(b: BarParts, state: HeroState, width: Dp) {
        fun share(n: Long) = if (b.of > 0) n.coerceIn(0L, b.of).toFloat() / b.of else 0f
        val (one, two) = barWidths(share(b.first), share(b.second), width.value, 6f, 3f)
        val second = when {
            !b.past -> R.drawable.widget_bar_second
            state == HeroState.Negative -> R.drawable.widget_bar_past_negative
            else -> R.drawable.widget_bar_past_attention
        }
        Box(GlanceModifier.fillMaxWidth().height(10.dp).background(ImageProvider(R.drawable.widget_bar_track), ContentScale.FillBounds)) {
            Row(GlanceModifier.height(10.dp)) {
                if (one > 0) Part(R.drawable.widget_bar_first, one)
                if (one > 0 && two > 0) Spacer(GlanceModifier.width(3.dp))
                if (two > 0) Part(second, two)
            }
        }
    }

    @Composable
    private fun Part(drawable: Int, width: Float) =
        Image(ImageProvider(drawable), null, GlanceModifier.size(width.dp, 10.dp), ContentScale.FillBounds)

    private fun ground(state: HeroState) = when (state) {
        HeroState.Good -> R.drawable.widget_ground_good
        HeroState.Attention -> R.drawable.widget_ground_attention
        HeroState.Negative -> R.drawable.widget_ground_negative
        HeroState.Neutral -> R.drawable.widget_ground_neutral
    }

    // The phone's own font: a widget cannot carry Geist.
    private fun soft(size: TextUnit) = TextStyle(color = ColorProvider(Color.White.copy(alpha = 0.92f)), fontSize = size)
    private fun strong(size: TextUnit) = TextStyle(color = ColorProvider(Color.White), fontSize = size, fontWeight = FontWeight.Bold)
}

/** What the large one says and where: the caption's and the footer's words, and whether the bar and the count have room. */
private class LargeWords(
    val caption: String,
    val foot: String,
    val toLaunch: String?,
    val bar: Boolean,
    val text: Scale,
    val side: Dp,
    val pad: Dp,
    val inner: Dp,
    /** The footer's width beside the count. */
    val room: Dp,
)

/** The mark in the large one's corner, with the gap before it. */
private val BESIDE_MARK = 32.dp

/**
 * The large one's three lines, with the bar when it leaves the words their size ([READABLE]); null when
 * the phone's larger text asks for more than this height gives them: then one row. The count of Para
 * lançar goes before the words beside it shrink, a caption too long gives way to its one word, and
 * the day of the reading goes up to the caption when the line under has no room for it.
 */
private fun largeWords(t: WidgetText, size: DpSize, phone: Float): LargeWords? {
    // Lines at their own height: the caption, the figure and the footer; then the bar and three gaps.
    val lines = 17f + 43f + 17f
    val low = size.height < 150.dp
    val barred = scaleOf(phone, size, if (low) 14.dp else 18.dp, lines, fixed = 10f + 3 * 6f)
    val bar = barred.most >= READABLE
    val text = if (bar) barred else scaleOf(phone, size, TIGHT, lines, fixed = 2 * 3f)
    if (!bar && text.most < minOf(phone, 1.15f) * 0.95f) return null
    val side = if (low) 16.dp else 18.dp
    val inner = size.width - side * 2
    val beside = inner - (t.toLaunch?.let { text.wide(it, 13f) + 12.dp } ?: 0.dp)
    val counted = text.wide(footer(t, beside, text), 13f) * READABLE <= beside
    val room = if (counted) beside else inner
    val foot = footer(t, room, text)
    val caption = when {
        t.read != null && t.read !in foot -> dated(t, t.read, text, 14f, inner - BESIDE_MARK)
        text.wide(t.caption, 14f) <= inner - BESIDE_MARK -> t.caption
        else -> t.short
    }
    return LargeWords(caption, foot, t.toLaunch.takeIf { counted }, bar, text, side, if (!bar) TIGHT else if (low) 14.dp else 18.dp, inner, room)
}

/** All it can say where it fits; else what the colour means and the day it was read, before how much is used. */
private fun footer(t: WidgetText, room: Dp, text: Scale): String {
    val tries = listOf(listOf(t.used, t.also, t.read), listOf(t.cue, t.read)).map { it.filterNotNull().joinToString(" · ") }
    return tries.firstOrNull { it.isNotEmpty() && text.wide(it, 13f) <= room } ?: t.cue ?: t.read ?: t.used ?: t.also.orEmpty()
}

/** What one launcher row says and where; [mute] when the state's words found no room, so its colour is not used. */
private class RowWords(
    val caption: String,
    val figure: String,
    val under: String?,
    val beside: List<String>,
    val toLaunch: String?,
    val mute: Boolean,
    val text: Scale,
    val room: Dp,
)

/**
 * One launcher row: the caption over the figure and, with room beside them, what the amber means, the
 * day of an older reading, what waits and how much is used. With no room beside, the amber's words go
 * under the figure if the row is tall enough to read them, and the day goes under it or over it. The
 * figure keeps its size, and never stands without the day it is from.
 */
private fun rowWords(t: WidgetText, size: DpSize, large: Boolean, phone: Float): RowWords {
    val inner = size.width - 28.dp
    val figure = if (large) t.figure else t.round
    val must = listOfNotNull(t.cue, t.read)
    val two = scaleOf(phone, size, 6.dp, 16f + 27f, fixed = 0f)
    val three = scaleOf(phone, size, 6.dp, 16f + 27f + 16f, fixed = 0f)
    val tries = when (must.size) {
        0 -> listOf(listOfNotNull(t.used, t.toLaunch), listOfNotNull(t.toLaunch ?: t.used))
        1 -> listOf(must + listOfNotNull(t.toLaunch), must)
        else -> listOf(must, must.take(1), must.drop(1))
    }
    val beside = tries.takeIf { large }.orEmpty()
        .firstOrNull { it.isNotEmpty() && two.wide(figure, 22f) + 12.dp + two.widest(it, 12f) <= inner }.orEmpty()
    val left = must - beside.toSet()
    val under = left.firstOrNull()?.takeIf { three.most >= READABLE }
    val text = if (under == null) two else three
    val room = inner - if (beside.isEmpty()) 0.dp else text.widest(beside, 12f) + 12.dp
    val caption = when {
        t.read != null && t.read in left && t.read != under -> dated(t, t.read, text, 12f, room)
        large && text.wide(t.caption, 12f) <= room -> t.caption
        else -> t.short
    }
    return RowWords(caption, figure, under, beside, t.toLaunch, mute = t.cue != null && t.cue in left && t.cue != under, text, room)
}

/** "Cabem · lido 5 out", or "Cabem · 5 out" in less room: the day of the reading beside the figure's name. */
private fun dated(t: WidgetText, read: String, text: Scale, size: Float, room: Dp): String {
    val whole = "${t.short} · $read"
    return if (text.wide(whole, size) <= room) whole else "${t.short} · ${read.removePrefix(READ)}"
}

/**
 * The text follows the phone's size as far as the widget's height lets it, and an amount is never cut:
 * it shrinks to the width there is. A widget cannot measure text, so widths are the font's own, by
 * character, a little over.
 */
private class Scale(val phone: Float, val most: Float) {
    /** A size on the board, as `sp` that the phone will not take past [most]. */
    operator fun invoke(size: Float): TextUnit = (size * minOf(phone, most) / phone).sp

    fun wide(text: String, size: Float): Dp = (em(text) * size * minOf(phone, most)).dp

    fun widest(texts: List<String>, size: Float): Dp = texts.maxOf { wide(it, size) }

    fun fit(text: String, size: Float, room: Dp): TextUnit = this(minOf(size, size * (room / wide(text, size))))

    private fun em(text: String) = text.sumOf {
        when (it) {
            '.', ',', '\u00A0', ' ', 'i', 'l', 'í' -> 0.29
            'm', '%', '\u2022' -> 0.9
            'r', 't', 'f' -> 0.38
            else -> 0.6
        }
    }.toFloat()
}

/** The room [lines] (at their size on the board) have in a widget this tall, once padding and [fixed] parts are out. */
@Composable
private fun Scale(size: DpSize, pad: Dp, lines: Float, fixed: Float): Scale =
    scaleOf(LocalContext.current.resources.configuration.fontScale, size, pad, lines, fixed)

private fun scaleOf(phone: Float, size: DpSize, pad: Dp, lines: Float, fixed: Float) =
    Scale(phone, ((size.height - pad * 2).value - fixed) / lines)

class TodayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayWidget()
}

/** The same widget offered two cells wide in the picker: only the figure. Either can be resized into the other. */
class TodaySmallWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayWidget()
}
