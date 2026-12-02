package io.github.contentsview08.obb.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * 画像のアップロード(PC 版の host/uploader.ts・hono-bbs の web と同じ考え方)。上げ先は板で決める:
 * - hono-bbs の板: その掲示板の画像の置き場(web の書き込み欄と同じ。受け付け → 置き場へ送る → 確定。Turnstile は書き込みと同じつなぎの Cookie)
 * - ほかの板: 設定の上げ先(uploadHost)。どれも、その置き場が公開している API だけを使う(サイトの画面を自動で操作しない。規約で禁じられている):
 *   - tadaup(既定。ただのうｐろだ。https://tadaup.jp/api/ の公開 API。鍵は仕様ページで配られている共通のもの。画像・動画・音声 100MB まで。削除はページで)
 *   - Pixhost(https://api.pixhost.to/ の API v2。鍵なし。規約 7 条が API からの利用を認め、削除も API にある)。画像だけ・10MB まで
 *   - imgur(https://api.imgur.com)は利用者が登録した Client-ID、imgbb(https://api.imgbb.com)は利用者が登録した API キーで使う
 *   Pixhost に上げられないもの(動画・10MB 超)は tadaup に回す(routeHost)
 * どこに上げても、返ってきた URL を開いて画像が返るかを確かめる(verify)。
 * JPEG・PNG・WebP は描き直して EXIF(撮影場所など)を取り除き、長い辺が決めた大きさを超えれば縮める。GIF・動画はそのまま。
 * 成人向けの画像は、Pixhost(content_type=1)・tadaup(r18=yes)の決まりでそう分類して上げる(Options.adult)
 */
object Uploader {
    private const val PIXHOST = "https://api.pixhost.cc"
    private const val TADAUP = "https://tadaup.jp/wp-json/custom/v1/upload"
    /** tadaup の API の仕様ページ(https://tadaup.jp/api/)で配られている共通の鍵(Basic 認証の user:password)。変わることがあるので、設定で書き換えられる */
    const val TADAUP_DEFAULT_AUTH = "API:AoLU ets7 2zh3 gvqc cTEe BHfp"
    private const val IMGUR = "https://api.imgur.com/3/image"
    private const val IMGBB = "https://api.imgbb.com/1/upload"
    private val USER_AGENT = AppUa.UPLOADER
    private const val MAX_BYTES = 50L * 1024 * 1024
    /** Pixhost は 1 枚 10MB まで。超える画像(と動画)は tadaup に回す */
    const val PIXHOST_MAX_BYTES = 10L * 1024 * 1024

    /** 上げた結果。host は上げ先の名前(知らせに出す)、hostKey は実際に上げた上げ先(routeHost で回したとき設定と違う)。deleteUrl は置き場から消すための URL(deletionOf) */
    data class Result(val url: String, val host: String, val hostKey: String, val deleteUrl: String? = null)

    /** 上げるときの設定(Prefs から) */
    data class Options(val host: String, val imgurClientId: String = "", val imgbbApiKey: String = "", val tadaupAuth: String = "", val adult: Boolean = false)

    /** 上げられなかった。message は人に見せる理由 */
    class UploadException(message: String) : Exception(message)

    /** 画像の隅に描き込む文字(スレタイと URL)。corner は left(左下)か right(右下) */
    class Stamp(val lines: List<String>, val corner: String)

    /** 上げる前に画像を整える(縮める・向きを直す・描き込む)。name・type・中身。maxDimension: 長い辺がこれを超える画像は縮める(0 なら縮めない) */
    suspend fun prepareFor(context: Context, uri: Uri, maxDimension: Int, stamp: Stamp? = null): Triple<String, String, ByteArray> =
        withContext(Dispatchers.IO) { prepare(context, uri, maxDimension, stamp) }

    /** 中身の SHA-256(16 進)。同じ画像の判定に使う */
    fun sha256(bytes: ByteArray): String = java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    /** 整えた画像を上げて URL を返す */
    suspend fun send(name: String, type: String, bytes: ByteArray, honoApi: String?, o: Options): Result {
        if (honoApi != null) return toHono(honoApi, name, type, bytes)
        val host = routeHost(o.host, type, bytes.size.toLong())
        val label = HOSTS.firstOrNull { it.key == host }?.name ?: host
        val up: suspend () -> Pair<String, String?> = when (host) {
            "pixhost" -> { { toPixhost(name, type, bytes, o.adult) } }
            "tadaup" -> { { toTadaup(name, type, bytes, o.tadaupAuth, o.adult) } }
            "imgur" -> { { toImgur(name, type, bytes, o.imgurClientId) } }
            "imgbb" -> { { toImgbb(name, type, bytes, o.imgbbApiKey) } }
            else -> throw UploadException("知らない上げ先です($host)")
        }
        try {
            val (url, deleteUrl) = up()
            verify(url, label)
            return Result(url, label, host, deleteUrl)
        } catch (e: java.io.IOException) {
            throw UploadException("$label: つながりませんでした(${e.message ?: e.javaClass.simpleName})")
        }
    }

    const val DEFAULT_HOST = "tadaup"
    /** 上げ先(設定に出す並び・言葉。PC 版の UPLOAD_HOSTS と同じ)。setting は登録する鍵の名前(なければ登録なしで上げられる) */
    data class HostDef(val key: String, val name: String, val note: String, val setting: String? = null)
    val HOSTS = listOf(
        HostDef("tadaup", "ただのうｐろだ", "登録なし。画像・動画(100MB まで)。国内。削除はページで(削除パスをコピーして開く)"),
        HostDef("pixhost", "Pixhost", "登録なし。画像だけ(10MB まで)。消えない。アプリから消せる。動画はただのうｐろだへ"),
        HostDef("imgur", "imgur", "Client-ID を登録して使う。画像・動画。アプリから消せる", "Client-ID"),
        HostDef("imgbb", "imgbb", "API キーを登録して使う。画像だけ。削除はページで", "API キー"),
    )
    /** 今はない上げ先(catbox・サイトの画面で上げるもの)の保存値は、既定に読み替える */
    fun migrateHost(v: String?): String = if (HOSTS.any { it.key == v }) v!! else DEFAULT_HOST
    /** API で上げるのに登録が要るのに、まだなら理由 */
    fun hostProblem(host: String, imgurClientId: String, imgbbApiKey: String): String? = when {
        host == "imgur" && imgurClientId.isBlank() -> "imgur の Client-ID が登録されていません(設定 → 書き込み → 画像のアップロード)"
        host == "imgbb" && imgbbApiKey.isBlank() -> "imgbb の API キーが登録されていません(設定 → 書き込み → 画像のアップロード)"
        else -> null
    }
    /** このファイルを実際に上げる置き場。Pixhost は画像だけ・10MB までなので、動画と大きい画像は tadaup に回す(縮めたあとの大きさで決める) */
    fun routeHost(host: String, type: String, size: Long): String =
        if (host == "pixhost" && (type.startsWith("video/") || size > PIXHOST_MAX_BYTES)) "tadaup" else host

    /**
     * Pixhost の API v2(https://api.pixhost.to/)。content_type は 0(一般)/ 1(成人向け)。include_manage_url=1 で消すための URL(manage_url)が返る。
     * 返事の show_url は画像のページなので、画像そのもの(pixhostImageUrl)に直して本文へ入れる
     */
    private suspend fun toPixhost(name: String, type: String, bytes: ByteArray, adult: Boolean): Pair<String, String?> {
        if (!type.startsWith("image/")) throw UploadException("Pixhost に上げられるのは画像だけです")
        if (bytes.size > PIXHOST_MAX_BYTES) throw UploadException("Pixhost に上げられるのは 10MB までです")
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("content_type", if (adult) "1" else "0")
            .addFormDataPart("include_manage_url", "1")
            .addFormDataPart("img", name, bytes.toRequestBody(type.toMediaType()))
            .build()
        val res = Http.postMultipart("$PIXHOST/images", body, USER_AGENT, mapOf("Accept" to "application/json"))
        val j = runCatching { JSONObject(String(res.body)) }.getOrNull()
        val show = j?.optString("show_url").orEmpty()
        if (res.status in 200..299 && show.startsWith("https://")) {
            val manage = j?.optString("manage_url")?.takeIf { it.startsWith("https://") }
            return pixhostImageUrl(show, j?.optString("th_url")?.takeIf { it.isNotEmpty() }) to manage
        }
        throw UploadException(explain(res.status, j?.optString("message").orEmpty().ifEmpty { String(res.body) }))
    }

    private val PIXHOST_SHOW = Regex("^https://(?:www\\.)?(pixhost\\.(?:to|cc)|pixho\\.st)/show/(.+)$")
    /**
     * Pixhost の画像そのものの URL。API はページ(show_url)とサムネイル(th_url)を返し、画像そのものは返さないので、
     * ページを 1 回読んで(ブラウザで開くのと同じ GET)、その中の「img<数字>.pixhost.<ドメイン>/images/<同じ道>」を拾う。
     * 読めなければ、サムネイルの決まった形(t1 → img1、thumbs → images)から作る。どちらもだめならページの URL のまま
     */
    suspend fun pixhostImageUrl(showUrl: String, thUrl: String?, get: suspend (String) -> String? = ::getText): String {
        val m = PIXHOST_SHOW.find(showUrl) ?: return showUrl
        val re = Regex("https://img\\d+\\.(?:pixhost\\.(?:to|cc)|pixho\\.st)/images/" + Regex.escape(m.groupValues[2]))
        val html = get(showUrl)
        if (html != null) re.find(html)?.let { return it.value }
        val fromThumb = thUrl?.replace(Regex("^https://t(\\d+)\\.((?:pixhost\\.(?:to|cc)|pixho\\.st))/thumbs/"), "https://img$1.$2/images/")
        return if (fromThumb != null && fromThumb != thUrl) fromThumb else showUrl
    }

    private suspend fun getText(url: String): String? = try {
        val res = Http.get(url, mapOf("User-Agent" to USER_AGENT))
        if (res.status in 200..299) String(res.body) else null
    } catch (e: java.io.IOException) { null }

    /** tadaup の削除パス(削除はページで。開くときにこれをコピーする)。乱数の英数字 */
    private fun newDeletePass(): String {
        val chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        val rnd = java.security.SecureRandom()
        return (1..16).map { chars[rnd.nextInt(chars.length)] }.joinToString("")
    }

    /**
     * ただのうｐろだ の公開 API(https://tadaup.jp/api/)。Basic 認証の鍵は仕様ページで配られている共通のもの(空なら既定)。r18 は yes / no。
     * delete_pass を付けて上げ、消すときは投稿ページ(post_id)でそのパスを入れる(削除の API はまだない)。
     * 返事の url が画像そのもの(新しい形。前は投稿ページだった)。文字列か、複数のときは配列
     */
    private suspend fun toTadaup(name: String, type: String, bytes: ByteArray, auth: String, adult: Boolean): Pair<String, String?> {
        val pass = newDeletePass()
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("r18", if (adult) "yes" else "no")
            .addFormDataPart("delete_pass", pass)
            .addFormDataPart("file[]", name, bytes.toRequestBody(type.toMediaType()))
            .build()
        val cred = java.util.Base64.getEncoder().encodeToString((auth.trim().ifEmpty { TADAUP_DEFAULT_AUTH }).toByteArray())
        val res = Http.postMultipart(TADAUP, body, USER_AGENT, mapOf("Authorization" to "Basic $cred", "Accept" to "application/json"))
        val j = runCatching { JSONObject(String(res.body)) }.getOrNull()
        val url = when (val u = j?.opt("url")) { is String -> u; is org.json.JSONArray -> u.optString(0); else -> "" }
        if (res.status in 200..299 && j?.optBoolean("success") == true && url.startsWith("https://")) {
            val page = j.optString("post_id").takeIf { it.startsWith("https://") }
            return url to page?.let { "$it#delete_pass=$pass" }
        }
        if (res.status == 401 || res.status == 403) throw UploadException("API の鍵が通りませんでした(仕様ページの鍵が変わったかもしれません。設定 → 書き込み → 画像のアップロード)")
        throw UploadException(explain(res.status, j?.optString("message").orEmpty().ifEmpty { String(res.body) }))
    }

    /** imgur: 利用者が登録した Client-ID で、匿名の画像として上げる。返事は JSON(data.link)。data.deletehash で同じ Client-ID から消せる(公式の API) */
    private suspend fun toImgur(name: String, type: String, bytes: ByteArray, clientId: String): Pair<String, String?> {
        if (clientId.isBlank()) throw UploadException("Client-ID が設定されていません(設定 → 書き込み → 画像のアップロード)")
        if (!type.startsWith("image/") && !type.startsWith("video/")) throw UploadException("画像か動画だけを上げられます")
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart(if (type.startsWith("video/")) "video" else "image", name, bytes.toRequestBody(type.toMediaType()))
            .build()
        val res = Http.postMultipart(IMGUR, body, USER_AGENT, mapOf("Authorization" to "Client-ID $clientId"))
        val j = runCatching { JSONObject(String(res.body)) }.getOrNull()
        val data = j?.optJSONObject("data")
        val link = data?.optString("link").orEmpty()
        if (res.status in 200..299 && link.startsWith("https://")) return link to data?.optString("deletehash")?.takeIf { it.isNotEmpty() }?.let { "$IMGUR/$it" }
        val err = data?.opt("error")?.let { e -> (e as? JSONObject)?.optString("message") ?: e.toString() }.orEmpty()
        if (res.status == 403 || res.status == 401) throw UploadException("Client-ID が通りませんでした(${err.ifEmpty { "HTTP ${res.status}" }})")
        throw UploadException(explain(res.status, err))
    }

    /** imgbb: 利用者が登録した API キーで上げる(https://api.imgbb.com/)。返事は JSON(data.url。data.delete_url は消すためのページ。API では消せない) */
    private suspend fun toImgbb(name: String, type: String, bytes: ByteArray, apiKey: String): Pair<String, String?> {
        if (apiKey.isBlank()) throw UploadException("API キーが設定されていません(設定 → 書き込み → 画像のアップロード)")
        if (!type.startsWith("image/")) throw UploadException("imgbb に上げられるのは画像だけです")
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("image", name, bytes.toRequestBody(type.toMediaType()))
            .build()
        val res = Http.postMultipart("$IMGBB?key=${java.net.URLEncoder.encode(apiKey, "UTF-8")}", body, USER_AGENT)
        val j = runCatching { JSONObject(String(res.body)) }.getOrNull()
        val url = j?.optJSONObject("data")?.optString("url").orEmpty()
        if (res.status in 200..299 && url.startsWith("https://")) return url to j?.optJSONObject("data")?.optString("delete_url")?.takeIf { it.startsWith("https://") }
        val err = j?.opt("error")?.let { e -> (e as? JSONObject)?.optString("message") ?: e.toString() }.orEmpty()
        if (res.status == 403 || res.status == 401) throw UploadException("API キーが通りませんでした(${err.ifEmpty { "HTTP ${res.status}" }})")
        throw UploadException(explain(res.status, err))
    }

    /**
     * 上げた画像を置き場から消す手立て(履歴の deleteUrl から)。
     * - Api: アプリから消せる(Pixhost の manage_url・imgur の deletehash。どちらも公式の API)
     * - Page: 置き場の削除ページを開いて消す(imgbb の delete_url・tadaup の投稿ページ。tadaup は削除パスを一緒に渡す)
     */
    sealed class Deletion(val host: String) {
        class Api(host: String) : Deletion(host)
        class Page(host: String, val url: String, val pass: String? = null) : Deletion(host)
    }
    /** Pixhost のドメイン(manage_url の形は公開されていないので、Pixhost のどのドメインでも「最後の区切りがトークン」として扱う。Pixhost の delete_url は manage_url だけ) */
    private val PIXHOST_MANAGE = Regex("^https://(?:[a-z0-9-]+\\.)*(?:pixhost\\.(?:to|cc)|pixho\\.st)/.*")
    private val IMGUR_DELETE = Regex("^https://api\\.imgur\\.com/3/image/[^/?#]+$")
    private val TADAUP_PAGE = Regex("^(https://tadaup\\.jp/[^#]*)#delete_pass=([^&#]+)$")
    fun deletionOf(deleteUrl: String?): Deletion? {
        if (deleteUrl.isNullOrEmpty()) return null
        if (PIXHOST_MANAGE.matches(deleteUrl)) return Deletion.Api("Pixhost")
        if (IMGUR_DELETE.matches(deleteUrl)) return Deletion.Api("imgur")
        TADAUP_PAGE.find(deleteUrl)?.let { return Deletion.Page("ただのうｐろだ", it.groupValues[1], it.groupValues[2]) }
        if (deleteUrl.startsWith("https://ibb.co/")) return Deletion.Page("imgbb", deleteUrl)
        return Deletion.Page("置き場", deleteUrl)
    }

    /**
     * 置き場から消す(deletionOf が Api のもの)。
     * Pixhost: POST /management/{token}/delete(トークンは manage_url の最後の区切り。消すと失効する)。imgur: DELETE /3/image/{deletehash}(Client-ID が要る)
     */
    suspend fun delete(deleteUrl: String, imgurClientId: String) {
        val d = deletionOf(deleteUrl) as? Deletion.Api ?: throw UploadException("この置き場は、削除ページで消します")
        val res = try {
            if (d.host == "Pixhost") {
                // トークンは manage_url の最後の区切り(? や # の前)
                val token = deleteUrl.substringBefore('?').substringBefore('#').trimEnd('/').substringAfterLast('/')
                Http.postForm("$PIXHOST/management/${java.net.URLEncoder.encode(token, "UTF-8")}/delete", ByteArray(0), mapOf("Accept" to "application/json"))
            } else {
                if (imgurClientId.isBlank()) throw UploadException("imgur の Client-ID が登録されていません(設定 → 書き込み → 画像のアップロード)")
                Http.delete(deleteUrl, mapOf("Authorization" to "Client-ID $imgurClientId", "Accept" to "application/json"))
            }
        } catch (e: java.io.IOException) {
            throw UploadException("つながりませんでした(${e.message ?: e.javaClass.simpleName})")
        }
        // 410 は「もう消えている(か鍵が失効している)」。消えた扱いにして履歴から外せるようにする
        if (res.status in 200..299 || res.status == 410) return
        if (res.status == 404) throw UploadException("置き場に見つかりません(もう消えているか、消すための鍵が違います)")
        throw UploadException("消せませんでした(HTTP ${res.status})")
    }

    /**
     * 画像の隅(左下か右下)に文字を描き込む(PC 版の utils/stampImage.ts と同じ見た目)。
     * 文字の大きさは幅の 2.2%(12px から)。半透明の黒い帯の上に白い字。長い行は後ろを「…」で省く
     */
    private fun stampOn(src: Bitmap, stamp: Stamp): Bitmap {
        val bmp = if (src.isMutable) src else src.copy(Bitmap.Config.ARGB_8888, true).also { src.recycle() }
        val canvas = android.graphics.Canvas(bmp)
        val size = maxOf(12f, bmp.width * 0.022f)
        val pad = size * 0.6f
        val lineH = size * 1.35f
        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { textSize = size; color = android.graphics.Color.WHITE }
        val maxW = bmp.width - pad * 4
        val fit = { t: String ->
            var s = t.trim()
            if (paint.measureText(s) <= maxW) s
            else { while (s.length > 1 && paint.measureText("$s…") > maxW) s = s.dropLast(1); "$s…" }
        }
        val lines = stamp.lines.map { it.trim() }.filter { it.isNotEmpty() }.map(fit)
        val boxW = lines.maxOf { paint.measureText(it) } + pad * 2
        val boxH = lineH * lines.size + pad * 2 - (lineH - size)
        val x = if (stamp.corner == "left") pad else bmp.width - pad - boxW
        val y = bmp.height - pad - boxH
        canvas.drawRect(x, y, x + boxW, y + boxH, android.graphics.Paint().apply { color = android.graphics.Color.argb(140, 0, 0, 0) })
        paint.textAlign = if (stamp.corner == "left") android.graphics.Paint.Align.LEFT else android.graphics.Paint.Align.RIGHT
        val tx = if (stamp.corner == "left") x + pad else x + boxW - pad
        lines.forEachIndexed { i, t -> canvas.drawText(t, tx, y + pad + size + lineH * i, paint) }
        return bmp
    }

    /** hono-bbs の画像の置き場: 受け付け(署名付きの送り先をもらう)→ 置き場へ送る → 確定(公開の URL をもらう) */
    private suspend fun toHono(api: String, name: String, type: String, bytes: ByteArray): Result {
        if (!type.startsWith("image/")) throw UploadException("この掲示板に上げられるのは画像だけです")
        val req = JSONObject().put("contentType", type).put("filename", name).put("size", bytes.size).toString()
        val r1 = Http.postJson("$api/upload/request", req)
        val j1 = runCatching { JSONObject(String(r1.body)) }.getOrNull()
        if (r1.status !in 200..299) throw UploadException(honoError(r1.status, j1))
        val d1 = j1?.optJSONObject("data") ?: throw UploadException("掲示板の返事を読めませんでした(HTTP ${r1.status})")
        // 同じ画像がもう置いてあれば、その URL を使う(送らない)
        if (d1.optBoolean("deduplicated")) return Result(d1.getString("url").also { verify(it, "この掲示板") }, "この掲示板", "board")
        val put = Http.put(d1.getString("uploadUrl"), bytes, d1.optString("contentType", type))
        if (put.status !in 200..299) throw UploadException("置き場に送れませんでした(HTTP ${put.status})")
        val r2 = Http.postJson("$api/upload/confirm/${d1.getString("imageId")}", "{}")
        val j2 = runCatching { JSONObject(String(r2.body)) }.getOrNull()
        if (r2.status !in 200..299) throw UploadException(honoError(r2.status, j2))
        val url = j2?.optJSONObject("data")?.optString("url").orEmpty()
        if (url.isEmpty()) throw UploadException("掲示板の返事に画像の URL がありませんでした")
        verify(url, "この掲示板")
        return Result(url, "この掲示板", "board")
    }

    private fun honoError(status: Int, j: JSONObject?): String {
        val error = j?.optString("error").orEmpty()
        if (error == "TURNSTILE_REQUIRED" || error == "TURNSTILE_INVALID")
            return "画像を上げるには、人の確認(Turnstile)が要ります。一度書き込んで確認を済ませてから、もう一度上げてください"
        val msg = j?.optString("message").orEmpty()
        return if (msg.isNotEmpty()) "$msg(HTTP $status)" else "掲示板が受け付けませんでした(HTTP $status)"
    }

    /**
     * 上げた URL が本当に開けるかを確かめる。画像・動画の種類で返ってこなければ、上げられなかったとみなす
     * (置き場の不具合で、URL だけ返して中身がないことがある)。確かめの通信そのものが通らないときは、上げられたとみなす
     */
    private suspend fun verify(url: String, host: String) {
        val res = try { Http.head(url, USER_AGENT) } catch (e: java.io.IOException) { return }
        val type = res.headers["content-type"].orEmpty()
        if (res.status !in 200..299) throw UploadException("上げた URL を開くと HTTP ${res.status} でした(${host} の置き場の不具合)")
        if (!type.startsWith("image/") && !type.startsWith("video/") && type != "application/octet-stream")
            throw UploadException("上げた URL を開いても画像が返りませんでした(${type.ifEmpty { "種類なし" }}。${host} の置き場の不具合)")
    }

    /** 置き場の返事を、人に分かる言葉にする */
    private fun explain(status: Int, text: String): String {
        val t = text.take(200)
        return when {
            t.contains("paused", true) && t.contains("storage", true) -> "今は受け付けを止めています(置き場の不具合。「$t」)"
            status == 413 || t.contains("too large", true) -> "ファイルが大きすぎます"
            status == 414 -> "この形式の画像は受け付けません"
            status == 429 -> "続けて上げすぎました。少し待ってから上げてください"
            status in 500..599 -> "置き場が落ちています(HTTP $status)"
            t.isEmpty() -> "HTTP $status"
            t.startsWith("<") -> "受け付けませんでした(HTTP $status)"
            else -> "$t(HTTP $status)"
        }
    }

    private fun readUpTo(input: java.io.InputStream, limit: Long): ByteArray {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(64 * 1024)
        while (out.size() < limit) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
        }
        return out.toByteArray()
    }

    private fun prepare(context: Context, uri: Uri, maxDimension: Int, stamp: Stamp?): Triple<String, String, ByteArray> {
        val cr = context.contentResolver
        val type = cr.getType(uri) ?: "application/octet-stream"
        if (!type.startsWith("image/") && !type.startsWith("video/")) throw UploadException("画像か動画だけを上げられます")
        // 上限を超えると分かった所で読むのをやめる(大きな動画でメモリを使い切らないように)
        val raw = cr.openInputStream(uri)?.use { readUpTo(it, MAX_BYTES + 1) } ?: throw UploadException("ファイルを読めませんでした")
        if (raw.size > MAX_BYTES) throw UploadException("このアプリから上げられるのは 50MB までです")
        val format = when (type) {
            "image/jpeg" -> Bitmap.CompressFormat.JPEG
            "image/png" -> Bitmap.CompressFormat.PNG
            "image/webp" -> Bitmap.CompressFormat.WEBP_LOSSY
            else -> return Triple("file.${type.substringAfter('/')}", type, raw)
        }
        // 大きな写真をそのままの大きさで読むと、1 枚で数十 MB を使い、何枚も続けて上げるとメモリが足りなくなる。
        // 先に大きさだけ読み、縮める先を下回らない所まで間引いて読む(最後に正確な大きさへ縮める)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
        val longSide = maxOf(bounds.outWidth, bounds.outHeight)
        var sample = 1
        if (maxDimension > 0) while (longSide / (sample * 2) >= maxDimension) sample *= 2
        // 描き直す(EXIF は付かなくなる)。JPEG の向き(EXIF の Orientation)は、描き直すと失われるので先に回しておく
        var bmp = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw UploadException("画像を読めませんでした")
        val rotation = runCatching {
            when (android.media.ExifInterface(raw.inputStream()).getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION, 1)) {
                android.media.ExifInterface.ORIENTATION_ROTATE_90 -> 90
                android.media.ExifInterface.ORIENTATION_ROTATE_180 -> 180
                android.media.ExifInterface.ORIENTATION_ROTATE_270 -> 270
                else -> 0
            }
        }.getOrDefault(0)
        if (rotation != 0) {
            val m = android.graphics.Matrix().apply { postRotate(rotation.toFloat()) }
            bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true).also { if (it !== bmp) bmp.recycle() }
        }
        val long = maxOf(bmp.width, bmp.height)
        if (maxDimension > 0 && long > maxDimension) {
            val s = maxDimension.toFloat() / long
            bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * s).toInt(), (bmp.height * s).toInt(), true).also { if (it !== bmp) bmp.recycle() }
        }
        if (stamp != null && stamp.lines.any { it.isNotBlank() }) bmp = stampOn(bmp, stamp)
        val out = ByteArrayOutputStream()
        bmp.compress(format, 90, out)
        bmp.recycle()
        val ext = when (format) { Bitmap.CompressFormat.JPEG -> "jpg"; Bitmap.CompressFormat.PNG -> "png"; else -> "webp" }
        return Triple("image.$ext", type, out.toByteArray())
    }
}
