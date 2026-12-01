package io.github.contentsview08.obb.sync.engine

import io.github.contentsview08.obb.sync.SyncKeys

// 同期の置き場の差し替え口(docs/sync-drive.md 7.2)。PC 版の packages/sync/src/engine/remote.ts の写し。
// エンジンは周の順・リベース・作り直し・待ちだけを持ち、置き場とのやりとりはここを通す

/**
 * version はエンジンが「since との大小」と「0 か 0 でないか」にしか使わない(Drive は端末の中だけの通番を返す)
 */
interface SyncRemote {
    /** 置き場からの間隔の指示。指示を返さない置き場はいつも null */
    val pace: SyncPace?

    /** 送る前に読まなくてよいか。Drive は書き込みがぶつからない(409 がない)ので、送るだけの周で変更の一覧とダウンロードを省く */
    val pushWithoutPull: Boolean get() = false

    /** 容量を超えたとき、外さずに待つ長さ(ms)。null なら古い閲覧履歴から外す */
    val quotaWaitMs: Long? get() = null

    /** 1 回の送信に入れる上限。null なら SyncConfig.PUSH_BATCH_RECORDS・PUSH_BATCH_BYTES */
    val pushBatch: PushBatch? get() = null

    /** 変化の確認。変化がなければ version が null(304 と同じ) */
    suspend fun head(etag: String?): HeadResult

    /** since = 0 は全件 */
    suspend fun changes(since: Long): ChangesPage

    suspend fun pushRecords(requestId: String, records: List<Map<String, Any?>>): PushResponse

    /** 作った(または見つけた)領域の epoch */
    suspend fun createSpace(): String

    /** 周が通った最後に呼ぶ片づけ(Drive のまとめ直しなど)。失敗は周の失敗にする */
    suspend fun maintain() {}
}

class PushBatch(val records: Int, val bytes: Long)

class RemoteContext(val db: SyncSql, val keys: SyncKeys, val spaceId: String, val deviceId: String, val now: () -> Long)

/** 周ごと(と確認ごと)に作る。周をまたいで持つ値は同期の表に置く */
typealias SyncRemoteFactory = (RemoteContext) -> SyncRemote
