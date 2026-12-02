package io.github.contentsview08.obb.data

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** 画像の置き場(Uploader)の、通信をしない部分(PC 版の test/uploader.test.ts と同じ) */
class UploaderTest {
    @Test fun pixhost_takes_images_up_to_10mb_and_sends_the_rest_to_tadaup() {
        assertEquals("pixhost", Uploader.routeHost("pixhost", "image/jpeg", 1000))
        assertEquals("pixhost", Uploader.routeHost("pixhost", "image/jpeg", Uploader.PIXHOST_MAX_BYTES))
        assertEquals("tadaup", Uploader.routeHost("pixhost", "image/jpeg", Uploader.PIXHOST_MAX_BYTES + 1))
        assertEquals("tadaup", Uploader.routeHost("pixhost", "video/mp4", 1000))
        // ほかの上げ先はそのまま(鍵のある置き場を勝手に替えない)
        assertEquals("imgur", Uploader.routeHost("imgur", "video/mp4", 1000))
        assertEquals("imgbb", Uploader.routeHost("imgbb", "image/png", Uploader.PIXHOST_MAX_BYTES * 3))
    }

    @Test fun old_hosts_fall_back_to_default() {
        for (v in listOf("catbox", "imgur-web", "imgbox-web", "imgbb-web", "0x0", null, "")) assertEquals(v, "tadaup", Uploader.migrateHost(v))
        assertEquals("pixhost", Uploader.migrateHost("pixhost"))
        assertEquals("imgur", Uploader.migrateHost("imgur"))
    }

    @Test fun deletion_kind_follows_the_delete_url() {
        val px = Uploader.deletionOf("https://api.pixhost.cc/management/AbC123xyz")
        assertTrue(px is Uploader.Deletion.Api && px.host == "Pixhost")
        assertTrue(Uploader.deletionOf("https://api.pixhost.to/management/AbC123xyz/") is Uploader.Deletion.Api)
        // manage_url の形は公開されていないので、Pixhost のどのドメインでも API で消す
        assertTrue(Uploader.deletionOf("https://pixhost.cc/manage/AbC123xyz") is Uploader.Deletion.Api)
        assertTrue(Uploader.deletionOf("https://img1.pixhost.cc/images/1/a.jpg") is Uploader.Deletion.Api)
        // 前の版で imgur の API に上げたもの(deletehash)は、Client-ID がもう発行できないので消せない
        assertNull(Uploader.deletionOf("https://api.imgur.com/3/image/d3l3t3h4sh"))
        val td = Uploader.deletionOf("https://tadaup.jp/022112141821995/#delete_pass=k9Qm2xWp") as Uploader.Deletion.Page
        assertEquals("ただのうｐろだ", td.host)
        assertEquals("https://tadaup.jp/022112141821995/", td.url)
        assertEquals("k9Qm2xWp", td.pass)
        val bb = Uploader.deletionOf("https://ibb.co/abc/def") as Uploader.Deletion.Page
        assertEquals("imgbb", bb.host)
        assertNull(bb.pass)
        assertNull(Uploader.deletionOf(null))
        assertNull(Uploader.deletionOf(""))
    }

    @Test fun pixhost_image_url_is_taken_from_the_page_or_made_from_the_thumbnail() = runBlocking {
        val show = "https://pixhost.cc/show/8582/563_image.jpg"
        val th = "https://t1.pixhost.cc/thumbs/8582/563_image.jpg"
        val html = "<img src=\"https://img1.pixhost.cc/images/8582/563_image.jpg\" alt=\"\"> <a href=\"https://img9.pixhost.cc/images/1/other.jpg\">"
        assertEquals("https://img1.pixhost.cc/images/8582/563_image.jpg", Uploader.pixhostImageUrl(show, th) { html })
        // ページを読めなければサムネイルの形から(t1 → img1、thumbs → images)
        assertEquals("https://img1.pixhost.cc/images/8582/563_image.jpg", Uploader.pixhostImageUrl(show, th) { null })
        // どちらもだめならページのまま。Pixhost 以外は触らない
        assertEquals(show, Uploader.pixhostImageUrl(show, null) { "<html></html>" })
        assertEquals("https://example.com/show/1/a.jpg", Uploader.pixhostImageUrl("https://example.com/show/1/a.jpg", th) { "" })
        // 道に正規表現の記号があっても壊れない
        val s = "https://pixhost.cc/show/1/a+b(1).jpg"
        assertEquals("https://img2.pixhost.cc/images/1/a+b(1).jpg", Uploader.pixhostImageUrl(s, null) { "<img src=\"https://img2.pixhost.cc/images/1/a+b(1).jpg\">" })
    }
}
