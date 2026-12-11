package io.github.contentsview08.obb.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class VideoLocationTest {
    private fun box(type: String, body: ByteArray): ByteArray {
        val n = 8 + body.size
        return byteArrayOf((n ushr 24).toByte(), (n ushr 16).toByte(), (n ushr 8).toByte(), n.toByte()) + type.toByteArray(Charsets.ISO_8859_1) + body
    }
    private fun ascii(s: String) = s.toByteArray(Charsets.ISO_8859_1)

    @Test
    fun moovの中の座標だけを0に塗る() {
        val loc = "+35.6812+139.7671+040.000/"
        val file = box("ftyp", ascii("isom")) + box("mdat", ascii("xx${loc}xx")) + box("moov", box("udta", box("\u00a9xyz", ascii("\u0000\u0012\u0015\u00c7$loc"))))
        val (out, found) = VideoLocation.scrub(file)
        assertEquals(1, found)
        assertEquals(file.size, out.size)
        val text = String(out, Charsets.ISO_8859_1)
        assertTrue(text.contains("+00.0000+000.0000+000.000/"))
        assertTrue(text.contains("xx${loc}xx"))
    }

    @Test
    fun 場所がなければ元のまま() {
        val file = box("ftyp", ascii("isom")) + box("moov", ascii("nothing"))
        val (out, found) = VideoLocation.scrub(file)
        assertEquals(0, found)
        assertSame(file, out)
        assertEquals(0, VideoLocation.scrub(ascii("not a video")).second)
    }
}
