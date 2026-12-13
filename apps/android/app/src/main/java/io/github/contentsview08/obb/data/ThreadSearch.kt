package io.github.contentsview08.obb.data

import io.github.contentsview08.obb.bbs.ThreadSummary
import io.github.contentsview08.obb.bbs.siteDomain

/**
 * スレ検索(PC 版の utils/threadSearch.ts と同じ決まり)。いくつかの検索先(お気に入り板・5ch 全板・この先足す API)を束ねた 1 つの検索。
 * 検索先ごとに分けては見せない(人が気にするのは「何が出たか」)。同じスレは 1 つにまとめ、行には「どのサイトのどの板のスレか」を出す
 */
object ThreadSearch {
    /** 検索先(id・名前・範囲を選ぶところに添える説明) */
    data class Source(val id: String, val name: String, val note: String)

    /** 選べる検索先。足すときはここと、AppViewModel.searchFavorites の走らせ方に足す */
    val SOURCES = listOf(
        Source("favorites", "お気に入り板", "お気に入りの板のスレ一覧から探します"),
        Source("ff5ch", "5ch 全板", "5ch 全体のスレタイ検索(ff5ch)。探すときだけ取りに行きます"),
    )

    /** 既定の範囲(お気に入り板だけ) */
    val DEFAULT = listOf("favorites")

    /** 保存した範囲を、いまある検索先だけにする(空なら既定) */
    fun sourcesOf(saved: String): List<String> {
        val known = SOURCES.map { it.id }.toSet()
        return saved.split(',').filter { it in known }.distinct().ifEmpty { DEFAULT }
    }

    /** 見つかったスレ 1 つ。thread はアプリで持っているスレ一覧から来たもの、url は外部の検索から来たもの(開くときに使う) */
    data class Hit(
        val key: String, val title: String, val thread: ThreadSummary? = null, val url: String? = null,
        val boardName: String? = null, val site: String, val postCount: Int? = null, val createdAt: Long? = null,
    )

    /** スレを見分ける鍵: サイトのドメイン + 板 + スレの番号(5ch は板のサーバーの違い・http と https・5ch.net と 5ch.io を見ない) */
    fun hitKey(boardUrl: String, key: String): String {
        val board = boardUrl.trimEnd('/').substringAfterLast('/')
        return "${siteDomain(boardUrl.replace(Regex("^(https?://[^/]*\\.)5ch\\.net"), "$15ch.io"))}/$board/$key"
    }

    /** スレの URL(…/test/read.cgi/板/番号/)から、板の URL とスレの番号 */
    fun splitThreadUrl(url: String): Pair<String, String>? {
        val m = Regex("^(https?://[^/]+(?:/[^?#]*?)?)/test/read\\.cgi/([^/?#]+)/(\\d+)").find(url) ?: return null
        return "${m.groupValues[1]}/${m.groupValues[2]}/" to m.groupValues[3]
    }

    /** サイトの名前(行に出す) */
    fun siteLabel(url: String): String {
        val d = siteDomain(url)
        return mapOf(
            "5ch.io" to "5ch", "5ch.net" to "5ch", "bbspink.com" to "BBSPINK", "eddibb.cc" to "エッヂ",
            "shitaraba.net" to "したらば", "machi.to" to "まちBBS", "2chan.net" to "ふたば",
        )[d] ?: d
    }

    /** 見つかったものを足す。同じスレは 1 つにまとめ、分かっていることを寄せる(レス数は大きい方) */
    fun merge(list: List<Hit>, add: List<Hit>): List<Hit> {
        val byKey = LinkedHashMap<String, Hit>()
        for (h in list) byKey[h.key] = h
        for (h in add) {
            val old = byKey[h.key]
            byKey[h.key] = if (old == null) h else old.copy(
                thread = old.thread ?: h.thread, url = old.url ?: h.url, title = old.title.ifEmpty { h.title },
                boardName = old.boardName ?: h.boardName,
                postCount = maxOf(old.postCount ?: 0, h.postCount ?: 0).takeIf { it > 0 },
                createdAt = old.createdAt ?: h.createdAt,
            )
        }
        return byKey.values.toList()
    }

    /** 勢い(1 日あたりのレス数。スレ一覧の momentum と同じ)。レス数か時刻が分からなければ -1(後ろ) */
    fun momentum(h: Hit, now: Long): Double {
        val n = h.postCount ?: return -1.0
        val c = h.createdAt ?: return -1.0
        return n / (maxOf(now - c, 60_000L) / 86_400_000.0)
    }

    /** 並べる: new・old は立った時刻の新しい順・古い順、posts はレス数の多い順、speed は勢い順。分からないものは後ろ */
    fun sort(list: List<Hit>, by: String, now: Long = System.currentTimeMillis()): List<Hit> = when (by) {
        "posts" -> list.sortedByDescending { it.postCount ?: 0 }
        "speed" -> list.sortedByDescending { momentum(it, now) }
        // 古い順。時刻の分からないものは後ろ
        "old" -> list.sortedBy { it.createdAt ?: Long.MAX_VALUE }
        else -> list.sortedByDescending { it.createdAt ?: 0 }
    }

    /**
     * 板を見分ける鍵(絞り込みに使う。PC の hitBoardKey と同じ)。スレの鍵の「サイトのドメイン/板」の部分。
     * 板の名前で見分けると、お気に入り板の別名と 5ch 全板の板名が違うとき、同じ板が 2 つに分かれる。鍵が形どおりでなければサイト + 板の名前
     */
    fun boardKey(h: Hit): String = h.key.lastIndexOf('/').takeIf { it > 0 }?.let { h.key.substring(0, it) } ?: "${h.site}\t${h.boardName ?: ""}"

    data class BoardCount(val key: String, val site: String, val name: String, val count: Int)

    /** 結果に出てくる板と、その件数(件数の多い順) */
    fun boardsOf(list: List<Hit>): List<BoardCount> =
        list.groupBy { boardKey(it) }.map { (k, v) -> BoardCount(k, v[0].site, v[0].boardName ?: "(板の名前なし)", v.size) }
            .sortedWith(compareByDescending<BoardCount> { it.count }.thenBy { it.name })

    /** レス数の下限の選び先(PC の MIN_POSTS_CHOICES と同じ) */
    val MIN_POSTS_CHOICES = listOf(0, 10, 50, 100, 300, 500, 1000)

    /** 絞り込み: 板(鍵。空ならすべて)と、レス数の下限(0 なら絞らない。レス数が分からないものは外す) */
    fun filter(list: List<Hit>, board: String, minPosts: Int): List<Hit> =
        list.filter { (board.isEmpty() || boardKey(it) == board) && (minPosts <= 0 || (it.postCount ?: -1) >= minPosts) }
}
