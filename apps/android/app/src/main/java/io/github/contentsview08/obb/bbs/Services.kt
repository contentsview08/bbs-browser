package io.github.contentsview08.obb.bbs

/**
 * 外部のサイトとの連携(PC 版の packages/connectors/src/services.ts と同じ決まり)。
 * 画面はいまの板で使える連携を並べるだけにし、どの掲示板で使えるかはここの定義(appliesTo)だけで決める。
 * 外部のサイトへは、本人が押したときだけ通信する
 */
object Services {
    /** つなぎ方。BROWSER: ブラウザで開く / CAPTURE: アプリの中で開き、サイトの外へのリンク(スレ・板)を押したらアプリで開く */
    enum class Open { BROWSER, CAPTURE }

    /** スレタイの検索(板の中のスレッド検索の最後に「〇〇で探す」として並べる) */
    /** archive: 過去ログを探せる(読めないスレの画面に「過去ログで探す」として、スレタイで出す) */
    class SearchService(val id: String, val label: String, val source: String, val appliesTo: (String) -> Boolean, val searchUrl: (String) -> String, val open: Open, val archive: Boolean = false)

    /** 5ch の板か(5ch.net・5ch.io。bbspink は ff5ch の対象ではない) */
    private fun is5ch(url: String): Boolean {
        val host = runCatching { java.net.URI(url).host }.getOrNull()?.lowercase() ?: return false
        return Regex("(^|\\.)5ch\\.(net|io)$").containsMatchIn(host)
    }

    /** ff5ch(ff5ch.syoboi.jp): 5ch のスレタイ検索。規約の記載はないので、相手のページをそのまま開くだけにする */
    val FF5CH = SearchService(
        "ff5ch", "5ch 全体で探す", "ff5ch", ::is5ch,
        { q -> "https://ff5ch.syoboi.jp/?q=" + java.net.URLEncoder.encode(q.trim(), "UTF-8").replace("+", "%20") },
        Open.CAPTURE,
    )

    /** エッヂ(bbs.eddibb.cc)の liveedge の板か */
    private fun isEdgeLive(url: String): Boolean {
        val u = runCatching { java.net.URI(url) }.getOrNull() ?: return false
        return u.host?.lowercase() == "bbs.eddibb.cc" && Regex("^/(test/read\\.cgi/)?liveedge(/|$)").containsMatchIn(u.path ?: "")
    }

    /** エッヂの過去ログ(eddiarchive3rd.boy.jp)。robots.txt が検索の結果の自動の読み取りを断っているので、検索の窓で本人が開いて見るだけ */
    val EDGE_ARCHIVE = SearchService(
        "eddiarchive", "エッヂの過去ログで探す", "エッヂの過去ログ", ::isEdgeLive,
        { q -> "https://eddiarchive3rd.boy.jp/?keyword=" + java.net.URLEncoder.encode(q.trim(), "UTF-8").replace("+", "%20") },
        Open.CAPTURE, archive = true,
    )

    val SEARCH = listOf(FF5CH, EDGE_ARCHIVE)

    fun searchFor(boardUrl: String?): List<SearchService> = if (boardUrl == null) emptyList() else SEARCH.filter { it.appliesTo(boardUrl) }

    /** この板のスレの過去ログを探せるもの(読めないスレの画面に出す) */
    fun archiveFor(boardUrl: String?): List<SearchService> = searchFor(boardUrl).filter { it.archive }
}
