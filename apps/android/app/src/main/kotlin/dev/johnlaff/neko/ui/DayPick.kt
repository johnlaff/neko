package dev.johnlaff.neko.ui

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextFieldColors
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.johnlaff.neko.R
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

private val OPEN_KEYS = setOf(Key.Enter, Key.NumPadEnter, Key.Spacebar, Key.DirectionCenter)

/*
 * The day of a line, picked rather than typed: the site's native date field opens the phone's
 * picker, and here it is Material's. Dates stay civil `2026-10-03` strings; the picker's UTC
 * midnight is only how Material counts them.
 */

private fun millisOf(iso: String) = LocalDate.parse(iso).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()

private fun isoOf(millis: Long) = Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).toLocalDate().toString()

/** Material's date picker in a dialog, from `from` to `to` when given (both included). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PickDay(initial: String, onDismiss: () -> Unit, from: String? = null, to: String? = null, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    val state = rememberDatePickerState(
        initialSelectedDateMillis = millisOf(initial),
        selectableDates = object : SelectableDates {
            override fun isSelectableDate(utcTimeMillis: Long): Boolean {
                val d = isoOf(utcTimeMillis)
                return (from == null || d >= from) && (to == null || d <= to)
            }

            override fun isSelectableYear(year: Int): Boolean =
                (from == null || year >= from.take(4).toInt()) && (to == null || year <= to.take(4).toInt())
        },
    )
    val colors = DatePickerDefaults.colors(containerColor = l.surface)
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(
                onClick = {
                    state.selectedDateMillis?.let { onPick(isoOf(it)) }
                    onDismiss()
                },
                enabled = state.selectedDateMillis != null,
            ) { Text("Escolher", color = l.text) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancelar", color = l.text) } },
        colors = colors,
    ) { DatePicker(state, colors = colors) }
}

/**
 * A launch's day as chips: Hoje and Ontem, where nearly every line falls, and Outro dia…, which
 * opens the picker. A day picked there takes that chip's place, by its date ("12 out").
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DayChips(iso: String, today: String, onPick: (String) -> Unit) {
    val l = LocalLedger.current
    val yesterday = LocalDate.parse(today).minusDays(1).toString()
    var picking by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Dia", color = l.muted, style = MaterialTheme.typography.labelLarge)
        FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Choice("Hoje", iso == today) { onPick(today) }
            Choice("Ontem", iso == yesterday) { onPick(yesterday) }
            val other = iso != today && iso != yesterday
            Choice(if (other) Format.dayLabel(iso, today) else "Outro dia…", other) { picking = true }
        }
    }
    if (picking) PickDay(iso, onDismiss = { picking = false }, onPick = onPick)
}

/**
 * A day as a field that opens the picker (Simular's lines, beside their value): shows the date
 * ("20 out") and can only take a day from `from` to `to`.
 */
@Composable
internal fun DayField(
    iso: String?,
    today: String,
    from: String,
    to: String,
    isError: Boolean,
    colors: TextFieldColors,
    modifier: Modifier = Modifier,
    onPick: (String) -> Unit,
) {
    val l = LocalLedger.current
    var picking by remember { mutableStateOf(false) }
    // A tap anywhere on the field opens the picker; the field itself takes no typing.
    val taps = remember { MutableInteractionSource() }
    LaunchedEffect(taps) {
        taps.interactions.collect { if (it is PressInteraction.Release) picking = true }
    }
    OutlinedTextField(
        value = iso?.let { Format.dayLabel(it, today) } ?: "",
        onValueChange = {},
        readOnly = true,
        label = { Text("Dia") },
        singleLine = true,
        isError = isError,
        trailingIcon = { Icon(painterResource(R.drawable.tab_hoje), contentDescription = null, tint = l.muted, modifier = Modifier.size(20.dp)) },
        interactionSource = taps,
        colors = colors,
        // A keyboard opens it too: Enter, Space or the D-pad's centre, as a button would.
        modifier = modifier.onPreviewKeyEvent {
            if (it.type == KeyEventType.KeyUp && it.key in OPEN_KEYS) {
                picking = true
                true
            } else false
        }.semantics {
            role = Role.Button
            onClick(label = "escolher o dia") {
                picking = true
                true
            }
        },
    )
    if (picking) PickDay(iso ?: today, onDismiss = { picking = false }, from = from, to = to, onPick = onPick)
}
