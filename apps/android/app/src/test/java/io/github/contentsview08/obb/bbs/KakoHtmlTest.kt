package io.github.contentsview08.obb.bbs

import org.junit.Assert.assertEquals
import org.junit.Test

class KakoHtmlTest {
    @Test
    fun 閲覧のページをdatの形にする() {
        val html = "<html><head><title>テストのスレ</title></head><body>" +
            "<div id=\"1\" data-date=\"1\" class=\"clear post\"><div class=\"post-header\"><span class=\"postusername\"><meta itemprop=\"name\" content=\"x\"><b>名無し</b></span> <span class=\"post-meta\"><time class=\"date\" datetime=\"x\">2019/10/15(火) 00:01:00.985</time> <button type=\"button\" class=\"uid\" disabled=\"\">ID:abc<span class=\"uid-count\"> [2]</span></button></span></div><div class=\"post-content\" itemprop=\"text\"> <a class=\"image\" href=\"http://jump.5ch.io/?https://i.imgur.com/x.png\">https://i.imgur.com/x.png</a> <br> <a href=\"../test/read.cgi/v/1/3\" class=\"reply_link\">&gt;&gt;3</a>名前 </div></div>" +
            "<div id=\"3\" data-date=\"2\" class=\"clear post\"><div class=\"post-header\"><span class=\"postusername\"><a href=\"mailto:sage\"><b>名無し</b></a></span><time class=\"date\">2019/10/15(火) 00:02:00.000</time> <button type=\"button\" class=\"uid\">ID:def</button></div><div class=\"post-content\" itemprop=\"text\">はい</div></div>" +
            "</body></html>"
        assertEquals(
            "名無し<><>2019/10/15(火) 00:01:00.985 ID:abc<>https://i.imgur.com/x.png <br> &gt;&gt;3名前<>テストのスレ\n" +
                "あぼーん<>あぼーん<>あぼーん<>あぼーん<>\n" +
                "名無し<>sage<>2019/10/15(火) 00:02:00.000 ID:def<>はい<>\n",
            kakoHtmlToDat(html),
        )
        assertEquals("", kakoHtmlToDat("<html>なにもない</html>"))
        assertEquals("https://kako.5ch.io/test/read.cgi/news4vip/1571065260/", kakoReadCgiUrl("https://mi.5ch.io/news4vip/", "1571065260"))
        assertEquals(null, kakoReadCgiUrl("https://bbs.eddibb.cc/liveedge/", "1"))
    }
}
