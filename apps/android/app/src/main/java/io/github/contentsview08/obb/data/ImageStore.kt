package io.github.contentsview08.obb.data

import android.content.Context
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** 動いている 1 つの仕事の取り消しを受ける。取り消しは画面のスレッドからも呼ばれるので、待たない処理だけを渡す */
internal class DownloadRun {
    private var action: (() -> Unit)? = null
    @Volatile var canceled = false
        private set

    fun onCancel(f: () -> Unit) {
        synchronized(this) { if (!canceled) { action = f; return } }
        f()
    }

    fun cancel() {
        val f = synchronized(this) { canceled = true; action }
        f?.invoke()
    }
}

/**
 * 1 つの鍵の仕事を 1 回だけ、サムネイルかビューアーの枠で動かす。サムネイルの枠で待っている間にビューアーから頼まれたら、
 * ビューアーの枠にも並べ、先に順番が来たほうが動かす(順番が来ても動かしたあとなら、すぐ枠を返す)
 */
internal class DownloadLanes<T>(private val scope: CoroutineScope, thumbs: Int, viewers: Int) {
    private class Entry<T>(var viewer: Boolean) {
        val result = CompletableDeferred<T>()
        val taken = AtomicBoolean(false)
        val run = DownloadRun()
    }

    private val thumbSlots = Semaphore(thumbs)
    private val viewerSlots = Semaphore(viewers)
    private val entries = HashMap<String, Entry<T>>()
    private val maxThumbs = thumbs
    /** 同時数を減らす分は、枠を自分で取って持っておく(取れるのは今の仕事が終わってから) */
    private var reserved = 0
    private val reserveLock = kotlinx.coroutines.sync.Mutex()

    /** サムネイルの同時数を n(1〜最大)にする。増やすときはすぐ、減らすときは今の仕事が終わり次第 */
    fun setThumbLimit(n: Int) {
        val target = (maxThumbs - n).coerceIn(0, maxThumbs - 1)
        scope.launch {
            reserveLock.withLock {
                while (reserved > target) { thumbSlots.release(); reserved-- }
                while (reserved < target) { thumbSlots.acquire(); reserved++ }
            }
        }
    }

    fun isRunning(key: String) = synchronized(entries) { key in entries }

    fun start(key: String, viewer: Boolean, work: suspend (DownloadRun) -> T): CompletableDeferred<T> = synchronized(entries) {
        val running = entries[key]
        if (running == null) {
            Entry<T>(viewer).also { entries[key] = it; line(key, it, viewer, work) }.result
        } else {
            if (viewer && !running.viewer) { running.viewer = true; line(key, running, true, work) }
            running.result
        }
    }

    /** 待っている・動いている仕事をやめる。待っている人には value を返す。やめる仕事がなければ false */
    fun cancel(key: String, value: T): Boolean {
        val e = synchronized(entries) { entries.remove(key) } ?: return false
        e.taken.set(true)
        // 先に待っている人へ value を返してから、動いている仕事に止まるよう伝える。逆にすると、止められた仕事が先に自分の結果で
        // result を埋めてしまうことがある(取り消したのに古い結果が返る。CI で DownloadLanesTest がまれに落ちていた)
        e.result.complete(value)
        e.run.cancel()
        return true
    }

    private fun line(key: String, e: Entry<T>, viewer: Boolean, work: suspend (DownloadRun) -> T) {
        scope.launch {
            (if (viewer) viewerSlots else thumbSlots).withPermit {
                if (e.taken.compareAndSet(false, true)) {
                    val r = work(e.run)
                    // 取り消したあとに頼み直された仕事を消さない
                    synchronized(entries) { if (entries[key] === e) entries.remove(key) }
                    e.result.complete(r)
                }
            }
        }
    }
}

/**
 * 画像のダウンロードと置き場(サムネイル・ビューアー・画像一覧・保存で共通)。
 * - 1 つの URL は 1 回だけ取る(取っている途中に別の画面から頼まれても、同じダウンロードを待つ)
 * - タイムアウト: つながるまで 10 秒、データが 15 秒届かなければ、全体で 3 分を超えたら切って「失敗」にする(押すと取り直す)
 * - 待ち行列: サムネイルは同時に 4 つまで。ビューアーで開いた画像は別の枠(同時に 2 つ)で、サムネイルの順番待ちに並ばない
 * - 進み具合(読んだバイト数 / 全体)を画面に出せるように持つ
 * - 取った画像はアプリのキャッシュのフォルダにファイルで置き、どの画面からも同じファイルを使う(大きくなりすぎたら古い順に消す)
 */
object ImageStore {
    sealed interface State {
        data object Queued : State
        data class Loading(val read: Long, val total: Long) : State
        data class Done(val file: File) : State
        data class Failed(val message: String) : State
        /** 長押しで取り消した。押すまで読み直さない */
        data object Canceled : State
        /** キャッシュから消した(サムネイルの長押し・画像一覧の「キャッシュを削除」)。どこのサムネイルも「消しました / 押して読み込む」になり、押すまで読み直さない */
        data object Evicted : State
    }

    /** URL → 状態(書き換えは画面のスレッドで)。1 枚の進み具合でほかの画像の画面まで組み直さないよう、URL ごとに別の State に持つ */
    private val states = java.util.concurrent.ConcurrentHashMap<String, MutableState<State?>>()
    private fun cell(url: String): MutableState<State?> = states.getOrPut(url) { mutableStateOf(null) }

    /** その URL の状態。画面はここを読む */
    fun stateOf(url: String): State? = cell(url).value

    private lateinit var dir: File
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val lanes = DownloadLanes<File?>(scope, thumbs = 4, viewers = 2)
    private const val MAX_BYTES = 300L * 1024 * 1024
    private const val HEX = "0123456789abcdef"

    private val client by lazy {
        // 止まったまま回り続けないように、データが届かないときと全体の時間で切る
        // リダイレクトは自分でたどる(行き先ごとに isAutoLoadable を確かめるため。openCheckingRedirects)
        OkHttpClient.Builder().connectTimeout(10, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS).callTimeout(3, TimeUnit.MINUTES)
            .followRedirects(false).followSslRedirects(false).addInterceptor(HttpsFirst).build()
    }

    fun init(context: Context) {
        if (::dir.isInitialized) return
        dir = File(context.cacheDir, "images").apply { mkdirs() }
        scope.launch { trim() }
    }

    /** いまの同時数を決めるもの(設定と回線)。MainActivity が入れる */
    @Volatile var limitSource: (() -> Int)? = null
    private var lastLimit = 4
    @Volatile private var lastLimitAt = 0L

    /** 同時数を設定と回線から決め直す(頼むたびに呼ばれるので 1 秒に 1 回まで。force で即) */
    fun refreshLimit(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - lastLimitAt < 1000) return
        lastLimitAt = now
        val n = (limitSource?.invoke() ?: 4).coerceIn(1, 4)
        if (n != lastLimit) { lastLimit = n; lanes.setThumbLimit(n) }
    }

    /** URL → 置き場のファイル。画面を作るたびに呼ばれるので、ハッシュの計算を覚えておく */
    private val files = object : LinkedHashMap<String, File>(256, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, File>?) = size > 2000
    }

    private fun fileOf(url: String): File = synchronized(files) {
        files.getOrPut(url) {
            val digest = MessageDigest.getInstance("SHA-1").digest(url.toByteArray())
            val hex = CharArray(digest.size * 2)
            digest.forEachIndexed { i, b ->
                hex[i * 2] = HEX[(b.toInt() and 0xff) ushr 4]
                hex[i * 2 + 1] = HEX[b.toInt() and 0x0f]
            }
            File(dir, String(hex))
        }
    }

    /** もう手元にある画像のファイル(なければ null)。画面を作るときに、読み込み中を出さずに済むように */
    fun cached(url: String): File? = fileOf(url).takeIf { it.exists() && it.length() > 0 }

    /**
     * 画像を頼む(画面に出たとき・押したとき)。手元にあればすぐ Done。viewer = true ならビューアーの枠で取る。
     * 失敗していたら、もう一度取り直す。取り消したものは、ビューアーで開くか retry = true(押したとき)でだけ取り直す。
     * 家の中のアドレスなど、表示しただけでは読まない URL は、押すまで「取り消し」と同じ扱い(どの画面から来ても、ここで止める)
     */
    fun request(url: String, viewer: Boolean = false, retry: Boolean = false) {
        // 消したものは、押す(retry)かビューアーで開くまで読み直さない。読み直すときは手元のファイルを見ずに取り直す(消している途中のファイルを Done にしない)
        val evicted = stateOf(url) is State.Evicted
        if (evicted && !viewer && !retry) return
        if (!evicted) cached(url)?.let { f -> if (stateOf(url) !is State.Done) cell(url).value = State.Done(f); return }
        refreshLimit()
        val s = stateOf(url)
        if (!isAutoLoadable(url) && !viewer && !retry) {
            if (s == null) cell(url).value = State.Canceled
            return
        }
        if (s is State.Canceled && !viewer && !retry) return
        if (s is State.Queued || s is State.Loading) {
            // サムネイルの順番待ちをビューアーの枠へ移す
            if (viewer) start(url, viewer = true)
            return
        }
        cell(url).value = State.Queued
        start(url, viewer)
    }

    /**
     * 1 枚だけキャッシュから消す(サムネイルの長押しの「キャッシュを削除」、画像一覧、置き場から消したとき)。取り直さない。
     * 状態は Evicted にするので、出している所はどこも「消しました / 押して読み込む」になり、押すかビューアーで開けば取り直す。画面のスレッドから呼ぶ
     */
    fun evict(url: String) {
        if (stateOf(url) is State.Queued || stateOf(url) is State.Loading) lanes.cancel(url, null)
        cell(url).value = State.Evicted
        // 小さなファイル 1 つなのでその場で消す(あとで消すと、すぐ読み直したときに消える前のファイルを使ってしまう)
        runCatching { fileOf(url).delete() }
    }

    /** 使っている量(バイト)と枚数(途中のファイルは数えない) */
    fun usage(): Pair<Long, Int> {
        if (!::dir.isInitialized) return 0L to 0
        val files = dir.listFiles()?.filter { !it.name.endsWith(".part") } ?: return 0L to 0
        return files.sumOf { it.length() } to files.size
    }

    /** 全部消す(設定の「キャッシュを消す」)。出している画像は「押して読み込む」の形になる。IO で呼ぶ */
    suspend fun clearAll() {
        if (!::dir.isInitialized) return
        withContext(Dispatchers.IO) { dir.listFiles()?.forEach { it.delete() } }
        withContext(Dispatchers.Main) { for (c in states.values) if (c.value is State.Done) c.value = State.Canceled }
    }

    /** 待っている・取っている画像をやめる。画面のスレッドから呼ぶ */
    fun cancel(url: String) {
        val s = stateOf(url)
        if (s !is State.Queued && s !is State.Loading) return
        cell(url).value = State.Canceled
        lanes.cancel(url, null)
    }

    /** ファイルが取れるまで待つ(保存など)。取れなければ例外 */
    suspend fun get(url: String): File {
        cached(url)?.let { return it }
        if (!lanes.isRunning(url)) withContext(Dispatchers.Main) { cell(url).value = State.Queued }
        return start(url, viewer = true).await() ?: error((stateOf(url) as? State.Failed)?.message ?: "取れませんでした")
    }

    private fun start(url: String, viewer: Boolean): CompletableDeferred<File?> = lanes.start(url, viewer) { run -> download(url, run) }

    private suspend fun download(url: String, run: DownloadRun): File? {
        // 取り消したあとの遅れた知らせで、頼み直した分の状態を上書きしない
        suspend fun setState(s: State) = withContext(Dispatchers.Main) { if (!run.canceled) cell(url).value = s }
        val out = fileOf(url)
        // 取り消した分の後始末と、頼み直した分のファイルが重ならないように、回ごとに別の名前にする
        val part = File(dir, "${out.name}.${System.nanoTime()}.part")
        return try {
            // 取り消しは、たどっている途中のどの段の通信にも届くよう、この回の印(run)を付けた call をまとめて止める
            run.onCancel { for (c in client.dispatcher.runningCalls() + client.dispatcher.queuedCalls()) if (c.request().tag() === run) c.cancel() }
            val opened = openCheckingRedirects(client, url) { u ->
                if (run.canceled) throw java.io.IOException("取り消しました")
                Request.Builder().url(u).header("Accept", "image/*,*/*;q=0.8").tag(run).build()
            } ?: error("読みに行けない場所へのリダイレクト")
            opened.use { res ->
                if (!res.isSuccessful) error("HTTP ${res.code}")
                val body = res.body ?: error("中身がありません")
                val total = body.contentLength()
                // 1 枚の大きさの上限(レスに巨大なファイルを書かれても、表示しただけで端末を埋めないように)
                if (total > MAX_ONE_BYTES) error("大きすぎます(${MAX_ONE_BYTES / 1024 / 1024}MB まで)")
                setState(State.Loading(0, total))
                var read = 0L
                var lastShown = 0L
                body.byteStream().use { input ->
                    part.outputStream().use { output ->
                        val buf = ByteArray(32 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            output.write(buf, 0, n)
                            read += n
                            if (read > MAX_ONE_BYTES) error("大きすぎます(${MAX_ONE_BYTES / 1024 / 1024}MB まで)")
                            // 進み具合は 0.1 秒ごとに知らせる(細かすぎると画面が重くなる)
                            val now = System.currentTimeMillis()
                            if (now - lastShown > 100) { lastShown = now; setState(State.Loading(read, total)) }
                        }
                    }
                }
                if (read == 0L) error("中身がありません")
            }
            if (run.canceled) { part.delete(); return null }
            if (!part.renameTo(out)) error("置けませんでした")
            setState(State.Done(out))
            // 起動のときだけでなく、ときどき片づける(使っている間に上限を大きく超えないように)
            if (doneCount.incrementAndGet() % TRIM_EVERY == 0) scope.launch { trim() }
            out
        } catch (e: Exception) {
            part.delete()
            val msg = when (e) {
                is java.net.SocketTimeoutException -> "時間切れ(止まったまま進まなかった)"
                is java.io.InterruptedIOException -> "時間切れ"
                is java.net.UnknownHostException -> "つながりませんでした"
                else -> e.message ?: e.toString()
            }
            setState(State.Failed(msg))
            null
        }
    }

    /** 1 枚の大きさの上限 */
    private const val MAX_ONE_BYTES = 50L * 1024 * 1024
    /** 何枚取るごとに片づけるか */
    private const val TRIM_EVERY = 40
    private val doneCount = java.util.concurrent.atomic.AtomicInteger(0)

    private fun trim() {
        val files = dir.listFiles()?.filter { !it.name.endsWith(".part") } ?: return
        // 取っている途中のもの(.part)は消さない。1 時間より古いもの(前の起動の残り)だけ
        val stale = System.currentTimeMillis() - 60 * 60 * 1000
        dir.listFiles()?.filter { it.name.endsWith(".part") && it.lastModified() < stale }?.forEach { it.delete() }
        var size = files.sumOf { it.length() }
        if (size <= MAX_BYTES) return
        for (f in files.sortedBy { it.lastModified() }) {
            if (size <= MAX_BYTES * 3 / 4) break
            size -= f.length()
            f.delete()
        }
    }

    /** 進み具合の見せ方(「320 KB / 1.2 MB」) */
    fun progressText(s: State.Loading): String {
        fun fmt(b: Long) = when {
            b < 1024 -> "$b B"
            b < 1024 * 1024 -> "${b / 1024} KB"
            else -> "%.1f MB".format(b / 1024.0 / 1024.0)
        }
        return if (s.total > 0) "${fmt(s.read)} / ${fmt(s.total)}" else fmt(s.read)
    }
}
