package dev.johnlaff.neko.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.data.Habit
import dev.johnlaff.neko.data.HabitDay
import java.time.LocalDate

private val LETTERS = listOf("S", "T", "Q", "Q", "S", "S", "D")
private val NAMES = listOf("segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo")
private fun weekday(iso: String) = LocalDate.parse(iso).dayOfWeek.value - 1

/** A day checked with nothing to launch is in order too, so it draws as a day the sheet changed. */
private fun drawn(state: String) = if (state == "checked") "edited" else state

private fun stateLabel(state: String) = Learn.HABIT_DAYS[state] ?: Learn.HABIT_DAYS.getValue("missed")

/**
 * The habit the method asks for, in one loose line outside the cards, as the site's
 * (web/Streak.tsx): the run and, under it, what is worth saying of it today. The last seven days,
 * their marks and the rule open in a sheet.
 */
@Composable
fun Streak(h: Habit) {
    val l = LocalLedger.current
    var open by rememberSaveable { mutableStateOf(false) }
    val title = Learn.streakLabel(h.streak, h.atRisk)
    val note = Learn.streakNote(h)
    FactRow(
        StreakIcon, l.pos, title, note, { open = true },
        PaddingValues(horizontal = 17.dp, vertical = 8.dp),
        Modifier.clip(RoundedCornerShape(Radii.inner)),
    )
    h.milestone?.let { MilestoneHaptic(it) }
    if (open) Sheet(title, onClose = { open = false }, named = true) { StreakDays(h, note) }
}

/** What the streak's sheet shows under its title: the last seven days, their marks named, and the rule. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun StreakDays(h: Habit, note: String?) {
    val l = LocalLedger.current
    // Missing on a copy kept before it existed: then the sheet has only the words.
    val recent = h.recent
    note?.let { Text(it, Modifier.trim(top = 12.dp), color = l.muted) }
    if (recent.isNotEmpty()) Row(
        Modifier.widthIn(max = 384.dp).fillMaxWidth().padding(top = 4.dp).clearAndSetSemantics {
            contentDescription = "Últimos 7 dias. " + recent.joinToString(", ") { "${NAMES[weekday(it.date)]}: ${stateLabel(it.state)}" }
        },
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        recent.forEachIndexed { i, d -> DayMark(d, now = i == recent.lastIndex) }
    }
    val states = recent.map { drawn(it.state) }.toSet()
    // Decorative for TalkBack: each day already says its state. Only the marks that are there.
    if (recent.isNotEmpty()) FlowRow(
        Modifier.clearAndSetSemantics {},
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Learn.HABIT_LEGEND.filterKeys { it in states }.forEach { (state, label) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Mark(state, 12.dp)
                Text(label, color = l.muted, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
    Text(
        Learn.HABIT_RULE,
        Modifier.fillMaxWidth().background(l.surface2, RoundedCornerShape(Radii.inner)).padding(horizontal = 14.dp, vertical = 12.dp),
        style = MaterialTheme.typography.bodyMedium,
    )
}

@Composable
private fun DayMark(d: HabitDay, now: Boolean) {
    val l = LocalLedger.current
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Mark(drawn(d.state), 34.dp)
        Text(
            LETTERS[weekday(d.date)],
            color = if (now) l.text else l.muted,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = if (now) FontWeight.SemiBold else FontWeight.Normal),
        )
    }
}

/**
 * A day: filled in jade when in order, dashed when the next day mended it (both with a check, on the
 * large mark), a ring while it is open (today, in ink) or was missed.
 */
@Composable
private fun Mark(state: String, size: Dp) {
    val l = LocalLedger.current
    Canvas(Modifier.size(size)) {
        val line = 1.dp.toPx() + this.size.width / 34f
        val r = (this.size.width - line) / 2
        val c = Offset(this.size.width / 2, this.size.height / 2)
        val check = { ink: androidx.compose.ui.graphics.Color ->
            // The site's check, 16 of its 24 grid, in the large mark only.
            if (size > 16.dp) {
                val u = 16.dp.toPx() / 24f
                val at = Offset(c.x - 12 * u, c.y - 12 * u)
                val path = Path().apply {
                    moveTo(at.x + 5 * u, at.y + 12.5f * u)
                    lineTo(at.x + 9.5f * u, at.y + 17 * u)
                    lineTo(at.x + 19 * u, at.y + 7.5f * u)
                }
                drawPath(path, ink, style = Stroke(2.4f * u, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        }
        when (state) {
            "edited" -> {
                drawCircle(l.pos, this.size.width / 2, c)
                check(l.surface)
            }
            "rest" -> {
                val dash = this.size.width / 10f
                drawCircle(l.pos, r, c, style = Stroke(line, pathEffect = PathEffect.dashPathEffect(floatArrayOf(dash, dash))))
                check(l.pos)
            }
            "today" -> drawCircle(l.text, r, c, style = Stroke(line))
            else -> drawCircle(l.borderInput, r, c, style = Stroke(line))
        }
    }
}

/** The day a run reaches a mark: a soft tick in the hand, once on this phone. */
@Composable
fun MilestoneHaptic(milestone: Int) {
    val haptics = LocalHapticFeedback.current
    var felt by rememberSaveable(milestone) { mutableStateOf(false) }
    LaunchedEffect(milestone) {
        if (!felt) {
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            felt = true
        }
    }
}
