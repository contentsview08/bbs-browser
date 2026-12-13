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

    @Test
    fun ff5chのRSSを読む() {
        val xml = """<?xml version="1.0"?><rss><channel><title>x</title>
          <item><title>るるさんいる？  (4)</title><guid isPermaLink="true">http://fate.5ch.io/test/read.cgi/kaidan/1694308589/</guid><pubDate>Sun, 10 Sep 2023 10:16:29 +0900</pubDate><category>創作怪談</category></item>
          <item><title>A &amp; B</title><guid>https://kizuna.5ch.io/test/read.cgi/juice/1/</guid></item>
          <item><title>変なの</title><guid>https://example.com/x</guid></item>
        </channel></rss>"""
        val hits = Services.parseFf5chRss(xml)
        assertEquals(2, hits.size)
        assertEquals(Services.Ff5chHit("https://fate.5ch.io/test/read.cgi/kaidan/1694308589/", "るるさんいる？", 4, 1694308589000L, "創作怪談"), hits[0])
        assertEquals(Services.Ff5chHit("https://kizuna.5ch.io/test/read.cgi/juice/1/", "A & B"), hits[1])
        assertEquals("https://ff5ch.syoboi.jp/?q=a%20b&alt=rss", Services.ff5chRssUrl(" a b "))
    }

    @Test
    fun 最後に見ていた検索のページ() {
        val vip = "https://mi.5ch.io/news4vip/"
        assertEquals(true, Services.isSearchPageOf(Services.KAKOLOG, "https://kakolog.info/search?q=a&board=news4vip&page=3", vip))
        assertEquals(false, Services.isSearchPageOf(Services.KAKOLOG, "https://kakolog.info/search?q=a&board=livejupiter", vip))
        assertEquals(false, Services.isSearchPageOf(Services.KAKOLOG, "https://example.com/search?board=news4vip", vip))
        assertEquals(true, Services.isSearchPageOf(Services.EDGE_ARCHIVE, "https://eddiarchive3rd.boy.jp/?keyword=a&paged=2", "https://bbs.eddibb.cc/liveedge/"))
        assertEquals(false, Services.isSearchPageOf(Services.EDGE_ARCHIVE, "not a url", "https://bbs.eddibb.cc/liveedge/"))
        assertEquals(false, Services.isSearchPageOf(Services.EDGE_ARCHIVE, "https://eddiarchive3rd.boy.jp/archives/12345", "https://bbs.eddibb.cc/liveedge/"))
        assertEquals(true, Services.isSameSearch(Services.KAKOLOG, "https://kakolog.info/search?q=%E7%8C%AB&board=news4vip&page=3&min=100", "猫", vip))
        assertEquals(false, Services.isSameSearch(Services.KAKOLOG, "https://kakolog.info/search?q=%E7%8A%AC&board=news4vip&page=3", "猫", vip))
        assertEquals(true, Services.isSameSearch(Services.EDGE_ARCHIVE, "https://eddiarchive3rd.boy.jp/?keyword=a+b&paged=2", " a b ", "https://bbs.eddibb.cc/liveedge/"))
    }

    @Test
    fun RSSの文字() {
        val item = { t: String -> "<item><title>$t (3)</title><guid>https://a.5ch.net/test/read.cgi/b/1/</guid></item>" }
        assertEquals(listOf("a&#99999999;b", "😀", "x &amp;lt; y"), Services.parseFf5chRss("<rss>${item("a&#99999999;b")}${item("&#x1F600;")}${item("<![CDATA[x &amp;lt; y]]>")}</rss>").map { it.title })
    }
}
