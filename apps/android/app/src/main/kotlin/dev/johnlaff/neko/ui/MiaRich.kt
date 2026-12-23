package dev.johnlaff.neko.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withAnnotation
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.Mia2Valor

/** Her text as it shows: paragraphs, lists, bold, and each R$ as checked (web/mia/Rich.tsx). */

/** A block of her text: a paragraph of lines, or a list. */
data class Mia2Block(val list: Boolean, val lines: List<String>)

/** Her text in short paragraphs and lists, nothing richer: no headings, no tables. */
fun mia2Blocks(texto: String): List<Mia2Block> {
    // A bold still being written shows plain until it closes.
    val whole = if (Regex("""\*\*""").findAll(texto).count() % 2 == 1) {
        val at = texto.lastIndexOf("**")
        texto.removeRange(at, at + 2)
    } else texto
    val out = mutableListOf<Pair<Boolean, MutableList<String>>>()
    for (raw in whole.split("\n")) {
        val line = raw.trim().replace(Regex("""^#+\s*"""), "")
        val open = out.lastOrNull()
        if (line.isEmpty()) {
            if (open != null && open.second.isNotEmpty()) out += false to mutableListOf()
            continue
        }
        val item = Regex("""^([-•*]|\d+[.)])\s+""").find(line)
        val text = if (item != null) line.substring(item.value.length) else line
        val list = item != null
        when {
            open != null && open.second.isEmpty() -> out[out.lastIndex] = list to mutableListOf(text)
            open != null && open.first == list -> open.second += text
            else -> out += list to mutableListOf(text)
        }
    }
    return out.filter { it.second.isNotEmpty() }.map { Mia2Block(it.first, it.second) }
}

private val BOLD = Regex("""\*\*(.+?)\*\*""")
/** Any amount, reais or points, while the text is still coming: plain until its values are checked. */
// Like the checked keys, it takes no space before it, so a value keeps its place when checked.
internal val LOOSE_MONEY = Regex("""(?:[−+-][\s\u00A0]?)?R\$[\s\u00A0]?[−+-]?[\s\u00A0]?[\d.,]*\d|\d(?:[\d.,]*\d)?[ \t\u00A0\u202F]+pontos?\b""")
internal const val LOOSE = "loose"

/** How one text of hers shows: at reading pace while [on], all at once otherwise. */
internal data class Pace(
    val id: String,
    val done: Boolean,
    val on: Boolean,
    val moving: SnapshotStateList<String>,
    val seen: MutableSet<String>,
)

/** Her text at reading pace (the site's usePaced): how much shows, and when each word showed. */
private class Paced(on: Boolean, length: Int) {
    var pos = if (on) 0f else length.toFloat()
    var shown by mutableIntStateOf(if (on) 0 else length)
    var now by mutableLongStateOf(0L)
    var fading by mutableStateOf(on)
    val born = HashMap<String, Long>()

    /** [text] with each word that just showed fading in, by where it starts in [text]. */
    fun fade(text: AnnotatedString, prefix: String, color: Color): AnnotatedString {
        if (!fading) return text
        val b = AnnotatedString.Builder(text)
        WORD.findAll(text.text).forEach { m ->
            val since = now - born.getOrPut("$prefix:${m.range.first}") { now }
            val a = (since / Mia2Pace.FADE_MS.toFloat()).coerceIn(0f, 1f)
            // Ease out, as the site's 250 ms ease-out.
            if (a < 1f) b.addStyle(SpanStyle(color = color.copy(alpha = 1f - (1f - a) * (1f - a))), m.range.first, m.range.last + 1)
        }
        return b.toAnnotatedString()
    }
}

private val WORD = Regex("""\S+""")

@Composable
private fun rememberPaced(texto: String, pace: Pace): Paced {
    val s = remember(pace.id) { Paced(pace.on, texto.length) }
    LaunchedEffect(texto, pace.done, pace.on) {
        if (!pace.on) {
            s.shown = texto.length
            s.fading = false
            return@LaunchedEffect
        }
        var last = 0L
        while (true) {
            val t = withFrameNanos { it }
            val dt = if (last == 0L) 1f / 60 else ((t - last) / 1e9f).coerceAtMost(0.1f)
            last = t
            s.now = t / 1_000_000
            s.pos = Mia2Pace.step(s.pos, texto.length, dt)
            s.shown = Mia2Pace.cut(texto, s.pos, pace.done)
            val youngest = s.born.values.maxOrNull() ?: 0L
            if (s.pos >= texto.length && s.now - youngest >= Mia2Pace.FADE_MS) break
        }
        if (pace.done && s.shown >= texto.length) s.fading = false
    }
    val settled = !pace.on || (pace.done && s.shown >= texto.length && !s.fading)
    LaunchedEffect(settled) {
        if (!settled) {
            if (pace.id !in pace.moving) pace.moving += pace.id
            return@LaunchedEffect
        }
        if (pace.on) pace.seen += pace.id
        pace.moving.remove(pace.id)
    }
    DisposableEffect(pace.id) { onDispose { pace.moving.remove(pace.id) } }
    return s
}

/** Her text: paragraphs and lists, the main number in bold, each value as checked. */
@Composable
internal fun Mia2Rich(p: Mia2Texto, open: (String, String?) -> Unit, stopped: Boolean = false, pace: Pace? = null) {
    val l = LocalLedger.current
    // Points say what they are after the number: hidden before the cut, so it never shows alone.
    val whole = if (Format.hidden) Format.hidePointsIn(p.texto) else p.texto
    val s = pace?.let { rememberPaced(whole, it) }
    val texto = if (s == null) whole else whole.take(s.shown)
    val style = MaterialTheme.typography.bodyLarge.copy(fontSize = 16.sp, lineHeight = 23.sp)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        mia2Blocks(texto).forEachIndexed { k, b ->
            if (b.list) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    b.lines.forEachIndexed { j, line ->
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("•", color = l.faint, style = style)
                            val text = inline(line, p.valores, open, stopped)
                            ValueText(s?.fade(text, "$k:$j", l.text) ?: text, style)
                        }
                    }
                }
            } else {
                val text = buildAnnotatedString {
                    b.lines.forEachIndexed { i, line ->
                        if (i > 0) append("\n")
                        append(inline(line, p.valores, open, stopped))
                    }
                }
                ValueText(s?.fade(text, "$k", l.text) ?: text, style)
            }
        }
    }
}

/** One line of her text with **bold** and each R$ as written: a link when checked, dotted when not. */
@Composable
private fun inline(line: String, valores: Map<String, Mia2Valor>?, open: (String, String?) -> Unit, stopped: Boolean = false): AnnotatedString {
    // No color of its own: a value fading in with its words takes theirs (the text's, l.text).
    val link = TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline))
    val money = if (valores.isNullOrEmpty()) LOOSE_MONEY else Regex(valores.keys.sortedByDescending { it.length }.joinToString("|") { Regex.escape(it) })
    return buildAnnotatedString {
        fun part(s: String, bold: Boolean) {
            val style = if (bold) SpanStyle(fontWeight = FontWeight.SemiBold) else SpanStyle()
            withStyle(style) {
                var at = 0
                // Around the checked values, any other amount hides too while values are hidden.
                money.findAll(s).forEach { m ->
                    append(Format.maskMoney(s.substring(at, m.range.first)))
                    val v = valores?.get(m.value)
                    // An amount never breaks from its R$; hidden, it reads as every hidden amount does.
                    val shown = if (Format.hidden) Format.HIDDEN_MONEY else m.value.replace(' ', '\u00A0')
                    when {
                        // A stopped answer's values were never checked: dotted like any loose value.
                        v == null -> if (stopped) withAnnotation(LOOSE, m.value) { append(shown) } else append(shown)
                        !v.conferido -> withAnnotation(LOOSE, m.value) { append(shown) }
                        v.tela == "faturas" || v.tela == "mes" ->
                            withLink(LinkAnnotation.Clickable(m.value, link) { open(v.tela, v.mes) }) { append(shown) }
                        else -> append(shown)
                    }
                    at = m.range.last + 1
                }
                append(Format.maskMoney(s.substring(at)))
            }
        }
        var at = 0
        BOLD.findAll(line).forEach { m ->
            part(line.substring(at, m.range.first), false)
            part(m.groupValues[1], true)
            at = m.range.last + 1
        }
        part(line.substring(at), false)
    }
}

/** Text whose unchecked values get a dotted amber underline, drawn under each line they run on. */
@Composable
internal fun ValueText(text: AnnotatedString, style: TextStyle) {
    val l = LocalLedger.current
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    val loose = text.getStringAnnotations(LOOSE, 0, text.length)
    Text(
        text,
        color = l.text,
        style = style,
        onTextLayout = { layout = it },
        modifier = if (loose.isEmpty()) Modifier else Modifier.drawBehind {
            val lay = layout ?: return@drawBehind
            val dots = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 2.dp.toPx()))
            loose.forEach { a ->
                var from = a.start
                while (from < a.end) {
                    val row = lay.getLineForOffset(from)
                    val to = minOf(a.end, lay.getLineEnd(row, visibleEnd = true))
                    if (to <= from) break
                    val y = lay.getLineBaseline(row) + 4.dp.toPx()
                    val x0 = lay.getBoundingBox(from).left
                    val x1 = lay.getBoundingBox(to - 1).right
                    drawLine(l.warn, Offset(x0, y), Offset(x1, y), 2.dp.toPx(), StrokeCap.Butt, dots)
                    from = to
                }
            }
        },
    )
}
