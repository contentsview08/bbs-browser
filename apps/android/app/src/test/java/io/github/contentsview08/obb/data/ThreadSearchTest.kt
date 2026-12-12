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
}
