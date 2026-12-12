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
    class SearchService(val id: String, val label: String, val source: String, val appliesTo: (String) -> Boolean, /** 言葉と、いまの板の URL から */ val searchUrl: (String, String) -> String, val open: Open, val archive: Boolean = false)

    /** 5ch の板か(5ch.net・5ch.io。bbspink は ff5ch の対象ではない) */
    private fun is5ch(url: String): Boolean {
        val host = runCatching { java.net.URI(url).host }.getOrNull()?.lowercase() ?: return false
        return Regex("(^|\\.)5ch\\.(net|io)$").containsMatchIn(host)
    }

    /** ff5ch(ff5ch.syoboi.jp): 5ch のスレタイ検索。規約の記載はないので、相手のページをそのまま開くだけにする */
    val FF5CH = SearchService(
        "ff5ch", "5ch 全体で探す", "ff5ch", ::is5ch,
        { q, _ -> "https://ff5ch.syoboi.jp/?q=" + enc(q) },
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
        { q, _ -> "https://eddiarchive3rd.boy.jp/?keyword=" + enc(q) },
        Open.CAPTURE, archive = true,
    )

    /** URL の値として(空白は %20。PC 版の encodeURIComponent と同じ) */
    private fun enc(q: String) = java.net.URLEncoder.encode(q.trim(), "UTF-8").replace("+", "%20")

    /** 5ch の板の名前(URL の板の部分。スレの URL なら read.cgi の次) */
    fun boardDirOf(url: String): String? {
        val parts = runCatching { java.net.URI(url).path }.getOrNull()?.split('/')?.filter { it.isNotEmpty() } ?: return null
        val i = parts.indexOf("read.cgi")
        return (if (i >= 0) parts.getOrNull(i + 1) else parts.firstOrNull())?.ifEmpty { null }
    }

    /** kakolog.info: 5ch の過去ログの検索。開いている板の過去ログを探す(board=板の名前)。robots.txt が自動の読み取りを断っているので、検索の窓で見るだけ */
    val KAKOLOG = SearchService(
        "kakolog", "この板の過去ログで探す", "kakolog.info", { u -> is5ch(u) && boardDirOf(u) != null },
        { q, board -> "https://kakolog.info/search?q=" + enc(q) + (boardDirOf(board)?.let { "&board=" + enc(it) } ?: "") },
        Open.CAPTURE, archive = true,
    )

    val SEARCH = listOf(FF5CH, KAKOLOG, EDGE_ARCHIVE)

    fun searchFor(boardUrl: String?): List<SearchService> = if (boardUrl == null) emptyList() else SEARCH.filter { it.appliesTo(boardUrl) }

    /** この板のスレの過去ログを探せるもの(読めないスレの画面に出す) */
    fun archiveFor(boardUrl: String?): List<SearchService> = searchFor(boardUrl).filter { it.archive }
}
