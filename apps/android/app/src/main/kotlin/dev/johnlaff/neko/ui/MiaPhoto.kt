package dev.johnlaff.neko.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ImageDecoder
import android.net.Uri
import android.util.Base64
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import java.io.ByteArrayOutputStream
import java.io.IOException
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * A picture made small before it leaves the phone (web/mia/photo.ts): what a model reads best is
 * about 1568 px on the long side, and drawing it again drops where and when it was taken.
 */
private const val LONG_SIDE = 1568

/** Base64 the Worker takes (mia2-routes.ts). */
private const val MAX = 4_000_000

/** The JPEG in base64; throws when the phone cannot open the picture. */
internal suspend fun shrink(context: Context, uri: Uri): String = withContext(Dispatchers.IO) {
    // The turn the camera wrote in the file is applied here, so the new one needs none.
    val source = ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { d, info, _ ->
        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        val scale = LONG_SIDE.toFloat() / max(info.size.width, info.size.height)
        if (scale < 1) d.setTargetSize(max(1, (info.size.width * scale).roundToInt()), max(1, (info.size.height * scale).roundToInt()))
    }
    jpeg(source)
}

/** A see-through screenshot would turn black as JPEG: it goes over white. */
internal fun jpeg(source: Bitmap): String {
    val plain = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
    Canvas(plain).apply {
        drawColor(Color.WHITE)
        drawBitmap(source, 0f, 0f, null)
    }
    for (quality in listOf(85, 60)) {
        val out = ByteArrayOutputStream()
        plain.compress(Bitmap.CompressFormat.JPEG, quality, out)
        val data = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        if (data.isNotEmpty() && data.length <= MAX) return data
    }
    throw IOException("foto grande")
}

/** The picture as sent, at half its size: enough for the conversation, and lighter to keep. */
@Composable
internal fun rememberPhoto(data: String): ImageBitmap? = remember(data) {
    runCatching {
        val bytes = Base64.decode(data, Base64.DEFAULT)
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = 2 })?.asImageBitmap()
    }.getOrNull()
}
