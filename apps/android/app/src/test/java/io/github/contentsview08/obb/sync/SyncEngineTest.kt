package io.github.contentsview08.obb.sync

import io.github.contentsview08.obb.bbs.ThreadSummary
import io.github.contentsview08.obb.data.UserOps
import io.github.contentsview08.obb.sync.adapters.FavoriteThreadAdapter
import io.github.contentsview08.obb.sync.adapters.HistoryHost
import io.github.contentsview08.obb.sync.adapters.historyAdapters
import io.github.contentsview08.obb.sync.engine.DriveRemoteOptions
import io.github.contentsview08.obb.sync.engine.SqlStatement
import io.github.contentsview08.obb.sync.engine.SyncSql
import io.github.contentsview08.obb.sync.adapters.ResolvedBoard
import io.github.contentsview08.obb.sync.engine.SyncEngine
import io.github.contentsview08.obb.sync.engine.driveRemote
import io.github.contentsview08.obb.sync.engine.pushedRun
import io.github.contentsview08.obb.sync.engine.PushResult
import io.github.contentsview08.obb.sync.engine.SyncKeyMaterial
import io.github.contentsview08.obb.sync.engine.SyncKeyStore
import io.github.contentsview08.obb.sync.engine.SyncRequest
import io.github.contentsview08.obb.sync.engine.SyncResponse
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.concurrent.atomic.AtomicInteger

// 共通シナリオに載せない、スマホの同時実行の決まり。置き場は偽の Drive(FakeDrive.kt)。PC 版の engine.test.ts と同じ場面
class SyncEngineTest {
    private class Keys : SyncKeyStore {
        var value: SyncKeyMaterial? = null
        override suspend fun load() = value
        override suspend fun save(v: SyncKeyMaterial) {
            value = v
        }
        override suspend fun clear() {
            value = null
        }
    }

    /** 変更の一覧(changes.list)の要求か。確認(changes/startPageToken)は数えない */
    private fun isPull(r: SyncRequest) = r.method == "GET" && r.url.contains("/changes?")

    /** 置き場を読む要求(一覧・変更の一覧・ダウンロード)か。確認(startPageToken)は数えない */
    private fun isRead(r: SyncRequest) = r.method == "GET" && !r.url.contains("startPageToken")

    private fun engine(db: SyncSql, now: () -> Long, send: suspend (SyncRequest) -> SyncResponse) = engineWith(db, now, false, send)

    private fun engineWith(db: SyncSql, now: () -> Long, history: Boolean, send: suspend (SyncRequest) -> SyncResponse) = SyncEngine(
        db = db,
        keyStore = Keys(),
        remote = driveRemote(DriveRemoteOptions({ send(it) }, { FAKE_DRIVE_TOKEN })),
        adapters = if (history) historyAdapters(db, HistoryHost({ ResolvedBoard(it, "2ch-compat") }, { 0 }, { "r" })) else listOf(FavoriteThreadAdapter(db) { ResolvedBoard(it, "2ch-compat") }),
        now = now,
        newDeviceId = { "dev" },
    )

    private fun call(s: FakeDrive, r: SyncRequest): SyncResponse = s.handle(r.method, r.url, r.headers, r.body)

    @Test fun 走っている間のきっかけはもう1周にまとまり通信が重ならない() = runBlocking {
        val now = 1_800_000_000_000L
        val s = FakeDrive { now }
        val gate = CompletableDeferred<Unit>()
        val active = AtomicInteger()
        var peak = 0
        val pulls = AtomicInteger()
        val entered = CompletableDeferred<Unit>()
        val db = JdbcSyncSql.open()
        val e = engine(db, { now }) { r ->
            val n = active.incrementAndGet()
            synchronized(this@SyncEngineTest) { peak = maxOf(peak, n) }
            if (isPull(r)) pulls.incrementAndGet()
            entered.complete(Unit)
            gate.await()
            call(s, r).also { active.decrementAndGet() }
        }
        e.pair(ByteArray(32) { 7 })
        val first = async(Dispatchers.Default) { e.runCycle(true) }
        entered.await()
        val others = List(3) { async(Dispatchers.Default) { e.runCycle(true) } }
        // 後の 3 つが印を付けるのを待ってから通す
        Thread.sleep(200)
        gate.complete(Unit)
        (others + first).forEach { it.await() }
        assertEquals(1, peak)
        // 初回の周と、まとまった 1 周だけ読む(4 つのきっかけで 4 周にはならない)
        assertEquals(true, pulls.get() <= 2)
        db.close()
    }

    @Test fun leaveは走っている周の終わりを待ち周はあとで表を書かない() = runBlocking {
        val now = 1_800_000_000_000L
        val s = FakeDrive { now }
        val db = JdbcSyncSql.open()
        val gate = CompletableDeferred<Unit>()
        val entered = CompletableDeferred<Unit>()
        var reads = 0
        val e = engine(db, { now }) { r ->
            if (isRead(r)) {
                reads++
                entered.complete(Unit)
                gate.await()
            }
            call(s, r)
        }
        e.pair(ByteArray(32) { 7 })
        val cycle = async(Dispatchers.Default) { e.runCycle(true) }
        entered.await()
        val leaving = async(Dispatchers.Default) { e.leave() }
        // leave が周を待っている間に来たきっかけも、表を消す前には走らない
        Thread.sleep(100)
        assertEquals(false, leaving.isCompleted)
        val during = async(Dispatchers.Default) { e.runCycle(true) }
        Thread.sleep(100)
        gate.complete(Unit)
        leaving.await()
        // leave が終わったあとは読み直さない
        val after = reads
        cycle.await()
        assertEquals("off", during.await().state)
        assertEquals(0L, db.query("SELECT COUNT(*) AS n FROM sync_records")[0]["n"])
        assertEquals(0L, db.query("SELECT COUNT(*) AS n FROM sync_state")[0]["n"])
        assertEquals(after, reads)
        assertEquals("off", e.state)
        db.close()
    }

    @Test fun 止めると周は次の区切りで抜け先の通信をしない() = runBlocking {
        val now = 1_800_000_000_000L
        val s = FakeDrive { now }
        val db = JdbcSyncSql.open()
        val gate = CompletableDeferred<Unit>()
        val entered = CompletableDeferred<Unit>()
        val paths = java.util.concurrent.CopyOnWriteArrayList<String>()
        val e = engine(db, { now }) { r ->
            paths += r.url
            entered.complete(Unit)
            gate.await()
            call(s, r)
        }
        e.pair(ByteArray(32) { 7 })
        val cycle = async(Dispatchers.Default) { e.runCycle(true) }
        entered.await()
        val halting = async(Dispatchers.Default) { e.halt() }
        Thread.sleep(100)
        gate.complete(Unit)
        halting.await()
        // 止まったあとは先へ進まない(読み直しも送信もしない)
        val after = paths.size
        assertEquals("idle", cycle.await().state)
        assertEquals(after, paths.size)
        assertEquals(true, after >= 1)
        db.close()
    }

    @Test fun 読んでから消すまでの間に既読が進んでも進んだ値を送らずに消さない() = runBlocking {
        val now = 1_800_000_000_000L
        val s = FakeDrive { now }
        val raw = JdbcSyncSql.open()
        val t = ThreadSummary("https://a.5ch.io/x/", "1", "t1", 0, 0, null)
        var interfere = false
        // drain が送信待ちを読んだ直後に、スクロールで同じスレの既読が進む
        val db = object : SyncSql {
            override fun exec(sql: String, args: List<Any?>) = raw.exec(sql, args)
            override fun batch(statements: List<SqlStatement>) = raw.batch(statements)
            override fun query(sql: String, args: List<Any?>): List<Map<String, Any?>> {
                val rows = raw.query(sql, args)
                if (interfere && sql.contains("FROM sync_ops WHERE op IN")) {
                    interfere = false
                    UserOps(raw).markReadNow(t, 80, now + 500)
                }
                return rows
            }
        }
        val e = engineWith(db, { now }, true) { call(s, it) }
        e.pair(ByteArray(32) { 7 })
        e.runCycle(true)
        raw.exec("INSERT INTO threads (board_url, key, connector_id, title) VALUES (?, ?, ?, ?)", listOf(t.boardUrl, t.key, "2ch-compat", "t1"))
        UserOps(raw).markReadNow(t, 50, now)
        interfere = true
        e.runCycle(true)
        assertEquals(false, interfere)
        assertEquals(0L, raw.query("SELECT COUNT(*) AS n FROM sync_ops").first()["n"])
        val dev = raw.query("SELECT payload FROM sync_records WHERE kind = 'read_dev'").first()["payload"] as String
        assertEquals(80L, ((parseStrictJson(dev) as Map<*, *>)["body"] as Map<*, *>)["pos"])
        raw.close()
    }

    @Test fun recordsは999個を超えるプレースホルダーを作らない() {
        val db = JdbcSyncSql.open()
        var most = 0
        val counting = object : io.github.contentsview08.obb.sync.engine.SyncSql by db {
            override fun query(sql: String, args: List<Any?>): List<Map<String, Any?>> {
                most = maxOf(most, args.size)
                return db.query(sql, args)
            }
        }
        val got = io.github.contentsview08.obb.sync.engine.SyncTables(counting).records(List(2500) { "id$it" })
        assertEquals(0, got.size)
        assertEquals(true, most in 1..999)
        db.close()
    }

    @Test fun pullは自動のきっかけなら10秒あける() = runBlocking {
        var now = 1_800_000_000_000L
        val s = FakeDrive { now }
        val pulls = AtomicInteger()
        val db = JdbcSyncSql.open()
        val e = engine(db, { now }) { r ->
            if (isPull(r)) pulls.incrementAndGet()
            call(s, r)
        }
        e.pair(ByteArray(32) { 7 })
        e.runCycle(true)
        pulls.set(0)
        e.runCycle(false)
        assertEquals(0, pulls.get())
        now += SyncConfig.PULL_MIN_GAP_MS
        e.runCycle(false)
        assertEquals(1, pulls.get())
        e.runCycle(true)
        assertEquals(2, pulls.get())
        db.close()
    }

    @Test fun versionの並びの判定() {
        fun ok(vararg v: Long) = v.map { PushResult("r$it", 200L, it, null) }
        assertEquals(5L, pushedRun(ok(4, 3, 5), 3, 2))
        assertEquals(3L, pushedRun(ok(3), 1, 2))
        assertEquals(null, pushedRun(ok(3, 5), 2, 2))
        assertEquals(null, pushedRun(ok(4), 1, 2))
        assertEquals(null, pushedRun(ok(3), 2, 2))
        assertEquals(null, pushedRun(listOf(PushResult("a", 200L, 3, null), PushResult("b", 409L, null, emptyMap())), 2, 2))
        assertEquals(null, pushedRun(emptyList(), 0, 2))
    }

    @Test fun この版で処理できない操作は送信待ちにも診断の待ちにも数えない() {
        val db = JdbcSyncSql.open()
        val adapters = listOf(FavoriteThreadAdapter(db) { ResolvedBoard(it, "2ch-compat") })
        db.batch(
            listOf("favorite_thread_add", "future_op").map {
                SqlStatement("INSERT INTO sync_ops (op, target, num, args, at_ms) VALUES (?, ?, NULL, NULL, 1)", listOf(it, it))
            },
        )
        assertEquals(1L, io.github.contentsview08.obb.sync.engine.SyncTables(db).pendingCount(emptyList(), adapters.flatMap { it.ops }))
        val ctx = io.github.contentsview08.obb.sync.adapters.AdapterContext(deriveKeys(ByteArray(32)), "dev", 1)
        assertEquals(1, io.github.contentsview08.obb.sync.engine.syncSummary(db, adapters, ctx).notes["ops_waiting"])
    }
}
