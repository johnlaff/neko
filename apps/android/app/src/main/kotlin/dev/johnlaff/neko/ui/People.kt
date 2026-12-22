package dev.johnlaff.neko.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.util.Base64
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.johnlaff.neko.data.Person
import dev.johnlaff.neko.data.Photos
import dev.johnlaff.neko.data.normalizeName
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/* The people the owner shares purchases with (shared/people.ts, web/PersonAvatar.tsx, web/photos.ts). */

/** The ground of a person's initial, top and bottom of its wash: white holds 4.5:1 over both (ContrastTest). */
internal enum class PersonColor(val key: String, val label: String, val top: Color, val bottom: Color) {
    Teal("teal", "Verde-azulado", Color(0xFF1D6A63), Color(0xFF11433F)),
    Indigo("indigo", "Azul", Color(0xFF3B4A9E), Color(0xFF262F66)),
    Rose("rose", "Rosa", Color(0xFF9E3B6A), Color(0xFF662544)),
    Olive("olive", "Oliva", Color(0xFF5E6B2A), Color(0xFF3C451A)),
    Brown("brown", "Marrom", Color(0xFF7A4F2A), Color(0xFF4E321A)),
    Slate("slate", "Cinza", Color(0xFF4A5568), Color(0xFF2F3643));

    val ground: Brush get() = diagonal(listOf(top, bottom))

    companion object {
        /** A colour this app does not know yet reads as the first one. */
        fun of(key: String?) = entries.firstOrNull { it.key == key } ?: Teal
    }
}

/** Digits typed as a phone, with Brazil's code when it was left out; null when not one. */
internal fun phoneOf(typed: String): String? {
    val digits = typed.filter { it in '0'..'9' }.trimStart('0')
    // An area code and a number are 10 or 11 digits; "+" says the country is already there.
    val full = if (!typed.trim().startsWith("+") && digits.length in 10..11) "55$digits" else digits
    return full.takeIf { it.length in 12..15 }
}

private val BR_PHONE = Regex("^55(\\d{2})(\\d{4,5})(\\d{4})$")

/** `5511987654321` → `(11) 98765-4321`; another country's stays as `+351912345678`. */
internal fun phoneText(phone: String): String =
    BR_PHONE.find(phone)?.destructured?.let { (area, a, b) -> "($area) $a-$b" } ?: "+$phone"

private val SAYS_CARD = Regex("^cart[aã]o\\b", RegexOption.IGNORE_CASE)

/** `Cartão Nubank`, and a card the sheet already calls "Cartão …" as it is. */
internal fun cardText(name: String) = if (SAYS_CARD.containsMatchIn(name)) name else "Cartão $name"

/** Everyone's colour and phone, as the last reading brought them, and the photos this phone keeps. */
class People(
    private val profiles: List<Person> = emptyList(),
    private val photos: Map<String, ImageBitmap> = emptyMap(),
) {
    fun of(name: String): Person? = normalizeName(name).let { n -> profiles.firstOrNull { normalizeName(it.name) == n } }

    fun photo(name: String): ImageBitmap? = photos[normalizeName(name)]

    val own: ImageBitmap? get() = photos[Photos.OWN]

    fun with(profiles: List<Person>) = People(profiles, photos)
}

val LocalPeople = compositionLocalOf { People() }

/** The photos on this phone, ready to draw; each is small, and they change one at a time. */
@Composable
internal fun rememberPhotos(kept: Map<String, String>): Map<String, ImageBitmap> =
    remember(kept) { kept.mapNotNull { (k, v) -> photoOf(v)?.let { k to it } }.toMap() }

internal fun photoOf(kept: String): ImageBitmap? = runCatching {
    val bytes = Base64.decode(kept, Base64.DEFAULT)
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
}.getOrNull()

/** Three times the largest place it is drawn at (88 on the page). */
private const val PHOTO_SIDE = 264

/** A picture chosen as a small square, cut from its middle and turned as it was taken, in base64. */
internal suspend fun squareOf(context: Context, uri: Uri): String = withContext(Dispatchers.IO) {
    val source = ImageDecoder.createSource(context.contentResolver, uri)
    val picture = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        // Large enough for its short side to fill the square, never the whole camera picture.
        val scale = PHOTO_SIDE.toFloat() / minOf(info.size.width, info.size.height)
        if (scale < 1f) decoder.setTargetSize(
            maxOf(PHOTO_SIDE, (info.size.width * scale).toInt()),
            maxOf(PHOTO_SIDE, (info.size.height * scale).toInt()),
        )
    }
    val side = minOf(picture.width, picture.height)
    val square = Bitmap.createBitmap(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side)
    val out = ByteArrayOutputStream()
    // A drawing on no ground gets a white one: JPEG would paint it black.
    val ground = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
    android.graphics.Canvas(ground).run {
        drawColor(android.graphics.Color.WHITE)
        drawBitmap(square, 0f, 0f, null)
    }
    ground.compress(Bitmap.CompressFormat.JPEG, 85, out)
    Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
}

/** A person, not a card: their photo, else one initial on their colour, white on both stops (the site's PersonAvatar). */
@Composable
internal fun PersonAvatar(
    name: String,
    size: Int = 36,
    color: PersonColor? = null,
    photo: ImageBitmap? = LocalPeople.current.photo(name),
    /** Already on a card of their colour: a shade over it. */
    onOwn: Boolean = false,
) {
    val known = color ?: PersonColor.of(LocalPeople.current.of(name)?.color)
    Face(personInitial(name).ifEmpty { "?" }, photo, remember(known, onOwn) { if (onOwn) SolidColor(Color.Black.copy(alpha = 0.25f)) else known.ground }, size)
}

/** The owner: their photo, else their initial on the page's warm neutral. */
@Composable
internal fun OwnAvatar(name: String, size: Int = 56, photo: ImageBitmap? = LocalPeople.current.own) {
    val l = LocalLedger.current
    Face(personInitial(name.ifBlank { "Você" }), photo, remember(l) { diagonal(listOf(l.ownTop, l.ownBottom)) }, size)
}

@Composable
private fun Face(initial: String, photo: ImageBitmap?, ground: Brush, size: Int) {
    Box(Modifier.size(size.dp).clip(CircleShape).background(ground).clearAndSetSemantics {}, contentAlignment = Alignment.Center) {
        if (photo != null) {
            Image(photo, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.size(size.dp))
            return@Box
        }
        // The letter grows with the text only as far as its circle holds it.
        val at = when { size >= 88 -> 37.sp; size >= 56 -> 24.sp; else -> 13.sp }
        val letter = with(LocalDensity.current) { minOf(at.toDp(), (size * if (size >= 56) 0.5f else 0.55f).dp).toSp() }
        Text(initial, color = Color.White, style = MaterialTheme.typography.labelSmall.copy(fontSize = letter, lineHeight = letter, fontWeight = FontWeight.SemiBold))
    }
}
