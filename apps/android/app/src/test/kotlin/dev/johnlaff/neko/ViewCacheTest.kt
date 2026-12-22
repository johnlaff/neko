package dev.johnlaff.neko

import dev.johnlaff.neko.data.SealedFile
import dev.johnlaff.neko.data.ViewCache
import java.io.File
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.builtins.serializer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class ViewCacheTest {
    private val dir = Files.createTempDirectory("cache").toFile()
    private val before = File(dir, "months.json")
    private fun sealed(name: String) = SealedFile(File(dir, name), lazyOf(null))
    private val cache = ViewCache(sealed("months-2.json"), String.serializer(), old = sealed("months.json"))

    /** A copy an older app wrote lacks what the screen needs, so it is not shown, nor kept. */
    @Test fun aCopyFromAnOlderAppIsIgnoredAndDeleted() = runBlocking {
        before.writeText("\"old\"")
        assertNull(cache.read())
        assertFalse(before.exists())
        cache.write("new")
        assertEquals("new", cache.read())
    }

    @Test fun signingOutDeletesBoth() = runBlocking {
        before.writeText("\"old\"")
        cache.write("new")
        cache.clear()
        assertEquals(emptyList<String>(), dir.list()!!.toList())
    }
}
