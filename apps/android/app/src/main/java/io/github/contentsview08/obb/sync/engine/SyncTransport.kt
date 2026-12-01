package io.github.contentsview08.obb.sync.engine


// 置き場との通信の口(HTTP の要求と応答の形)と、置き場(SyncRemote.kt)が返す値の形。PC 版の engine/transport.ts と同じ。
// 実物の HTTP は差し替えで渡す。リダイレクトは実装が断る(トークンが別の先へ渡らないように)。
// 前は自前の同期サーバーの API(SyncApi)もここにあったが、置き場は Google ドライブだけになった(docs/sync-drive.md 7.4)

/** timeoutMs は要求の全体の上限、idleTimeoutMs は無通信がこれだけ続いたら打ち切る時間 */
class SyncRequest(val method: String, val url: String, val headers: Map<String, String>, val body: String?, val maxBytes: Int, val timeoutMs: Long, val idleTimeoutMs: Long = timeoutMs)

class SyncResponse(val status: Int, val body: String, val headers: Map<String, String> = emptyMap())

/** 応答が上限を超えた。通信の失敗と分ける(オフラインに見せない) */
class SyncResponseTooLarge : Exception("too_large")

/** 実装はリダイレクトをたどらず Cookie を持たない(同期専用の OkHttpClient)。通信できないときは例外を投げる */
fun interface SyncTransport {
    suspend fun send(req: SyncRequest): SyncResponse
}

class SyncApiError(val kind: String, val status: Int = 0, val code: String = "", val detail: Map<String, Any?>? = null) : Exception(if (code.isEmpty()) kind else "$kind:$code")

/**
 * commit は読んだ分と同じバッチで書く、置き場の続きの控え(Drive の token など)。書き終える前に落ちたら次も同じ所から読む。
 * bad は開く前に捨てたもの(bad_counts の理由)
 */
class ChangesPage(
    val records: List<Map<String, Any?>>,
    val head: Long,
    val more: Boolean,
    val epoch: String,
    val gcFloor: Long,
    val commit: List<SqlStatement> = emptyList(),
    val bad: List<String> = emptyList(),
)

class PushResult(val recordId: String, val status: Long, val version: Long?, val record: Map<String, Any?>?)

class PushResponse(val results: List<PushResult>, val epoch: String, val gcFloor: Long)

/** version が null は 304 */
class HeadResult(val version: Long?, val epoch: String? = null, val gcFloor: Long? = null)
