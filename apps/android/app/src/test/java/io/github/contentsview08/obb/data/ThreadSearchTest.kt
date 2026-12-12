package io.github.contentsview08.obb.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class ThreadSearchTest {
    @Test
    fun 同じスレは1つにまとめる() {
        assertEquals(ThreadSearch.hitKey("https://mi.5ch.io/news4vip/", "1"), ThreadSearch.hitKey("http://viper.5ch.net/news4vip/", "1"))
        assertNotEquals(ThreadSearch.hitKey("https://bbs.eddibb.cc/liveedge/", "1"), ThreadSearch.hitKey("https://mi.5ch.io/liveedge/", "1"))
        val a = ThreadSearch.Hit("k", "スレ", site = "5ch", postCount = 10)
        val b = ThreadSearch.Hit("k", "スレ", url = "https://viper.5ch.io/test/read.cgi/news4vip/1/", boardName = "VIP", site = "5ch", postCount = 12, createdAt = 5)
        assertEquals(listOf(a.copy(url = b.url, boardName = "VIP", postCount = 12, createdAt = 5)), ThreadSearch.merge(listOf(a), listOf(b)))
    }

    @Test
    fun 並べ方と範囲とURL() {
        val h = { k: String, at: Long, n: Int -> ThreadSearch.Hit(k, k, site = "5ch", createdAt = at, postCount = n) }
        assertEquals(listOf("b", "a"), ThreadSearch.sort(listOf(h("a", 1, 9), h("b", 2, 1)), "new").map { it.key })
        assertEquals(listOf("a", "b"), ThreadSearch.sort(listOf(h("a", 1, 9), h("b", 2, 1)), "posts").map { it.key })
        assertEquals(listOf("ff5ch"), ThreadSearch.sourcesOf("ff5ch,nanika"))
        assertEquals(listOf("favorites"), ThreadSearch.sourcesOf(""))
        assertEquals("https://fate.5ch.io/kaidan/" to "1694308589", ThreadSearch.splitThreadUrl("https://fate.5ch.io/test/read.cgi/kaidan/1694308589/"))
        assertEquals("エッヂ", ThreadSearch.siteLabel("https://bbs.eddibb.cc/liveedge/"))
    }

    @Test
    fun 古い順と絞り込み() {
        val t = { k: String, at: Long? -> ThreadSearch.Hit(k, k, site = "5ch", createdAt = at) }
        assertEquals(listOf("c", "a", "b"), ThreadSearch.sort(listOf(t("a", 2), t("b", null), t("c", 1)), "old").map { it.key })
        val h = { k: String, b: String, n: Int?, site: String -> ThreadSearch.Hit(k, k, boardName = b, site = site, postCount = n) }
        val list = listOf(h("a", "VIP", 5, "5ch"), h("b", "VIP", 500, "5ch"), h("c", "なんJ", 100, "5ch"), h("d", "VIP", null, "エッヂ"), h("e", "なんJ", null, "5ch"))
        assertEquals(listOf(Triple("5ch", "VIP", 2), Triple("5ch", "なんJ", 2), Triple("エッヂ", "VIP", 1)), ThreadSearch.boardsOf(list).map { Triple(it.site, it.name, it.count) })
        assertEquals(listOf("a", "b"), ThreadSearch.filter(list, ThreadSearch.boardKey(list[0]), 0).map { it.key })
        assertEquals(listOf("b", "c"), ThreadSearch.filter(list, "", 100).map { it.key })
        assertEquals(5, ThreadSearch.filter(list, "", 0).size)
    }

    @Test
    fun 勢い順() {
        val day = 86_400_000L
        val h = { k: String, at: Long?, n: Int? -> ThreadSearch.Hit(k, k, site = "5ch", createdAt = at, postCount = n) }
        // a: 2 日で 100(50/日)、b: 半日で 40(80/日)、c: 時刻なし
        assertEquals(listOf("b", "a", "c"), ThreadSearch.sort(listOf(h("a", 0, 100), h("b", day * 3 / 2, 40), h("c", null, 999)), "speed", 2 * day).map { it.key })
    }
}
