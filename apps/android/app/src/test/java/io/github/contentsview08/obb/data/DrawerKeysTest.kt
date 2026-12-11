package io.github.contentsview08.obb.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class DrawerKeysTest {
    @Test
    fun 新しいフォルダはお気に入り板かほかのフォルダの後ろに入り_消したフォルダは外れる() {
        assertEquals(listOf("history", "favboards", "folder:a", "fav"), drawerKeys("history,favboards,fav", listOf("a")).take(4))
        assertEquals(listOf("folder:a", "folder:b", "history", "favboards"), drawerKeys("folder:a,history,favboards", listOf("a", "b")).take(4))
        assertFalse("folder:gone" in drawerKeys("folder:gone,favboards"))
    }
}
