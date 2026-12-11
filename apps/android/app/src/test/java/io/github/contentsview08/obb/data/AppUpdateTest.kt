package io.github.contentsview08.obb.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateTest {
    @Test
    fun 版を比べる() {
        assertTrue(AppUpdate.isNewer("0.1.20", "0.1.19"))
        assertTrue(AppUpdate.isNewer("0.2.0", "0.1.99"))
        assertFalse(AppUpdate.isNewer("0.1.19", "0.1.19"))
        assertFalse(AppUpdate.isNewer("0.1.9", "0.1.19"))
    }

    @Test
    fun このリポジトリのAPKだけを拾う() {
        val ok = """{"tag_name":"v0.1.20","html_url":"https://github.com/contentsview08/bbs-browser/releases/tag/v0.1.20","assets":[{"name":"OBB-0.1.20.apk","browser_download_url":"https://github.com/contentsview08/bbs-browser/releases/download/v0.1.20/OBB-0.1.20.apk"}]}"""
        val r = AppUpdate.parse(ok)
        assertEquals("0.1.20", r.version)
        assertEquals("https://github.com/contentsview08/bbs-browser/releases/download/v0.1.20/OBB-0.1.20.apk", r.apkUrl)
        val bad = """{"tag_name":"v0.1.20","html_url":"https://evil.example/","assets":[{"name":"x.apk","browser_download_url":"https://evil.example/x.apk"}]}"""
        assertNull(AppUpdate.parse(bad).apkUrl)
        assertEquals("https://github.com/contentsview08/bbs-browser/releases/latest", AppUpdate.parse(bad).pageUrl)
    }
}
