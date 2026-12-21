package io.github.contentsview08.obb.ui

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ToolbarLayoutTest {
    @Test fun 何も保存していなければスレ表示の右下にいちばん下へ() {
        val l = parseToolbarLayout("{}", "thread")
        assertEquals(listOf("jumpBottom"), l.fabEnd)
        assertEquals(listOf("newThread"), parseToolbarLayout("{}", "list").fabEnd)
    }

    @Test fun 前の版の並びにもいちばん下へが右下に足される() {
        // 前の版の保存(known なし・右下は空・丸は 2 つだけ)
        val old = """{"v":2,"thread":{"header":["search"],"footer":["replyField","refresh"],"fabStart":[],"fabEnd":[]},"list":{"header":[],"footer":["refresh"],"fabStart":[],"fabEnd":["newThread"]}}"""
        val l = parseToolbarLayout(old, "thread")
        assertEquals(listOf("search"), l.header)
        assertEquals(listOf("jumpBottom"), l.fabEnd)
        assertTrue(l.fabTopStart.isEmpty() && l.fabTopEnd.isEmpty() && l.fabStartUp.isEmpty() && l.fabEndUp.isEmpty())
        // 前の版で右下に何か入れていた人も、いちばん下へはその後ろに積む
        val withFab = old.replace(""""fabEnd":[]},"list"""", """"fabEnd":["refresh"]},"list"""").replace(""""footer":["replyField","refresh"]""", """"footer":["replyField"]""")
        assertEquals(listOf("refresh", "jumpBottom"), parseToolbarLayout(withFab, "thread").fabEnd)
        // ほかの隅に置いていれば足さない
        val elsewhere = old.replace(""""fabStart":[],"fabEnd":[]},"list"""", """"fabStart":["jumpBottom"],"fabEnd":[]},"list"""")
        val e = parseToolbarLayout(elsewhere, "thread")
        assertEquals(listOf("jumpBottom"), e.fabStart)
        assertTrue(e.fabEnd.isEmpty())
    }

    @Test fun 新しい隅を保存して読み直せる() {
        val l = ToolbarLayout(
            listOf("search"), listOf("replyField", "refresh"),
            fabStart = listOf("top"), fabEnd = listOf("jumpBottom", "share"),
            fabTopStart = listOf("gallery"), fabTopEnd = listOf("favorite"), fabStartUp = listOf("findNext"), fabEndUp = listOf("reply"),
        )
        val json = toolbarLayoutJson("{}", "thread", l)
        val o = JSONObject(json).getJSONObject("thread")
        for (k in listOf("fabTopStart", "fabTopEnd", "fabStartUp", "fabEndUp", "known")) assertTrue(k, o.has(k))
        val back = parseToolbarLayout(json, "thread")
        for (b in ToolbarBar.entries) assertEquals(b.key, l.of(b), back.of(b))
        // スレ一覧も v2 の形で一緒に入る(既定の右下はスレを立てる)
        assertEquals(listOf("newThread"), parseToolbarLayout(json, "list").fabEnd)
    }

    @Test fun 外したいちばん下へは戻さない() {
        val l = ToolbarLayout(listOf("search"), listOf("replyField", "refresh"))
        val back = parseToolbarLayout(toolbarLayoutJson("{}", "thread", l), "thread")
        assertFalse(back.placed("jumpBottom"))
        assertTrue(back.unplaced("thread").any { it.id == "jumpBottom" })
    }

    @Test fun いちばん下へは帯に入らず同じ部品は1か所だけ() {
        val json = """{"v":2,"thread":{"header":["jumpBottom","search"],"footer":["replyField"],"fabEnd":["search","refresh"],"fabEndUp":["refresh"],"known":["jumpBottom"]}}"""
        val l = parseToolbarLayout(json, "thread")
        assertEquals(listOf("search"), l.header)
        assertEquals(listOf("refresh"), l.fabEnd)
        assertTrue(l.fabEndUp.isEmpty())
        assertFalse(l.placed("jumpBottom"))
    }

    @Test fun 隅に入れた部品は並びのまま残る() {
        val l = ToolbarLayout(listOf("search"), emptyList()).with(ToolbarBar.FAB_TOP_END, listOf("a", "b"))
        assertEquals(listOf("a", "b"), l.of(ToolbarBar.FAB_TOP_END))
        assertEquals(listOf("b"), l.without("a").fabTopEnd)
    }
}
