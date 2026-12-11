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
    class SearchService(val id: String, val label: String, val source: String, val appliesTo: (String) -> Boolean, val searchUrl: (String) -> String, val open: Open)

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

    val SEARCH = listOf(FF5CH)

    fun searchFor(boardUrl: String?): List<SearchService> = if (boardUrl == null) emptyList() else SEARCH.filter { it.appliesTo(boardUrl) }
}
