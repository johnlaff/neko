package dev.johnlaff.neko

import androidx.work.ListenableWorker.Result
import dev.johnlaff.neko.data.Api
import dev.johnlaff.neko.data.CookieStore
import dev.johnlaff.neko.data.PhonePurchase
import dev.johnlaff.neko.data.SealedFile
import dev.johnlaff.neko.purchases.Purchases
import java.io.File
import java.io.IOException
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

/**
 * A purchase notice the Worker failed to take is sent again later (NEKO-8: D1 failed for a moment
 * while checking the sign-in, and two notices were dropped); a refusal is not.
 */
class PurchaseRetryTest {
    private val server = MockWebServer()
    private val dir: File = Files.createTempDirectory("neko-purchase").toFile()
    private val purchase = PhonePurchase("0123456789abcdef", "Mercado Pago", 4590, null, "LIVRARIA CENTRAL", "2026-12-02T23:30:00Z")

    private fun api() =
        Api(server.url("/").toString().trimEnd('/'), OkHttpClient(), CookieStore(SealedFile(File(dir, "c"), lazyOf(null))))

    /** What the worker does when the Worker answers [code] with [body]. */
    private fun afterAnswer(code: Int, body: String, attempt: Int = 0): Result {
        server.enqueue(MockResponse.Builder().code(code).body(body).build())
        val failure = runCatching { runBlocking { api().purchase(purchase) } }.exceptionOrNull() as Exception
        return Purchases.afterFailure(failure, attempt)
    }

    @Before fun start() = server.start()

    @After fun stop() {
        server.close()
        dir.deleteRecursively()
    }

    @Test fun `a failure on the Worker's side is sent again`() {
        assertEquals(Result.retry(), afterAnswer(500, """{"error":"internal"}"""))
        assertEquals(Result.retry(), afterAnswer(503, "Service Unavailable"))
        assertEquals(Result.retry(), afterAnswer(429, """{"error":"limited"}"""))
    }

    @Test fun `a refusal is final, as sending it again changes nothing`() {
        assertEquals(Result.success(), afterAnswer(401, """{"error":"unauthorized"}"""))
        assertEquals(Result.success(), afterAnswer(400, """{"error":"invalid","issues":[]}"""))
    }

    @Test fun `a lost connection is sent again`() {
        assertEquals(Result.retry(), Purchases.afterFailure(IOException("connection reset"), 0))
    }

    @Test fun `it gives up after the last try`() {
        assertEquals(Result.retry(), afterAnswer(500, """{"error":"internal"}""", attempt = Purchases.TRIES - 2))
        assertEquals(Result.success(), afterAnswer(500, """{"error":"internal"}""", attempt = Purchases.TRIES - 1))
    }
}
