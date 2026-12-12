package io.github.contentsview08.obb.bbs

import org.junit.Assert.assertEquals
import org.junit.Test

class ServicesTest {
    @Test
    fun ff5chは5chの板だけ() {
        assertEquals(listOf("ff5ch", "kakolog"), Services.searchFor("https://eagle.5ch.io/livejupiter/").map { it.id })
        assertEquals(listOf("ff5ch", "kakolog"), Services.searchFor("https://hayabusa9.5ch.net/news/").map { it.id })
        assertEquals(listOf("eddiarchive"), Services.searchFor("https://bbs.eddibb.cc/liveedge/").map { it.id })
        assertEquals(emptyList<String>(), Services.searchFor("https://evil5ch.io/x/").map { it.id })
    }

    @Test
    fun 検索のURLはPC版と同じ() {
        assertEquals("https://ff5ch.syoboi.jp/?q=%E3%81%AA%E3%82%93J%20%E5%AE%9F%E6%B3%81", Services.FF5CH.searchUrl(" なんJ 実況 ", "https://eagle.5ch.io/livejupiter/"))
    }

    @Test
    fun エッヂの過去ログはliveedgeだけ() {
        assertEquals(listOf("eddiarchive"), Services.archiveFor("https://bbs.eddibb.cc/test/read.cgi/liveedge/1745188904/").map { it.id })
        assertEquals(emptyList<String>(), Services.archiveFor("https://bbs.eddibb.cc/other/").map { it.id })
        assertEquals(listOf("kakolog"), Services.archiveFor("https://eagle.5ch.io/livejupiter/").map { it.id })
        assertEquals("https://eddiarchive3rd.boy.jp/?keyword=%E3%81%AA%E3%82%93J", Services.EDGE_ARCHIVE.searchUrl("なんJ", "https://bbs.eddibb.cc/liveedge/"))
    }

    @Test
    fun kakologは開いている板の過去ログを探す() {
        assertEquals("https://kakolog.info/search?q=%E3%81%A6%EF%BD%93%EF%BD%94&board=news4vip", Services.KAKOLOG.searchUrl("てｓｔ", "https://viper.5ch.io/news4vip/"))
        assertEquals("https://kakolog.info/search?q=a&board=news4vip", Services.KAKOLOG.searchUrl("a", "https://viper.5ch.io/test/read.cgi/news4vip/1234567890/"))
    }
}
