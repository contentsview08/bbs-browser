package io.github.contentsview08.obb.data

import org.json.JSONObject

/**
 * 新しい版の確かめ(PC 版の host/update.ts と同じく、GitHub の最新のリリースを見る。公開リポジトリなのでトークンは要らない)。
 * APK はリリースの OBB-x.y.z.apk。入れ替えはしない(ブラウザで落として、本人が入れる)
 */
object AppUpdate {
    private const val REPO = "contentsview08/bbs-browser"
    /** 落としてよい APK の場所(このリポジトリのリリースだけ。ほかの URL は開かない) */
    private const val DOWNLOAD_PREFIX = "https://github.com/$REPO/releases/download/"
    /** 確かめる間隔(設定を開くたびに GitHub へ行かない) */
    const val CHECK_INTERVAL_MS = 6L * 60 * 60 * 1000

    /** version はタグから v を除いたもの。apkUrl は APK があればその URL */
    data class Release(val version: String, val apkUrl: String?, val pageUrl: String)

    /** 最新のリリース。取れなければ例外 */
    suspend fun latest(): Release {
        val res = Http.get("https://api.github.com/repos/$REPO/releases/latest", mapOf("Accept" to "application/vnd.github+json", "X-GitHub-Api-Version" to "2022-11-28"))
        if (res.status == 404) error("リリースが見つかりません")
        if (res.status !in 200..299) error("GitHub から取れませんでした(${res.status})")
        return parse(String(res.body, Charsets.UTF_8))
    }

    internal fun parse(json: String): Release {
        val o = JSONObject(json)
        val version = o.getString("tag_name").removePrefix("v").removePrefix("V")
        val assets = o.optJSONArray("assets")
        var apk: String? = null
        if (assets != null) for (i in 0 until assets.length()) {
            val a = assets.getJSONObject(i)
            val url = a.optString("browser_download_url")
            if (a.optString("name").endsWith(".apk", ignoreCase = true) && url.startsWith(DOWNLOAD_PREFIX)) { apk = url; break }
        }
        val page = o.optString("html_url").takeIf { it.startsWith("https://github.com/$REPO/") } ?: "https://github.com/$REPO/releases/latest"
        return Release(version, apk, page)
    }

    /** a が b より新しいか(0.1.20 > 0.1.19。数でない所は 0 とみなす) */
    fun isNewer(a: String, b: String): Boolean {
        val x = a.split('.', '-').map { it.toIntOrNull() ?: 0 }
        val y = b.split('.', '-').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(x.size, y.size)) {
            val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
            if (d != 0) return d > 0
        }
        return false
    }

    /** 覚えておく形(prefs の 1 つの文字に) */
    fun encode(r: Release) = JSONObject().put("v", r.version).put("apk", r.apkUrl ?: "").put("page", r.pageUrl).toString()
    fun decode(s: String): Release? = runCatching {
        val o = JSONObject(s)
        Release(o.getString("v"), o.optString("apk").ifEmpty { null }?.takeIf { it.startsWith(DOWNLOAD_PREFIX) }, o.getString("page"))
    }.getOrNull()
}
