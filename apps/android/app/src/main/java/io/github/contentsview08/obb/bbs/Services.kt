package io.github.contentsview08.obb.bbs

/**
 * 外部のサイトとの連携(PC 版の packages/connectors/src/services.ts と同じ決まり)。
 * 画面はいまの板で使える連携を並べるだけにし、どの掲示板で使えるかはここの定義(appliesTo)だけで決める。
 * 外部のサイトへは、本人が押したときだけ通信する
 */
object Services {
    /**
     * つなぎ方。BROWSER: ブラウザで開く / CAPTURE: アプリの中で開き、サイトの外へのリンク(スレ・板)を押したらアプリで開く /
     * SEARCH: アプリのスレ検索の画面で、結果をアプリの一覧で出す(RSS など、サイトが用意した読み取りの口があるもの)
     */
    enum class Open { BROWSER, CAPTURE, SEARCH }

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
        // サイトが RSS(?alt=rss)を用意しているので、アプリのスレ検索の画面で結果を出す
        Open.SEARCH,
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

    /**
     * 覚えておいた URL が、この検索先の、この板の検索のページか(PC の isSearchPageOf と同じ)。
     * 同じサイト(scheme + host + port)で、検索の URL の形が板を持つなら(kakolog.info の board)、同じ板のもの
     */
    fun isSearchPageOf(service: SearchService, url: String, boardUrl: String): Boolean = runCatching {
        val u = java.net.URI(url)
        val t = java.net.URI(service.searchUrl("x", boardUrl))
        if (u.scheme != t.scheme || u.host != t.host || u.port != t.port) return@runCatching false
        // 検索の URL の形の欄(言葉・板など)が全部あるものだけ(同じサイトの別のページ、過去ログのスレそのものなどは検索のページではない)
        val keys = t.rawQuery?.split('&')?.map { it.substringBefore('=') }.orEmpty()
        if (!keys.all { k -> u.rawQuery?.split('&')?.any { it.substringBefore('=') == k } == true }) return@runCatching false
        val board = queryParam(t.rawQuery, "board") ?: return@runCatching true
        queryParam(u.rawQuery, "board") == board
    }.getOrDefault(false)

    /** 覚えておいた URL が、同じ言葉で探したときのページか(PC の isSameSearch と同じ。ページ送りや絞り込みは足されていてよい) */
    fun isSameSearch(service: SearchService, url: String, query: String, boardUrl: String): Boolean = isSearchPageOf(service, url, boardUrl) && runCatching {
        val u = java.net.URI(url).rawQuery
        val t = java.net.URI(service.searchUrl(query, boardUrl)).rawQuery ?: return@runCatching true
        t.split('&').map { it.substringBefore('=') }.distinct().all { k -> queryParam(u, k)?.trim() == queryParam(t, k)?.trim() }
    }.getOrDefault(false)

    private fun queryParam(raw: String?, name: String): String? =
        raw?.split('&')?.map { it.split('=', limit = 2) }?.firstOrNull { it[0] == name }?.let { java.net.URLDecoder.decode(it.getOrElse(1) { "" }, "UTF-8") }

    /** 5ch 全体のスレタイ検索の 1 件(ff5ch の RSS から。PC 版の Ff5chHit と同じ) */
    data class Ff5chHit(val url: String, val title: String, val postCount: Int? = null, val createdAt: Long? = null, val boardName: String? = null)

    /** ff5ch の RSS の URL(サイトが用意している読み取りの口) */
    fun ff5chRssUrl(q: String) = "https://ff5ch.syoboi.jp/?q=" + enc(q) + "&alt=rss"

    private val XML_NAMED = mapOf("lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "amp" to "&")

    /** 文字参照を 1 回だけ戻す(PC の decodeEntities と同じ)。数の参照が文字の範囲を外れていたら、そのまま残す */
    private fun decodeEntities(s: String) = Regex("&(lt|gt|quot|apos|amp|#\\d+|#[xX][0-9a-fA-F]+);", RegexOption.IGNORE_CASE).replace(s) { m ->
        val e = m.groupValues[1]
        if (e[0] != '#') return@replace XML_NAMED[e.lowercase()] ?: m.value
        val n = if (e.length > 1 && (e[1] == 'x' || e[1] == 'X')) e.substring(2).toLongOrNull(16) else e.substring(1).toLongOrNull()
        if (n != null && n in 0..0x10FFFF) String(Character.toChars(n.toInt())) else m.value
    }

    /** XML の文字を戻す。CDATA の中は書いたまま(文字参照を戻さない) */
    private fun unescapeXml(s: String): String {
        val out = StringBuilder()
        var i = 0
        for (m in Regex("<!\\[CDATA\\[([\\s\\S]*?)]]>").findAll(s)) {
            out.append(decodeEntities(s.substring(i, m.range.first))).append(m.groupValues[1])
            i = m.range.last + 1
        }
        return out.append(decodeEntities(s.substring(i))).toString()
    }

    /** ff5ch の RSS を読む(PC 版の parseFf5chRss と同じ)。スレの URL は https に */
    fun parseFf5chRss(xml: String): List<Ff5chHit> = Regex("<item>([\\s\\S]*?)</item>").findAll(xml).mapNotNull { m ->
        val item = m.groupValues[1]
        fun tag(name: String) = Regex("<$name[^>]*>([\\s\\S]*?)</$name>").find(item)?.groupValues?.get(1)?.let { unescapeXml(it).trim() }
        val link = tag("guid") ?: tag("link") ?: return@mapNotNull null
        if (!Regex("^https?://[^/]+/test/read\\.cgi/").containsMatchIn(link)) return@mapNotNull null
        val rawTitle = tag("title") ?: ""
        val count = Regex("\\((\\d+)\\)\\s*$").find(rawTitle)
        val at = tag("pubDate")?.let { runCatching { java.time.ZonedDateTime.parse(it, java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME).toInstant().toEpochMilli() }.getOrNull() }
        Ff5chHit(
            link.replaceFirst(Regex("^http://"), "https://"),
            if (count != null) rawTitle.substring(0, count.range.first).trim() else rawTitle,
            count?.groupValues?.get(1)?.toIntOrNull(), at, tag("category")?.ifEmpty { null },
        )
    }.toList()
}

