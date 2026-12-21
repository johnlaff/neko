package dev.johnlaff.neko.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import kotlinx.coroutines.flow.drop

/** How an amount's field draws its text ([shown]) and what it needs on its modifier ([watch]). */
internal class AmountCover(val shown: VisualTransformation, val watch: Modifier)

/**
 * A field with an amount in it, typed or brought from the bank or the sheet (web AmountInput). While
 * values are hidden it reads as dots, like every other amount, until the owner goes into it to type.
 * The form it is in stays open, with what was typed.
 */
@Composable
internal fun amountCover(): AmountCover {
    val focus = LocalFocusManager.current
    var inside by remember { mutableStateOf(false) }
    // A tap on the eye leaves the field focused: hiding takes the owner out of it, as on the site.
    LaunchedEffect(Unit) {
        snapshotFlow { Format.hidden }.drop(1).collect {
            if (it && inside) {
                focus.clearFocus()
                // With a keyboard attached Android may hand the focus straight back: covered all the same.
                inside = false
            }
        }
    }
    return AmountCover(
        if (Format.hidden && !inside) Dots else VisualTransformation.None,
        Modifier.onFocusChanged { inside = it.isFocused },
    )
}

private val Dots = VisualTransformation { typed ->
    if (typed.isEmpty()) TransformedText(typed, OffsetMapping.Identity)
    else TransformedText(
        AnnotatedString(Format.DOTS),
        object : OffsetMapping {
            override fun originalToTransformed(offset: Int) = if (offset == 0) 0 else Format.DOTS.length
            override fun transformedToOriginal(offset: Int) = if (offset < Format.DOTS.length) 0 else typed.length
        },
    )
}
