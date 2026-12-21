package io.github.contentsview08.obb.ui

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ToolbarLayoutTest {
    @Test fun 何も保存していなければスレ表示の右下に一番下へ() {
        val l = parseToolbarLayout("{}", "thread")
        assertEquals(listOf("bottom"), l.fabEnd)
        assertEquals(listOf("newThread"), parseToolbarLayout("{}", "list").fabEnd)
    }

    // 前の版の保存(印なし。known に bottom はあるが右下は空・丸は 2 つだけ)
    private val old = """{"v":2,"thread":{"header":["search"],"footer":["replyField","refresh"],"fabStart":[],"fabEnd":[],"known":["search","top","bottom"]},"list":{"header":[],"footer":["refresh"],"fabStart":[],"fabEnd":["newThread"]}}"""

    @Test fun 前の版の並びにも一番下へが右下に一度だけ足される() {
        val l = parseToolbarLayout(old, "thread")
        assertEquals(listOf("search"), l.header)
        assertEquals(listOf("bottom"), l.fabEnd)
        assertTrue(l.fabTopStart.isEmpty() && l.fabTopEnd.isEmpty() && l.fabStart.isEmpty())
        // 前の版で右下に何か入れていた人も、一番下へはその後ろに積む
        val withFab = old.replace(""""fabEnd":[],"known"""", """"fabEnd":["refresh"],"known"""").replace(""""footer":["replyField","refresh"]""", """"footer":["replyField"]""")
        assertEquals(listOf("refresh", "bottom"), parseToolbarLayout(withFab, "thread").fabEnd)
        // 足したあとに外して保存したら、もう足さない
        val saved = toolbarLayoutJson(old, "thread", l.without("bottom"))
        assertFalse(parseToolbarLayout(saved, "thread").placed("bottom"))
        // スレ一覧はそのまま
        assertEquals(listOf("newThread"), parseToolbarLayout(old, "list").fabEnd)
        assertFalse(parseToolbarLayout(old, "list").placed("bottom"))
    }

    @Test fun 一番下へを帯やほかの隅に置いていれば右下に足さない() {
        val inHeader = old.replace(""""header":["search"]""", """"header":["search","bottom"]""")
        val h = parseToolbarLayout(inHeader, "thread")
        assertEquals(listOf("search", "bottom"), h.header)
        assertTrue(h.fabEnd.isEmpty())
        val inFooter = old.replace(""""footer":["replyField","refresh"]""", """"footer":["replyField","bottom"]""")
        assertEquals(listOf("replyField", "bottom"), parseToolbarLayout(inFooter, "thread").footer)
        assertTrue(parseToolbarLayout(inFooter, "thread").fabEnd.isEmpty())
        val elsewhere = old.replace(""""fabStart":[],"fabEnd":[],"known"""", """"fabStart":["bottom"],"fabEnd":[],"known"""")
        val e = parseToolbarLayout(elsewhere, "thread")
        assertEquals(listOf("bottom"), e.fabStart)
        assertTrue(e.fabEnd.isEmpty())
    }

    @Test fun いちばん下へは一番下へに読み替える() {
        // 少しの間あった jumpBottom は、その場所の一番下へになる
        val json = """{"v":2,"thread":{"header":["search"],"footer":["replyField"],"fabEndUp":["jumpBottom"],"known":["jumpBottom","bottom"]}}"""
        val l = parseToolbarLayout(json, "thread")
        assertEquals(listOf("bottom"), l.fabEnd)
        // 一番下へがもうほかにあれば、jumpBottom の方は捨てる(後ろの置き場でも、もとの一番下へを残す)
        val both = """{"v":2,"thread":{"header":["search"],"footer":["replyField"],"fabEnd":["jumpBottom"],"fabTopEnd":["bottom"],"known":["jumpBottom","bottom"]}}"""
        val b = parseToolbarLayout(both, "thread")
        assertEquals(listOf("bottom"), b.fabTopEnd)
        assertTrue(b.fabEnd.isEmpty())
        // jumpBottom を見て外した並びには、一番下へを足さない
        val removed = """{"v":2,"thread":{"header":["search"],"footer":["replyField"],"fabEnd":[],"known":["jumpBottom","bottom"]}}"""
        assertFalse(parseToolbarLayout(removed, "thread").placed("bottom"))
    }

    @Test fun 新しい隅を保存して読み直せる() {
        val l = ToolbarLayout(
            listOf("search"), listOf("replyField", "refresh"),
            fabStart = listOf("top"), fabEnd = listOf("bottom", "share"),
            fabTopStart = listOf("gallery"), fabTopEnd = listOf("favorite", "findNext"),
        )
        val json = toolbarLayoutJson("{}", "thread", l)
        val o = JSONObject(json).getJSONObject("thread")
        for (k in listOf("fabStart", "fabEnd", "fabTopStart", "fabTopEnd", "known")) assertTrue(k, o.has(k))
        // 「1 つ上」の鍵はもう書かない
        for (k in listOf("fabStartUp", "fabEndUp")) assertFalse(k, o.has(k))
        val back = parseToolbarLayout(json, "thread")
        for (b in ToolbarBar.entries) assertEquals(b.key, l.of(b), back.of(b))
        // スレ一覧も v2 の形で一緒に入る(既定の右下はスレを立てる)
        assertEquals(listOf("newThread"), parseToolbarLayout(json, "list").fabEnd)
    }

    @Test fun 外した一番下へは戻さない() {
        val l = ToolbarLayout(listOf("search"), listOf("replyField", "refresh"))
        val back = parseToolbarLayout(toolbarLayoutJson("{}", "thread", l), "thread")
        assertFalse(back.placed("bottom"))
        assertTrue(back.unplaced("thread").any { it.id == "bottom" })
    }

    @Test fun 同じ部品は1か所だけ() {
        val json = """{"v":2,"thread":{"header":["bottom","search"],"footer":["replyField"],"fabEnd":["search","refresh","bottom"],"fabEndUp":["refresh"],"known":["+fabBottom"]}}"""
        val l = parseToolbarLayout(json, "thread")
        assertEquals(listOf("bottom", "search"), l.header)
        assertEquals(listOf("refresh"), l.fabEnd)
    }

    @Test fun 隅に入れた部品は並びのまま残る() {
        val l = ToolbarLayout(listOf("search"), emptyList()).with(ToolbarBar.FAB_TOP_END, listOf("a", "b"))
        assertEquals(listOf("a", "b"), l.of(ToolbarBar.FAB_TOP_END))
        assertEquals(listOf("b"), l.without("a").fabTopEnd)
    }

    @Test fun 前の1つ上は下の隅の上に積む() {
        // 下の隅の後ろ(積みの上)に足す。下の隅にもうある部品は足さない
        val json = """{"v":2,"thread":{"header":["search"],"footer":["replyField"],"fabStart":["top"],"fabEnd":["bottom","share"],"fabStartUp":["gallery","findNext"],"fabEndUp":["share","reply"],"known":["+fabBottom"]}}"""
        val l = parseToolbarLayout(json, "thread")
        assertEquals(listOf("top", "gallery", "findNext"), l.fabStart)
        assertEquals(listOf("bottom", "share", "reply"), l.fabEnd)
        // 保存し直すと「1 つ上」の鍵はなくなり、下の隅に入ったまま
        val saved = toolbarLayoutJson(json, "thread", l)
        val o = JSONObject(saved).getJSONObject("thread")
        assertFalse(o.has("fabStartUp") || o.has("fabEndUp"))
        assertEquals(listOf("bottom", "share", "reply"), parseToolbarLayout(saved, "thread").fabEnd)
        // 帯にある部品は帯のまま(1 つ上の方は捨てる)
        val inHeader = """{"v":2,"thread":{"header":["search","reply"],"footer":["replyField"],"fabEnd":["bottom"],"fabEndUp":["reply"],"known":["+fabBottom"]}}"""
        val h = parseToolbarLayout(inHeader, "thread")
        assertEquals(listOf("search", "reply"), h.header)
        assertEquals(listOf("bottom"), h.fabEnd)
    }
}
