package io.github.contentsview08.obb.data

/**
 * 動画(MP4・MOV)の撮影場所を消す(PC 版の utils/videoLocation.ts と同じ決まり)。カメラは moov の中(©xyz・
 * com.apple.quicktime.location.ISO6709)に「+35.6812+139.7671+040.000/」の形(ISO 6709)で場所を書く。
 * 数字を同じ長さの 0 に塗るので、箱の大きさも並びも変わらない
 */
object VideoLocation {
    private val ISO6709 = Regex("""[+-]\d{2}(?:\.\d+)?[+-]\d{3}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?(?:CRS[^/]{0,32})?/""")
    val SCRUBBABLE = setOf("video/mp4", "video/quicktime", "video/3gpp", "video/x-m4v")

    /** 上の階の箱(moov)の中身の範囲。見つからなければ null */
    private fun moovRange(b: ByteArray): IntRange? {
        fun u32(at: Int) = ((b[at].toLong() and 0xff) shl 24) or ((b[at + 1].toLong() and 0xff) shl 16) or ((b[at + 2].toLong() and 0xff) shl 8) or (b[at + 3].toLong() and 0xff)
        var at = 0L
        while (at + 8 <= b.size) {
            val i = at.toInt()
            var size = u32(i)
            var header = 8
            if (size == 1L) {
                if (i + 16 > b.size) return null
                size = (u32(i + 8) shl 32) or u32(i + 12)
                header = 16
            } else if (size == 0L) size = b.size - at
            if (size < header || size < 0) return null
            val type = String(b, i + 4, 4, Charsets.ISO_8859_1)
            if (type == "moov") return (i + header) until minOf(b.size.toLong(), at + size).toInt()
            at += size
        }
        return null
    }

    /** 撮影場所を 0 に塗った写しと、見つけた数。なければ元のまま */
    fun scrub(b: ByteArray): Pair<ByteArray, Int> {
        val range = moovRange(b) ?: return b to 0
        val text = String(b, range.first, range.last - range.first + 1, Charsets.ISO_8859_1)
        var out: ByteArray? = null
        var found = 0
        for (m in ISO6709.findAll(text)) {
            val o = out ?: b.copyOf().also { out = it }
            found++
            for (k in m.range) if (text[k] in '0'..'9') o[range.first + k] = '0'.code.toByte()
        }
        return (out ?: b) to found
    }
}
