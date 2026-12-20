package io.github.contentsview08.obb

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.contentsview08.obb.bbs.Board
import io.github.contentsview08.obb.bbs.FetchResult
import io.github.contentsview08.obb.bbs.FetchStatus
import io.github.contentsview08.obb.bbs.NextThreadCandidate
import io.github.contentsview08.obb.bbs.Post
import io.github.contentsview08.obb.bbs.PostIndex
import io.github.contentsview08.obb.bbs.PostInput
import io.github.contentsview08.obb.bbs.PostResult
import io.github.contentsview08.obb.bbs.ThreadSummary
import io.github.contentsview08.obb.bbs.HonoBbs
import io.github.contentsview08.obb.bbs.Shitaraba
import io.github.contentsview08.obb.bbs.Machi
import io.github.contentsview08.obb.bbs.TwoCh
import io.github.contentsview08.obb.bbs.UrlRoute
import io.github.contentsview08.obb.ui.mostCommonName
import io.github.contentsview08.obb.bbs.findNextThreads
import io.github.contentsview08.obb.data.HistoryEntry
import io.github.contentsview08.obb.data.Http
import io.github.contentsview08.obb.data.LogDb
import io.github.contentsview08.obb.data.NgRule
import io.github.contentsview08.obb.data.ngDiff
import io.github.contentsview08.obb.data.PostHistoryEntry
import io.github.contentsview08.obb.data.shownPastTabs
import io.github.contentsview08.obb.data.Prefs
import io.github.contentsview08.obb.data.ThreadState
import io.github.contentsview08.obb.data.unreadEntries
import io.github.contentsview08.obb.data.unreadTotalOf
import io.github.contentsview08.obb.data.favoriteChange
import io.github.contentsview08.obb.data.isFavoriteIn
import io.github.contentsview08.obb.ui.Palette
import io.github.contentsview08.obb.ui.PostLinks
import io.github.contentsview08.obb.ui.RenderOptions
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import io.github.contentsview08.obb.ui.RenderedPost
import io.github.contentsview08.obb.ui.RenderMemo
import io.github.contentsview08.obb.ui.renderPostsReusing
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.awaitAll

import kotlinx.coroutines.withContext

/** 読んでいた位置(offset はレスの中のずれ、bottom は一番下にいたか) */
/** 読んでいた位置。readNo は覚えたときの既読(開き直すときに、同期で既読が先へ進んだかを見分ける。古い覚えには無い) */
data class ScrollPos(val no: Int, val offset: Int, val bottom: Boolean, val readNo: Int? = null)

/** 読み込めなかった理由を、人に分かる言葉にする(通信の失敗は英語の決まり文句なので言い換える) */
fun loadErrorText(e: Throwable): String = when (e) {
    is java.net.UnknownHostException -> "ネットにつながっていないか、掲示板のサーバーが見つかりません(${e.message?.substringAfter('"')?.substringBefore('"') ?: ""})"
    is java.net.ConnectException -> "掲示板のサーバーにつながりませんでした"
    is java.net.SocketTimeoutException -> "掲示板のサーバーから時間内に返事がありませんでした"
    is javax.net.ssl.SSLException -> "安全な通信を始められませんでした(${e.message ?: "SSL"})"
    else -> e.message ?: e.toString()
}

/** のぞいただけのログを残す長さ。のぞき直したときに取り直さずに済む程度 */
private const val PEEKED_KEEP_MS = 86_400_000L

/** スレのレスの組み立て方のもと(AppViewModel.threadRenderRecipe)。posts を回すところだけ build に残す */
data class RenderRecipe(val base: RenderOptions, val omit: Boolean, val nonames: List<String>) {
    // そのスレで一番多い名前も名無しとみなす(板の既定の名前は、使っていない掲示板が多い。PC・Web と同じ)
    fun build(posts: List<Post>): RenderOptions =
        base.copy(extraNonames = if (omit) nonames + listOfNotNull(mostCommonName(posts)) else emptyList())
}

/**
 * 更新で画面に入れる並び。のぞく窓が先に DB へ足したレスは、取り直しても届かない(cursor が進んでいる)ので、
 * 画面にないレスを DB の分からも入れる。変わらなければ null
 */
internal fun mergeRefreshed(shown: List<Post>, stored: List<Post>, fetched: List<Post>, reset: Boolean): List<Post>? {
    if (reset) return fetched.distinctBy { it.no }
    val have = HashSet<Int>(shown.size * 2).apply { shown.forEach { add(it.no) } }
    val missing = stored.filter { it.no !in have }
    if (missing.isEmpty() && fetched.isEmpty()) return null
    // 同じ番号が 2 回入らないように(差分の取得で重なって返る掲示板があると、スレ表示の LazyColumn のキーが重なって落ちる)
    return shown + (missing + fetched).filter { it.no !in have }.distinctBy { it.no }.sortedBy { it.no }
}

/** 書き込み欄の状態(スレごと、スレ立てでも使う)。boardUrl: 書き込む板(画像の上げ先を板で選ぶ。hono-bbs の板は、その掲示板の画像の置き場) */
class ReplyState(val boardUrl: String = "") {
    /** 本文の欄に入っている(書いている)。書いている間はフッターを隠さない */
    var open by mutableStateOf(false)
    /** 書き込み欄を上に重ねるパネルで出している(設定「ボタンの配置」で書き込み欄をフッターの欄にしていないとき) */
    var popup by mutableStateOf(false)
    var name by mutableStateOf("")
    /** メール(sage など)。オプションの欄で書く */
    var mail by mutableStateOf("")
    var sage: Boolean
        get() = mail.trim().equals("sage", true)
        set(v) { mail = if (v) "sage" else "" }
    /** 本文の欄に入る(返信・書き込むのジェスチャー)・出る(書き込めたとき)を頼む。数が変わったら画面が応える */
    var focusSeq by mutableStateOf(0)
    var blurSeq by mutableStateOf(0)
    /** 本文を AA 用の字で出すか(＋ のメニューで選んだもの。null なら本文から見分ける) */
    var aaOverride by mutableStateOf<Boolean?>(null)
    /** 書き込めたときの知らせ(少しで消す) */
    var done by mutableStateOf<String?>(null)
    var title by mutableStateOf("")
    var body by mutableStateOf("")
    var sending by mutableStateOf(false)
    /** 選んだ画像の上げ具合(選んだ順。上げ終わったものも、本文のサムネイルを端末の画像で出すために残す) */
    val uploads = androidx.compose.runtime.mutableStateListOf<UploadItem>()
    /** 選んだばかりで、上げる前の確かめ(どれを上げるか・スレタイと URL を描き込むか)を待っている画像 */
    var pendingPick by mutableStateOf<List<android.net.Uri>?>(null)
    /** 画像を上げているところ(待っている画像も含む) */
    val uploading: Boolean get() = uploads.any { it.state is UploadItem.State.Waiting || it.state is UploadItem.State.Uploading }
    /** 上げ終わった URL → 端末の画像(サムネイルをすぐ出すため) */
    fun localOf(url: String): android.net.Uri? = uploads.firstOrNull { (it.state as? UploadItem.State.Done)?.url == url }?.uri
    /** 結果の知らせ(書き込めた・エラー) */
    var notice by mutableStateOf<String?>(null)
    /** エッヂの認証待ち(ブラウザで開く URL と認証コード) */
    var auth by mutableStateOf<PostResult.Auth?>(null)
    /** 5ch の書き込み確認(承諾したら送り直す) */
    var confirm by mutableStateOf<PostResult.Confirm?>(null)
    /** 確認の出た書き込みの中身。承諾で送るのは confirm の fields なので、書き込み欄の本文とは限らない(すぐ書き込むの定型文など) */
    var confirmPost: ConfirmPost? = null
    var draftLoaded = false
}

class ConfirmPost(val body: String, val name: String, val mail: String, val quick: Boolean)

/** 書き込み欄で選んだ画像 1 枚(stamp は上げる前の確かめで選んだ描き込み) */
class UploadItem(val uri: android.net.Uri, val stamp: io.github.contentsview08.obb.data.Uploader.Stamp? = null) {
    sealed interface State {
        data object Waiting : State
        data object Uploading : State
        data class Done(val url: String) : State
        data class Failed(val message: String) : State
    }
    var state by mutableStateOf<State>(State.Waiting)
    /** 今回まとめて上げている 1 枚か(何枚目かを数える) */
    var inBatch = true
}

/** 画面の積み重ね(戻るで 1 つ前へ)。左のメニューから開くものは、積み重ねを入れ替える */
sealed interface Page {
    class Threads(val board: Board) : Page {
        // 画面の状態(タブ・検索・スクロールの位置)は画面ではなくここに持つ。スレを開いて戻っても、そのまま残るように
        val listState = androidx.compose.foundation.lazy.LazyListState()
        /** 最後に一覧を取りに行った時刻(手での更新のクールダウン) */
        var fetchedAt = 0L
        var tab by mutableStateOf<String?>(null)
        var searching by mutableStateOf(false)
        var query by mutableStateOf("")
        var threads by mutableStateOf<List<ThreadSummary>>(emptyList())
        var states by mutableStateOf<Map<String, ThreadState>>(emptyMap())
        var loading by mutableStateOf(false)
        var error by mutableStateOf<String?>(null)
        /** スレ一覧を取り直した回数(取り直したら一覧の一番上へ戻す)と、もう一番上へ戻した回 */
        var refreshed by mutableStateOf(0)
        var scrolledFor = 1
        /** 並べ替え(勢い順など)の向き。true なら逆順 */
        var reversed by mutableStateOf(false)
        /** 「新」の印を付ける境目の時刻(前回この板の一覧を取った時刻)。初めての板なら null */
        var newSince by mutableStateOf<Long?>(null)
        /** 差分の行から絞り込んだ: "new"(新しく立ったスレ)/ null */
        var only by mutableStateOf<String?>(null)
        val newThread = ReplyState(board.url)
        private var unreadTopOf: Triple<List<ThreadSummary>, String?, Boolean>? = null
        private var unreadTopKeys: Set<String> = emptySet()
        /** 「未読を上に」で上へ置くスレ。読むたびに行が動かないよう、一覧を取り直す・タブを押すまで変えない */
        /** 未読を上にまとめる顔ぶれを、次に描くときに今の未読で作り直す(クールダウン中の手での更新) */
        fun forgetUnreadTop() { unreadTopOf = null }

        fun unreadTop(compute: () -> Set<String>): Set<String> {
            val of = unreadTopOf
            if (of == null || of.first !== threads || of.second != tab || of.third != reversed) {
                unreadTopKeys = compute()
                unreadTopOf = Triple(threads, tab, reversed)
            }
            return unreadTopKeys
        }
    }

    class Thread(val summary: ThreadSummary) : Page {
        /** 未読(履歴)のパネルから開いた。戻るとパネルを開き直す(未読を続けて消化できるように。板の一覧へは戻さない) */
        var fromPanel = false
        /** 最後に取りに行った時刻(手での更新のクールダウン) */
        var fetchedAt = 0L
        // 画面の状態(スクロールの位置・絞り込み・検索・読んだところの覚え)はここに持つ。一覧へ戻って「進む」で開き直しても、そのまま残るように
        val listState = androidx.compose.foundation.lazy.LazyListState()
        val scroll = io.github.contentsview08.obb.ui.ThreadScrollCtl(this)
        var filter by mutableStateOf<io.github.contentsview08.obb.bbs.Filter?>(null)
        var searching by mutableStateOf(false)
        var query by mutableStateOf("")
        var title by mutableStateOf(summary.title)
        var index by mutableStateOf(PostIndex.build(emptyList()))
        /** 組み立て済みのレス(レス番号 → 頭の行と本文)。index と一緒に作る */
        var rendered by mutableStateOf<Map<Int, RenderedPost>>(emptyMap())
        /** 前回の組み立て(次の組み立てで使い回す) */
        var renderMemo: RenderMemo? = null
        /** NG に当たるレスの番号(あぼーんと出す) */
        var ngNos by mutableStateOf<Set<Int>>(emptySet())
        /** AI NG に当たったレス(data/AiNg.kt)。ふつうの NG とは別に持つ */
        var aiNg by mutableStateOf<Map<Int, io.github.contentsview08.obb.data.AiHit>>(emptyMap())
        /** レスの中の押せるところの呼び先(画面が関数を入れる) */
        val links = PostLinks()
        /** 開いた時点の「最初の未読」(「ここから未読」の線を引く位置)。0 なら線を引かない */
        var unreadFrom by mutableStateOf(0)
        /** ツリー表示の新着の印を付ける最初の番号(1 以下なら印なし)。開いたときは unreadFrom と同じ。更新では届いた分だけ(ui/ThreadScroll.kt の treeFreshFrom) */
        var freshFrom by mutableStateOf(0)
        /** 画像の札を押して、URL を本文に広げたレス */
        val expandedImages = androidx.compose.runtime.mutableStateListOf<Int>()
        var loaded by mutableStateOf(false)
        var loading by mutableStateOf(false)
        var archived by mutableStateOf(false)
        var error by mutableStateOf<String?>(null)
        var readNo = 0
        /** 画面が入れる。待っている既読と位置を今すぐ書く(一覧へ戻る直前に呼び、戻った先が古い既読で未読を数えないように) */
        var flushRead: (() -> Unit)? = null
        /** 自分の書き込みのレス番号 */
        var ownNos by mutableStateOf<Set<Int>>(emptySet())
        /** いま書き込んだ本文(その取り直しで、自分宛ての知らせを出さないため) */
        var justPosted: String? = null
        var favorite by mutableStateOf(false)
        /** 開いたらこのレスへ飛ぶ(書き込み履歴・画像の「貼ったレス」・URL のレス番号から)。飛んだら null */
        var jumpNo by mutableStateOf<Int?>(null)
        /** 次スレの候補(探したら入る。null はまだ探していない) */
        var nextCandidates by mutableStateOf<List<NextThreadCandidate>?>(null)
        val reply = ReplyState(summary.boardUrl)
    }

    /** 板一覧(板を足す)。サイト → カテゴリ → 板 の順に入っていく。site・category は今いる段 */
    class Boards : Page {
        var site by mutableStateOf<String?>(null)
        var category by mutableStateOf<String?>(null)
    }

    /**
     * 検索の窓(連携。外部の検索サイトを自前の WebView で開き、結果のスレ・板を押したらアプリで開いて、この上に重ねる)。
     * 戻ると、この画面が元のページ・スクロールの位置のまま出る(WebView はここに持ち、積み重ねから外れたら壊す。ui/CaptureBrowser.kt)
     */
    class Capture(val url: String, /** 外部の検索の窓なら、検索先と板(見ているページを覚える) */ val memory: Pair<io.github.contentsview08.obb.bbs.Services.SearchService, String>? = null) : Page {
        var current by mutableStateOf(url)
        var title by mutableStateOf("")
        var web: android.webkit.WebView? = null
    }

    /** スレ検索(左のメニュー)。範囲で選んだ検索先(お気に入り板・5ch 全板)を束ねて探し、結果は 1 本の一覧(data/ThreadSearch.kt) */
    class FavSearch : Page {
        var query by mutableStateOf("")
        /** 見つかったスレ(同じスレはまとめてある) */
        var hits by mutableStateOf<List<io.github.contentsview08.obb.data.ThreadSearch.Hit>>(emptyList())
        var loading by mutableStateOf(false)
        /** 進み具合(お気に入り板は板の数、5ch 全板は 1) */
        var done by mutableStateOf(0)
        var total by mutableStateOf(0)
        /** 取れなかったもの(板の名前・「5ch 全板」) */
        var failed by mutableStateOf<List<String>>(emptyList())
        /** 一度でも探したか(探す前は案内を出す) */
        var searched by mutableStateOf(false)
        /** 並び: new(新しい順)・posts(レス数順) */
        var sort by mutableStateOf("new")
        /** 絞り込み: 板(ThreadSearch.boardKey。空ならすべて)と、レス数の下限(0 なら絞らない) */
        var boardFilter by mutableStateOf("")
        var minPosts by mutableStateOf(0)
        /** 探している途中で閉じた(結果が足りない)。続きから開いたら探し直す */
        var interrupted = false
        /** 一覧の位置(続きから開いたときに戻す) */
        val listState = androidx.compose.foundation.lazy.LazyListState()
        /** 色を付ける言葉(探したときのもの) */
        var terms by mutableStateOf<List<String>>(emptyList())
        var job: kotlinx.coroutines.Job? = null
    }
}

class AppViewModel(app: Application) : AndroidViewModel(app) {
    private val db = LogDb(app)
    val prefs = Prefs(app)

    val stack = mutableStateListOf<Page>()
    var drawerOpen by mutableStateOf(false)
    /** 設定のパネル。画面の積み重ねに入れず上に重ねるので、閉じると元の画面(読んでいた位置も)にそのまま戻る */
    var settingsOpen by mutableStateOf(false)
        private set
    /** 開いたときに出すページ("menus" など) */
    var settingsStart: String? = null
        private set
    /** 開くたびに増やす(中のページの状態を作り直して、いつも頼んだページから始める) */
    var settingsKey by mutableStateOf(0)
        private set

    // ── 新しい版(GitHub の最新のリリース。data/AppUpdate.kt)──
    /** いま入っている版 */
    val appVersion: String by lazy {
        runCatching { getApplication<android.app.Application>().let { it.packageManager.getPackageInfo(it.packageName, 0).versionName } }.getOrNull() ?: ""
    }
    /** 最後に確かめた最新のリリース(前に確かめたものを覚えておく) */
    var latestRelease by mutableStateOf(io.github.contentsview08.obb.data.AppUpdate.decode(prefs.updateLatest))
        private set
    var updateChecking by mutableStateOf(false)
        private set
    /** 手で確かめて取れなかったときの理由 */
    var updateError by mutableStateOf<String?>(null)
        private set
    /** 入っている版より新しいリリース(なければ null) */
    val newerRelease get() = latestRelease?.takeIf { appVersion.isNotEmpty() && io.github.contentsview08.obb.data.AppUpdate.isNewer(it.version, appVersion) }

    /** 新しい版があるか確かめる。手でなければ、前に確かめてから CHECK_INTERVAL_MS 経つまで行かない */
    fun checkUpdate(manual: Boolean) {
        if (updateChecking) return
        if (!manual && System.currentTimeMillis() - prefs.updateCheckedAt < io.github.contentsview08.obb.data.AppUpdate.CHECK_INTERVAL_MS) return
        updateChecking = true
        updateError = null
        viewModelScope.launch {
            runCatching { io.github.contentsview08.obb.data.AppUpdate.latest() }
                .onSuccess { r ->
                    latestRelease = r
                    prefs.updateLatest = io.github.contentsview08.obb.data.AppUpdate.encode(r)
                    prefs.updateCheckedAt = System.currentTimeMillis()
                    if (manual && newerRelease == null) toast = "いまの版(${appVersion})が最新です"
                }
                .onFailure { if (manual) updateError = it.message ?: it.toString() }
            updateChecking = false
        }
    }

    /** 設定の一番上の「新しい版があります」を、この版のあいだは出さない */
    fun dismissUpdate() { newerRelease?.let { prefs.updateDismissed = it.version } }

    fun openSettings(start: String? = null) {
        // 設定を開いたら、ときどき新しい版を確かめる(一番上に知らせを出すため)
        checkUpdate(manual = false)
        drawerOpen = false
        // スキンのパネルは設定より上に重なるので、設定を開くときは閉じる(開いたままだと設定が見えない)
        skinOpen = false
        settingsStart = start
        settingsKey++
        settingsOpen = true
    }

    fun closeSettings() {
        settingsOpen = false
    }

    /**
     * 未読のパネル。設定と同じく画面の積み重ねに入れず上に重ねる(閉じる・戻る・なぞって戻ると、見ていたスレ・板がそのまま出てくる)。
     * 開いたときは覚えている数ですぐ出し、掲示板の数を確かめて足していく(loadAllUnread)
     */
    var unreadOpen by mutableStateOf(false)
        private set
    /** パネルで出している履歴のタブ(unread・history・fav・posts・uploads)。パネルの下のタブで切り替える */
    var panelTab by mutableStateOf("unread")
        private set

    fun openUnread() = openPanel("unread")

    fun openPanel(tab: String) {
        drawerOpen = false
        panelTab = tab
        unreadOpen = true
        if (tab == "unread") loadAllUnread()
    }

    fun closeUnread() {
        unreadOpen = false
    }

    /** スキンを選ぶパネル(同梱の配色と保存したスキン、スキンの管理)。設定・未読と同じく上に重ねる */
    var skinOpen by mutableStateOf(false)
        private set

    fun openSkins() {
        drawerOpen = false
        skinOpen = true
        if (io.github.contentsview08.obb.data.SkinCatalog.ENABLED) loadSkinCatalog()
    }

    fun closeSkins() {
        skinOpen = false
    }

    // ── はじめの設定(配色・レスの見た目・ボタンの配置・細かい表示を順に選ぶ)。初めて開いたとき(prefs.setupDone == 0)と、設定の「はじめの設定をもう一度」 ──
    var setupOpen by mutableStateOf(false)
        private set
    init {
        // 出した時点で「済み」にする(途中でアプリを落としても、2 回目からは出さない)
        if (prefs.setupDone == 0) { setupOpen = true; prefs.setupDone = 1 }
    }

    fun openSetup() {
        drawerOpen = false
        setupOpen = true
    }

    /** 終えた・飛ばした。次からは出さない */
    fun finishSetup() {
        prefs.setupDone = 1
        setupOpen = false
    }

    // ── スキンの一覧(カタログ。data/SkinCatalog.kt)。スキンのパネルの「もっと探す」 ──
    var skinCatalog by mutableStateOf<List<io.github.contentsview08.obb.data.SkinCatalog.Entry>?>(null)
        private set
    var skinCatalogError by mutableStateOf<String?>(null)
        private set
    var skinCatalogLoading by mutableStateOf(false)
        private set
    /** いま入れている途中のスキンの id(札のボタンを「…」に) */
    var skinBusy by mutableStateOf<String?>(null)
        private set

    /** 一覧を取り直す。取れたら、入れたスキンで新しくなったものを入れ替える */
    fun loadSkinCatalog() {
        if (skinCatalogLoading) return
        skinCatalogLoading = true
        skinCatalogError = null
        viewModelScope.launch {
            try {
                val list = io.github.contentsview08.obb.data.SkinCatalog.fetch()
                skinCatalog = list
                updateInstalledSkins(list)
            } catch (e: Exception) {
                skinCatalogError = e.message ?: "スキンの一覧を取れませんでした"
            } finally {
                skinCatalogLoading = false
            }
        }
    }

    /** 一覧のスキンを取って保存し、当てる */
    fun installCatalogSkin(e: io.github.contentsview08.obb.data.SkinCatalog.Entry) {
        if (skinBusy != null) return
        skinBusy = e.id
        viewModelScope.launch {
            try {
                val sc = io.github.contentsview08.obb.data.SkinCatalog
                val o = sc.fetchSkin(e)
                sc.save(prefs, o)
                toast = applyLookJson(o.toString(), "saved:${io.github.contentsview08.obb.data.LookTheme.nameOf(o)}")
            } catch (ex: Exception) {
                toast = ex.message ?: "入れられませんでした"
            } finally {
                skinBusy = null
            }
        }
    }

    /** 入れたスキンのうち一覧の方が新しいものを取り直して入れ替える(使っていれば当て直す) */
    private suspend fun updateInstalledSkins(catalog: List<io.github.contentsview08.obb.data.SkinCatalog.Entry>) {
        val sc = io.github.contentsview08.obb.data.SkinCatalog
        val lt = io.github.contentsview08.obb.data.LookTheme
        val done = ArrayList<String>()
        for ((old, e) in sc.updates(lt.saved(prefs), catalog)) {
            try {
                val fresh = sc.fetchSkin(e)
                val wasOn = prefs.lookThemeKey == "saved:${lt.nameOf(old)}"
                sc.save(prefs, fresh)
                if (wasOn) applyLookJson(fresh.toString(), "saved:${lt.nameOf(fresh)}")
                done += lt.nameOf(fresh)
            } catch (_: Exception) {
                // 1 つ取れなくても、ほかは入れ替える
            }
        }
        if (done.isNotEmpty()) toast = "スキンが新しくなりました: ${done.joinToString("・")}"
    }
    /** 画面の下に一瞬出す知らせ */
    var toast by mutableStateOf<String?>(null)

    var favorites by mutableStateOf<List<Board>>(emptyList())
        private set
    /** 自分で作った板のフォルダ(左のメニューでお気に入りの下に並べる) */
    var folders by mutableStateOf<List<io.github.contentsview08.obb.data.BoardFolder>>(emptyList())
        private set
    /** 板を入れるフォルダを選ぶ窓を出している板 */
    var folderPick by mutableStateOf<Board?>(null)
    /** その窓の上に出す知らせ(☆ で入れたとき「お気に入りに入れました」) */
    var folderPickNotice by mutableStateOf<String?>(null)
    var boards by mutableStateOf<List<Board>>(emptyList())
        private set
    var boardsLoading by mutableStateOf(false)
        private set
    var boardsError by mutableStateOf<String?>(null)
        private set
    var history by mutableStateOf<List<HistoryEntry>>(emptyList())
        private set
    /** 上げた画像の履歴(新しい順) */
    var uploads by mutableStateOf<List<io.github.contentsview08.obb.data.UploadRecord>>(emptyList())
        private set
    var favThreads by mutableStateOf<List<HistoryEntry>>(emptyList())
        private set
    var postHistory by mutableStateOf<List<PostHistoryEntry>>(emptyList())
        private set

    /** 閲覧履歴の全部(検索用。ふだんの一覧は新しい方から 300 件だけ) */
    suspend fun allHistory(): List<HistoryEntry> = db.history(Int.MAX_VALUE)

    /** クイックアクセス(最近見たスレ・書き込んだスレへさっと移る小さな画面)を出しているか */
    var quickOpen by mutableStateOf(false)

    fun openQuick() {
        quickOpen = true
        viewModelScope.launch { history = db.history(); postHistory = db.postHistory(); favThreads = db.favoriteThreads() }
    }

    /** 左のメニューに出すもの(お気に入り板・閲覧履歴・お気に入りのスレ)を読み直す */
    fun reloadSide() {
        viewModelScope.launch {
            favorites = db.favorites()
            folders = db.folders()
            history = db.history()
            favThreads = db.favoriteThreads()
        }
    }

    /** スレを保存(︙ の「スレを保存」)。html なら HTML、そうでなければテキスト */
    fun saveThread(page: Page.Thread, uri: android.net.Uri, html: Boolean) {
        viewModelScope.launch {
            try {
                val url = TwoCh.webUrl(page.summary)
                val text = withContext(Dispatchers.Default) {
                    fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                    if (!html) buildString {
                        append(page.title).append('\n').append(url).append("\n\n")
                        for (p in page.index.posts) {
                            append("${p.no} ${p.name}${if (p.mail.isNotEmpty()) " [${p.mail}]" else ""} ${p.date}${p.id?.let { " ID:$it" } ?: ""}\n")
                            append(p.body).append("\n\n")
                        }
                    } else buildString {
                        append("<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\"><title>").append(esc(page.title)).append("</title>")
                        append("<style>body{font-family:sans-serif;max-width:48rem;margin:auto;padding:1rem;line-height:1.6}dt{color:#666;font-size:.85em;margin-top:1em}dd{margin:0;white-space:pre-wrap}</style></head><body>")
                        append("<h1>").append(esc(page.title)).append("</h1><p><a href=\"").append(esc(url)).append("\">").append(esc(url)).append("</a></p><dl>")
                        for (p in page.index.posts) {
                            append("<dt>${p.no} <b>${esc(p.name)}</b>${if (p.mail.isNotEmpty()) " [${esc(p.mail)}]" else ""} ${esc(p.date)}${p.id?.let { " ID:${esc(it)}" } ?: ""}</dt>")
                            append("<dd>").append(esc(p.body)).append("</dd>")
                        }
                        append("</dl></body></html>")
                    }
                }
                withContext(Dispatchers.IO) { getApplication<Application>().contentResolver.openOutputStream(uri, "wt")?.use { it.write(text.toByteArray()) } }
                toast = "スレを保存しました"
            } catch (e: Exception) {
                toast = "保存できませんでした: ${e.message ?: e}"
            }
        }
    }

    /** 設定の「今すぐ消す」。残す日数が 0(消さない)なら何もしない */
    fun pruneLogsNow() {
        val days = prefs.logRetentionDays
        if (days <= 0) {
            toast = "残す日数が 0 なので消しません"
            return
        }
        viewModelScope.launch {
            val n = pruneLogs(days)
            reloadSide()
            toast = "$n 件のスレのログを消しました"
        }
    }

    /** しばらく開いていないスレのログを消す。開いているスレは残し、消したスレの覚えた位置も捨てる(開き直したとき古い位置へ戻らないように)。消した数を返す */
    private suspend fun pruneLogs(days: Int): Int {
        val now = System.currentTimeMillis()
        val keep = threadPages().map { it.summary }
        val gone = (if (days > 0) db.pruneLogs(now - days * 86_400_000L, keep) else emptyList()) +
            // のぞいただけのログは残す日数によらず消す(一覧から消せず、「消さない」だと溜まる)
            db.pruneLogs(now - PEEKED_KEEP_MS, keep, peekedOnly = true)
        forgetPositions(gone.map { (board, key) -> board + key })
        return gone.size
    }

    /**
     * スレごとの読んでいた位置(画面のいちばん上に見えていたレスとずれ、一番下にいたか)。戻って開き直したときに戻す。
     * 端末にも残し、アプリを開き直しても同じ所から読めるようにする
     */
    private val positionStore = app.getSharedPreferences("positions", android.content.Context.MODE_PRIVATE)
    /** 掲示板で分かったレス数の覚え(remoteCounts) */
    private val countStore = app.getSharedPreferences("known_counts", android.content.Context.MODE_PRIVATE)
    private val positionCache = HashMap<String, ScrollPos?>()

    fun position(id: String): ScrollPos? = positionCache.getOrPut(id) {
        positionStore.getString(id, null)?.split(',')?.takeIf { it.size in 3..4 }?.let { ScrollPos(it[0].toInt(), it[1].toInt(), it[2] == "1", it.getOrNull(3)?.toIntOrNull()) }
    }

    fun savePosition(id: String, pos: ScrollPos) {
        if (positionCache[id] == pos) return
        positionCache[id] = pos
        positionStore.edit().putString(id, "${pos.no},${pos.offset},${if (pos.bottom) 1 else 0}${pos.readNo?.let { ",$it" } ?: ""}").apply()
    }

    /** 覚えた位置を捨てる(ログの削除)。開き直すと先頭か既読の次から始まる */
    private fun forgetPositions(ids: Collection<String>) {
        if (ids.isEmpty()) return
        val e = positionStore.edit()
        for (id in ids) {
            positionCache.remove(id)
            e.remove(id)
        }
        e.apply()
    }

    /** 掲示板のスレ一覧で分かった、いまのレス数(スレの id → 数)。閲覧履歴・お気に入りのスレの新着に使う。-1 は dat 落ち */
    /**
     * 掲示板で分かったスレのレス数(スレの id → 数。-1 は dat 落ち)。未読の一覧・札・履歴の行の数のもと。
     * 端末に覚えておき(known_counts)、起動したときから前回までに分かっていた数で未読を出す(前は起きるたびに空から始まり、
     * 未読の画面を開いても確かめが終わるまで何も出なかった)。確かめるたびに updateRemoteCounts で書く
     */
    var remoteCounts by mutableStateOf<Map<String, Int>>(loadKnownCounts())
        private set

    private fun loadKnownCounts(): Map<String, Int> = runCatching {
        val o = org.json.JSONObject(countStore.getString("v", null) ?: return emptyMap())
        buildMap { for (k in o.keys()) put(k, o.getInt(k)) }
    }.getOrDefault(emptyMap())

    /** 掲示板で分かった数を入れ替えて覚える。覚えるのは履歴・お気に入りのスレの分だけ(増え続けないように) */
    fun updateRemoteCounts(next: Map<String, Int>) {
        remoteCounts = next
        val keep = HashSet<String>().apply { history.forEach { add(it.thread.id) }; favThreads.forEach { add(it.thread.id) } }
        val save = if (keep.isEmpty()) next else next.filterKeys { it in keep }
        countStore.edit().putString("v", org.json.JSONObject(save).toString()).apply()
    }
    var checking by mutableStateOf(false)
        private set

    /**
     * 未読のスレ(閲覧履歴のうち、新着のあるもの)。閲覧履歴(history)と掲示板で分かったレス数(remoteCounts)から毎回導く。
     * 前は別に持つ一覧で、ログの削除・裏の確認(Crawler・checkNew)が履歴やレス数だけを直して一覧を直さず、
     * 札の数と一覧の中身が食い違っていた(消したスレが札に数え続けられる・新しく未読になったスレが札に入らない)。
     * 1 つの元から導けば、履歴の行・未読の一覧・札はいつも同じ数になる
     */
    val allUnread: List<HistoryEntry> get() = unreadEntries(history, remoteCounts)
    /** 未読のレスの数の合計(札に出す数。スレの数ではなく、スレごとの新着を足したもの) */
    val unreadTotal: Int get() = allUnread.sumOf { maxOf(0, unreadTotalOf(it, remoteCounts) - it.readNo) }
    /**
     * 未読: 閲覧履歴のうち、新着のあるスレ(PC 版・Web と同じ意味)。
     * 板ごとにスレ一覧を 1 回だけ取り、載っていればそのレス数を新しい数にする(dat を 1 つずつ取りに行かない)
     */
    /** 開くたびの確認の最短の間隔。引っぱって更新(force)はいつでも */
    private val CHECK_COOLDOWN_MS = 60_000L
    private var lastCheckAt = 0L

    fun loadAllUnread(force: Boolean = false) {
        if (checking) return
        val now = System.currentTimeMillis()
        if (!force && now - lastCheckAt < CHECK_COOLDOWN_MS) return
        lastCheckAt = now
        viewModelScope.launch {
            checking = true
            try {
                val hist = db.history()
                history = hist
                val counts = remoteCounts.toMutableMap()
                // hono-bbs のスレは、板ごとに一覧を取り直さず、まとめて 1 回で確かめる(POST /threads/status)
                val (hono, others) = hist.partition { HonoBbs.isBoardUrl(it.thread.boardUrl) }
                if (hono.isNotEmpty()) runCatching { HonoBbs.threadStatus(hono.map { it.thread }) }.onSuccess { st ->
                    for (h in hono) st[h.thread.key]?.let { counts[h.thread.id] = it.first }
                }
                val byBoard = others.groupBy { it.thread.boardUrl }
                for ((boardUrl, entries) in byBoard) {
                    val board = favorites.firstOrNull { it.url == boardUrl } ?: Board(boardUrl, boardUrl)
                    val threads = runCatching { TwoCh.listThreads(board) }.getOrNull() ?: continue
                    val live = threads.associateBy { it.key }
                    for (h in entries) {
                        val t = live[h.thread.key]
                        if (t != null) counts[h.thread.id] = t.postCount
                    }
                }
                updateRemoteCounts(counts)
            } finally {
                checking = false
            }
        }
    }

    /** 過去のスレの画面を、そのタブで開く(左のメニュー・下のタブ・画面の上のタブから) */
    fun openPast(tab: String) {
        val shown = shownPastTabs(prefs.pastTabs)
        // 設定で隠したタブは開かず、出しているタブの先頭へ
        val open = if (tab in shown) tab else shown.first()
        prefs.pastTab = open
        // 同期が書いた最新を出す
        viewModelScope.launch { reflectSyncedReads(); postHistory = db.postHistory() }
        // どのタブも画面の積み重ねに入れず、上に重ねるパネルで出す(閉じると見ていた所に戻る)。
        // 前は未読だけパネルで、ほかは板の一覧を置き換える画面だったので、開き方(ドロワー・下のバー・パネルの中)で見え方が変わっていた
        openPanel(open)
    }

    /** 前のスレ検索の画面(結果・並べ方・絞り込み・位置ごと)。左のメニューから開き直したら、探し直さずに続きから(アプリを閉じるまで) */
    private var lastThreadSearch: Page.FavSearch? = null

    /**
     * スレ検索の画面。前のものがあれば、それを使う(続きから)。root: 積み重ねを空にしてから置くとき(左のメニュー)。
     * そうでなければ、前のものがもう積み重ねにあるときは新しく作る(同じ画面を 2 つ積まない)
     */
    fun threadSearchPage(root: Boolean = false): Page.FavSearch =
        lastThreadSearch?.takeIf { p -> root || stack.none { it === p } } ?: Page.FavSearch().also { lastThreadSearch = it }

    /** 言葉を入れてスレ検索を開き、5ch 全板を広げて探す(板の中のスレッド検索の「5ch 全体で探す」から) */
    fun openThreadSearch(query: String) {
        val cur = io.github.contentsview08.obb.data.ThreadSearch.sourcesOf(prefs.threadSearchSources)
        if ("ff5ch" !in cur) prefs.threadSearchSources = (cur + "ff5ch").joinToString(",")
        val page = Page.FavSearch().also { lastThreadSearch = it }
        page.query = query
        openPage(page)
        searchFavorites(page)
    }

    /**
     * スレ検索。範囲で選んだ検索先(お気に入り板: 板ごとにスレ一覧を取り(同時に 4 板まで)スレタイに言葉を全部含むもの / 5ch 全板: ff5ch の RSS)を
     * 並べて走らせ、結果を 1 本にまとめる(同じスレは 1 つに)。探している間に探し直したら、前の探しは止める
     */
    fun searchFavorites(page: Page.FavSearch) {
        val TS = io.github.contentsview08.obb.data.ThreadSearch
        val terms = io.github.contentsview08.obb.data.searchTerms(page.query)
        page.job?.cancel()
        page.hits = emptyList(); page.failed = emptyList(); page.done = 0; page.total = 0; page.searched = true; page.terms = terms
        // 探し直したら板の絞り込みは外す(言葉が変われば出てくる板も変わる)。レス数の下限は残す
        page.boardFilter = ""
        val sources = TS.sourcesOf(prefs.threadSearchSources)
        if (terms.isEmpty()) { page.loading = false; return }
        val boards = if ("favorites" in sources) favorites else emptyList()
        val wide = "ff5ch" in sources
        page.total = boards.size + if (wide) 1 else 0
        page.loading = true
        val q = page.query
        page.job = viewModelScope.launch {
            fun add(list: List<io.github.contentsview08.obb.data.ThreadSearch.Hit>) { page.hits = TS.merge(page.hits, list) }
            val gate = kotlinx.coroutines.sync.Semaphore(4)
            val jobs = boards.map { b ->
                async(Dispatchers.IO) {
                    gate.withPermit {
                        val name = prefs.boardMeta[b.url]?.alias ?: b.name
                        val found = runCatching { TwoCh.listThreads(b) }.map { list ->
                            list.filter { io.github.contentsview08.obb.data.matchesTerms(it.title, terms) }.map { t ->
                                io.github.contentsview08.obb.data.ThreadSearch.Hit(TS.hitKey(t.boardUrl, t.key), t.title.ifEmpty { t.key }, thread = t, boardName = name, site = TS.siteLabel(b.url), postCount = t.postCount, createdAt = t.createdAt)
                            }
                        }
                        withContext(Dispatchers.Main) {
                            found.onSuccess { add(it) }.onFailure { page.failed = page.failed + name }
                            page.done++
                        }
                    }
                }
            } + if (!wide) emptyList() else listOf(async(Dispatchers.IO) {
                // 5ch 全板(ff5ch の RSS)。押したときだけ取りに行く
                val found = runCatching {
                    val res = io.github.contentsview08.obb.data.Http.get(io.github.contentsview08.obb.bbs.Services.ff5chRssUrl(q))
                    if (res.status != 200) error("HTTP ${res.status}")
                    io.github.contentsview08.obb.bbs.Services.parseFf5chRss(String(res.body, Charsets.UTF_8)).mapNotNull { h ->
                        val (board, key) = TS.splitThreadUrl(h.url) ?: return@mapNotNull null
                        io.github.contentsview08.obb.data.ThreadSearch.Hit(TS.hitKey(board, key), h.title, url = h.url, boardName = h.boardName, site = TS.siteLabel(h.url), postCount = h.postCount, createdAt = h.createdAt)
                    }
                }
                withContext(Dispatchers.Main) {
                    found.onSuccess { add(it) }.onFailure { page.failed = page.failed + "5ch 全板" }
                    page.done++
                }
            })
            jobs.awaitAll()
            page.loading = false
        }
    }

    /** 書き込み履歴から 1 件消す(掲示板の書き込みは消えない) */
    fun deletePostHistory(e: PostHistoryEntry) {
        postHistory = postHistory.filter { it !== e }
        viewModelScope.launch { db.userOps.postRemove(e); postHistory = db.postHistory() }
    }

    /** 自分が上げた画像なら、置き場から消す手立て(Uploader.deletionOf)。Api ならアプリから消せ、Page なら削除ページを開く。違えば null */
    fun uploadDeletionOf(url: String): io.github.contentsview08.obb.data.Uploader.Deletion? =
        io.github.contentsview08.obb.data.Uploader.deletionOf(uploads.firstOrNull { it.url == url }?.deleteUrl)

    /** 上げた画像を置き場から消す(Pixhost・imgur。公式の API)。消せたら履歴からも外し、キャッシュも消す */
    fun deleteUploadRemote(url: String) {
        val rec = uploads.firstOrNull { it.url == url } ?: return
        val d = io.github.contentsview08.obb.data.Uploader.deletionOf(rec.deleteUrl) as? io.github.contentsview08.obb.data.Uploader.Deletion.Api ?: return
        toast = "${d.host} から消しています…"
        viewModelScope.launch {
            try {
                io.github.contentsview08.obb.data.Uploader.delete(rec.deleteUrl!!)
                db.userOps.removeUpload(url)
                uploads = db.listUploads()
                io.github.contentsview08.obb.data.ImageStore.evict(url)
                toast = "${d.host} から消しました"
            } catch (e: Exception) {
                toast = "消せませんでした: ${e.message ?: e.javaClass.simpleName}"
            }
        }
    }

    /** 上げた画像を履歴から外す(置き場のファイルは消えない) */
    fun forgetUpload(url: String) {
        uploads = uploads.filter { it.url != url }
        viewModelScope.launch { db.userOps.removeUpload(url); uploads = db.listUploads() }
    }

    /** その画像を貼ったレス(書き込み履歴の本文に URL があるもの) */
    fun postedIn(url: String): PostHistoryEntry? = postHistory.firstOrNull { it.body.contains(url) }

    /** 未読のスレを、手元の既読で数え直す(読んだスレは外す。通信はしない)。履歴を読み直せば、未読の一覧と札はそこから導かれる */
    private fun recountAllUnread() {
        viewModelScope.launch { history = db.history() }
    }

    /** 閲覧履歴・お気に入りのスレの新着を確かめる(板ごとにスレ一覧を 1 回だけ読む) */
    fun checkNew(entries: List<HistoryEntry>, force: Boolean = false) {
        // 通信の成否によらず、同期が書いた最新を出す
        viewModelScope.launch { reflectSyncedReads() }
        if (checking || entries.isEmpty()) return
        val now = System.currentTimeMillis()
        if (!force && now - lastCheckAt < CHECK_COOLDOWN_MS) return
        lastCheckAt = now
        viewModelScope.launch {
            checking = true
            val next = remoteCounts.toMutableMap()
            try {
                // hono-bbs のスレはまとめて 1 回で(POST /threads/status)。返らなかったものは -1(消えた)
                val (hono, others) = entries.partition { HonoBbs.isBoardUrl(it.thread.boardUrl) }
                if (hono.isNotEmpty()) runCatching { HonoBbs.threadStatus(hono.map { it.thread }) }.onSuccess { st ->
                    for (e in hono) next[e.thread.id] = st[e.thread.key]?.first ?: -1
                }
                for ((boardUrl, list) in others.groupBy { it.thread.boardUrl }) {
                    val threads = runCatching { TwoCh.listThreads(Board(boardUrl, "")) }.getOrNull() ?: continue
                    val counts = threads.associate { it.key to it.postCount }
                    for (e in list) next[e.thread.id] = counts[e.thread.key] ?: -1
                }
                updateRemoteCounts(next)
            } finally {
                checking = false
            }
        }
    }

    // ── 同期 ──

    private val syncKeys = io.github.contentsview08.obb.data.androidSyncKeyStore(app)
    private val settingAllow by lazy { io.github.contentsview08.obb.sync.adapters.SettingAllowlist(app.assets.open("settings-allowlist.json").bufferedReader().use { it.readText() }) }

    val syncCtl by lazy {
        io.github.contentsview08.obb.sync.engine.SyncController(
            db = db.syncSql,
            keyStore = syncKeys.first,
            transport = io.github.contentsview08.obb.sync.engine.OkHttpSyncTransport(),
            google = io.github.contentsview08.obb.sync.engine.GoogleClient.of(BuildConfig.GOOGLE_CLIENT_ID, BuildConfig.GOOGLE_CLIENT_SECRET),
            adapters = listOf(
                io.github.contentsview08.obb.sync.adapters.FavoriteThreadAdapter(db.syncSql) { io.github.contentsview08.obb.data.resolveSyncBoard(it) },
            ) + io.github.contentsview08.obb.sync.adapters.favoriteBoardAdapters(db.syncSql) { io.github.contentsview08.obb.data.resolveSyncBoard(it) } +
                io.github.contentsview08.obb.sync.adapters.folderAdapters(db.syncSql) { io.github.contentsview08.obb.data.resolveSyncBoard(it) } + listOf(
                io.github.contentsview08.obb.sync.adapters.SiteAdapter(db.syncSql) { io.github.contentsview08.obb.data.resolveSyncSite(it) },
                io.github.contentsview08.obb.sync.adapters.ImageAdapter(db.syncSql),
                io.github.contentsview08.obb.sync.adapters.SecretAdapter(db.syncSql),
                io.github.contentsview08.obb.sync.adapters.NgAdapter(io.github.contentsview08.obb.data.SyncNgHost({ prefs.ngRules }, { prefs.applyRemoteNg(it) })),
                io.github.contentsview08.obb.sync.adapters.PostAdapter(db.syncSql) { io.github.contentsview08.obb.data.resolveSyncBoard(it) },
                io.github.contentsview08.obb.sync.adapters.OwnPostAdapter(db.syncSql) { io.github.contentsview08.obb.data.resolveSyncBoard(it) },
                io.github.contentsview08.obb.sync.adapters.SettingAdapter(settingAllow, io.github.contentsview08.obb.data.PrefsSettingsHost(prefs, settingAllow), db.syncSql),
            ) + io.github.contentsview08.obb.sync.adapters.historyAdapters(
                db.syncSql,
                io.github.contentsview08.obb.sync.adapters.HistoryHost({ io.github.contentsview08.obb.data.resolveSyncBoard(it) }, { prefs.logRetentionDays }, { io.github.contentsview08.obb.sync.generateDeviceId() }),
            ),
            now = System::currentTimeMillis,
            presetUrls = presetUrls(),
            keyHint = syncKeys.second,
            onCycle = { r ->
                if (r.favoriteThreads || io.github.contentsview08.obb.sync.adapters.AREA_FAVORITE_BOARDS in r.applied) reloadSide()
                if (io.github.contentsview08.obb.sync.adapters.AREA_FOLDERS in r.applied) viewModelScope.launch { folders = db.folders() }
                if (io.github.contentsview08.obb.sync.adapters.AREA_SITES in r.applied) viewModelScope.launch {
                    sites = db.siteMenuUrls()
                    if (siteUrl != null && sites.none { it.first == siteUrl }) { siteUrl = null; boards = emptyList() }
                }
                if (io.github.contentsview08.obb.sync.adapters.AREA_UPLOADS in r.applied) viewModelScope.launch { uploads = db.listUploads() }
                if (io.github.contentsview08.obb.sync.adapters.AREA_NG in r.applied) viewModelScope.launch { reapplyNg() }
                if (io.github.contentsview08.obb.sync.adapters.AREA_POSTS in r.applied) viewModelScope.launch { postHistory = db.postHistory() }
                if (io.github.contentsview08.obb.sync.adapters.AREA_OWN_POSTS in r.applied) viewModelScope.launch { reflectSyncedOwnPosts() }
                if (io.github.contentsview08.obb.sync.adapters.AREA_HISTORY in r.applied || io.github.contentsview08.obb.sync.adapters.AREA_READS in r.applied || r.dropped.isNotEmpty()) {
                    val dropped = r.dropped.toList()
                    viewModelScope.launch { reflectSyncedReads(dropped) }
                }
            },
        )
    }

    suspend fun syncStatus() = withContext(Dispatchers.IO) { syncCtl.status() }

    /** 同期の操作(始める・参加・やめる・今すぐ)。画面を離れても途中で切れないように viewModelScope で動かす。失敗なら出す文 */
    fun syncRun(f: suspend () -> Unit): kotlinx.coroutines.Deferred<String?> = viewModelScope.async { syncAttempt(f) }

    /** 画面の操作を行い、失敗なら出す文を返す */
    suspend fun syncAttempt(f: suspend () -> Unit): String? = try {
        withContext(Dispatchers.IO) { f() }
        null
    } catch (e: io.github.contentsview08.obb.sync.engine.SyncHostError) {
        io.github.contentsview08.obb.sync.SyncText.message(e.code)
    } catch (e: io.github.contentsview08.obb.sync.engine.SyncApiError) {
        io.github.contentsview08.obb.sync.SyncText.message(e.code.ifEmpty { e.kind })
    }

    /** 同期の要約。使っていなければ null */
    suspend fun syncSummary() = withContext(Dispatchers.IO) { syncCtl.summary() }

    suspend fun syncMismatches() = withContext(Dispatchers.IO) { syncCtl.mismatches() }

    /** Google ドライブで使っている量の文。使っていない・読めないときは null。毎周は呼ばない(画面を開いたときと同期の後だけ) */
    suspend fun syncDriveUsage(): String? = withContext(Dispatchers.IO) {
        runCatching { syncCtl.driveUsage() }.getOrNull()?.let { io.github.contentsview08.obb.sync.engine.formatDriveUsage(it) }
    }

    /** 自動の同期。前面の間だけ動く。バックグラウンドの処理は足さない */
    private val syncScheduler = io.github.contentsview08.obb.sync.engine.SyncScheduler(object : io.github.contentsview08.obb.sync.engine.SchedulerHost {
        override fun now() = System.currentTimeMillis()
        override fun setTimer(f: () -> Unit, ms: Long): Any = viewModelScope.launch {
            kotlinx.coroutines.delay(ms)
            f()
        }
        override fun clearTimer(t: Any) = (t as Job).cancel()
        override fun launch(f: suspend () -> Unit) {
            viewModelScope.launch { f() }
        }
        override suspend fun enabled() = withContext(Dispatchers.IO) { syncCtl.autoEnabled() }
        override suspend fun cycle(reason: String) = withContext(Dispatchers.IO) {
            val started = android.os.SystemClock.elapsedRealtime()
            try {
                syncCtl.autoCycle(reason)
            } finally {
                io.github.contentsview08.obb.data.SlowLog.note("sync.cycle", started, reason, threshold = 0)
            }
        }
        override suspend fun check() = withContext(Dispatchers.IO) { syncCtl.autoCheck() }
        override suspend fun hasChanges() = withContext(Dispatchers.IO) { syncCtl.hasChanges() }
        override fun pace() = syncCtl.pace()
        override fun interval() = io.github.contentsview08.obb.sync.SyncConfig.syncIntervalMs(prefs.syncInterval)
        override val idleStops = false
    })

    init {
        // 利用者の操作が送信待ちを積んだら、選んだ間隔を待たずに早めに送る。知らせは書いた列から来るので、時計は画面のスレッドで触る
        db.userOps.onOps = { viewModelScope.launch { syncScheduler.changed() } }
        // 期限の切れた一時 NG は自動で片づける(PC 版と同じ。どの端末でも同じ結果になるので同期には送らない)。起動時はまだスレを開いていないので判定し直しは要らない
        prefs.dropExpiredNg(io.github.contentsview08.obb.data.today())
        // 一覧(カタログ)から入れたスキンがあれば、起動の少し後に新しくなっていないかを見る(なければ取りに行かない)
        if (io.github.contentsview08.obb.data.SkinCatalog.ENABLED && io.github.contentsview08.obb.data.LookTheme.saved(prefs).any { it.has("source") }) viewModelScope.launch {
            kotlinx.coroutines.delay(8000)
            runCatching { updateInstalledSkins(io.github.contentsview08.obb.data.SkinCatalog.fetch()) }
        }
    }

    /** 画面に触れた。伸ばしていた確認の間隔を、選んだ間隔に戻す(前面で使っている間は選んだ間隔で確かめる) */
    fun syncActivity() = syncScheduler.activity()

    fun syncForeground() {
        // 日をまたいで戻ってきたときのために、ここでも期限の切れた NG を片づける(消えたら、開いているスレの NG も判定し直す)
        if (prefs.dropExpiredNg(io.github.contentsview08.obb.data.today())) reapplyNg()
        viewModelScope.launch {
            // 同期サーバーで使っていた端末は、自動の同期より先に同期をやめた状態へ戻す
            runCatching { withContext(Dispatchers.IO) { syncCtl.startup() } }
            runCatching { syncScheduler.foreground() }
        }
    }

    /** 裏に回る瞬間。待っている設定の変更も一緒に送る */
    fun syncBackground() {
        viewModelScope.launch {
            settingOpsJob?.cancel()
            flushSettingOps()
            runCatching { syncScheduler.background() }
        }
    }

    fun syncNetworkBack() = syncScheduler.networkBack()

    /** 同期の間隔を選び直した。次の確認から新しい間隔にする */
    fun setSyncInterval(id: String) {
        prefs.syncInterval = id
        syncScheduler.intervalChanged()
    }

    override fun onCleared() {
        syncScheduler.dispose()
        super.onCleared()
    }

    /** スライダーで続けて呼ばれるので、間を空けて裏で積む */
    private val settingOps by lazy { io.github.contentsview08.obb.data.SettingOpQueue(settingAllow, io.github.contentsview08.obb.data.PrefsSettingsHost(prefs, settingAllow)) }
    private var settingOpsJob: Job? = null

    private fun noteSettingChange(key: String, before: Any?) {
        if (!settingOps.note(key, before)) return
        settingOpsJob?.cancel()
        settingOpsJob = viewModelScope.launch {
            kotlinx.coroutines.delay(io.github.contentsview08.obb.data.SETTING_OPS_DELAY_MS)
            // 取り消されないよう、積むのは別の仕事にする
            viewModelScope.launch { flushSettingOps() }
        }
    }

    private suspend fun flushSettingOps() = withContext(ngOps) {
        runCatching { db.userOps.settingsWriteNow(settingOps.drain(), System.currentTimeMillis()) }
    }

    /** 手動の同期のあと。適用の有無によらず、画面が読むものを DB の値にする */
    suspend fun reloadSyncedScreens() = withContext(Dispatchers.Main) {
        reflectSyncedReads()
        postHistory = db.postHistory()
    }

    /**
     * 適用で変わった既読と履歴を画面へ。開いているスレは上がったときだけ上げ、「ここから未読」の線とスクロール位置は動かさない。
     * 他の端末のログの削除が写ったスレ(dropped)は、画面も閉じる(消した端末と同じ見え方。開き直すと先頭から)。
     * 行がないことからは推し量らない(初めて開くスレの取得中や、取得に失敗した画面にも行はない)
     */
    private suspend fun reflectSyncedReads(dropped: List<io.github.contentsview08.obb.sync.adapters.DroppedThread> = emptyList()) {
        val hist = db.history()
        history = hist
        favThreads = db.favoriteThreads()
        for (p in stack.filterIsInstance<Page.Threads>()) p.states = db.threadStates(p.board.url)
        // 板の URL の書き方の揺れ(http・https、5ch.net・5ch.io)をそろえて比べる
        fun idOf(boardUrl: String, key: String) = "${io.github.contentsview08.obb.sync.normalizeBoardUrl(boardUrl) ?: boardUrl}\t$key"
        val gone = dropped.map { idOf(it.boardUrl, it.key) }.toSet()
        for (p in threadPages()) {
            if (idOf(p.summary.boardUrl, p.summary.key) in gone) dropThreadPage(p)
            else p.readNo = io.github.contentsview08.obb.data.openReadNoAfterSync(p.readNo, db.readNo(p.summary))
        }
    }

    /** 別の端末の自分のレスの印を、開いているスレの画面へ写す(ミニマップの点と強調が変わる) */
    private suspend fun reflectSyncedOwnPosts() {
        for (p in threadPages()) p.ownNos = db.ownPosts(p.summary)
    }

    /** ログが消えたスレの画面を外す。いま見ている画面なら戻ると同じ動きで前の画面へ。「進む」にも残さない。知らせは出さない */
    private fun dropThreadPage(p: Page.Thread) {
        forgetPositions(listOf(p.summary.id))
        if (forwardPage === p) {
            forwardPage = null
            return
        }
        if (stack.size <= 1) return
        val shown = stack.last() === p
        stack.remove(p)
        if (shown) {
            navDir = -1
            refreshTopAfterBack()
        }
    }

    /** 最初から入っている掲示板・板の URL(assets の sites.json)。同期の参加の確認で、手元のデータに数えない */
    private fun presetUrls(): List<String> {
        val json = runCatching { getApplication<android.app.Application>().assets.open("sites.json").bufferedReader().use { it.readText() } }.getOrNull() ?: return emptyList()
        val o = runCatching { org.json.JSONObject(json) }.getOrNull() ?: return emptyList()
        val out = ArrayList<String>()
        o.optJSONArray("sites")?.let { a -> for (i in 0 until a.length()) out += a.getJSONObject(i).getString("menu") }
        o.optJSONArray("boards")?.let { a -> for (i in 0 until a.length()) out += a.getJSONObject(i).getString("url") }
        return out
    }

    /** スレ一覧に戻る前に見ていたスレ(「進む」で開き直す) */
    private var forwardPage: Page.Thread? = null
    /** アプリが見えているか(MainActivity の onStart・onStop)。見えていない間は、開いている間の定期確認を止める */
    var appVisible by mutableStateOf(true)
    val canForward get() = forwardPage != null

    /** なぞって戻っている途中の量(0〜1)。画面が指についてきて、後ろに前の画面が見える */
    var backDrag by mutableStateOf(0f)
    /** 画面の移り方の向き(1 開く・-1 戻る・0 入れ替え・2 なぞって戻り終えた: 動きなし)。積み重ねを変える直前に決める */
    var navDir = 0

    fun back(): Boolean {
        if (stack.size <= 1) return false
        flushRead(stack.last())
        navDir = -1
        val left = stack.removeAt(stack.lastIndex) as? Page.Thread
        forwardPage = left
        refreshTopAfterBack()
        // パネルから開いたスレなら、戻ったときにパネルを開き直す(未読を続けて消化できるように)
        if (left?.fromPanel == true) { unreadOpen = true; refreshPanelTab() }
        return true
    }

    /** スレの画面を外す前に、待っている既読を書く。一覧の読み直しと同じ列に、この順で入る */
    private fun flushRead(p: Page) {
        (p as? Page.Thread)?.flushRead?.invoke()
    }

    /** 戻った先の一覧の未読の数を新しくする */
    private fun refreshTopAfterBack() {
        when (val top = stack.last()) {
            is Page.Threads -> viewModelScope.launch { top.states = db.threadStates(top.board.url) }
            else -> {}
        }
    }

    /** パネルに戻ったとき、出しているタブの中身を新しくする(読んだ・消したぶんを映す) */
    private fun refreshPanelTab() {
        when (panelTab) {
            "unread" -> recountAllUnread()
            "history", "fav" -> reloadSide()
            "posts", "uploads" -> viewModelScope.launch { postHistory = db.postHistory(); uploads = db.listUploads() }
        }
    }

    /** たどってきた画面の名前(戻る先の一覧に出す) */
    fun pageName(p: Page): String = when (p) {
        is Page.Threads -> p.board.name
        is Page.Thread -> p.title.ifEmpty { p.summary.title }
        is Page.Boards -> "板を探す"
        is Page.FavSearch -> "スレ検索"
        is Page.Capture -> p.title.ifEmpty { "検索" }
    }

    /** 戻る先の一覧から選んだ画面まで、まとめて戻る */
    fun popTo(index: Int) {
        if (index !in 0 until stack.lastIndex) return
        for (i in index + 1..stack.lastIndex) flushRead(stack[i])
        navDir = -1
        forwardPage = stack.last() as? Page.Thread
        while (stack.lastIndex > index) stack.removeAt(stack.lastIndex)
        refreshTopAfterBack()
    }

    /** 戻る前に見ていたスレを開き直す */
    fun forward() {
        val p = forwardPage ?: run { toast = "進む先がありません"; return }
        forwardPage = null
        settingsOpen = false
        unreadOpen = false
        skinOpen = false
        navDir = 1
        stack.add(p)
    }

    /** ページを今の画面の上に積む(戻るで前の画面へ)。パネル・左のメニューは閉じる */
    fun openPage(page: Page) {
        drawerOpen = false
        settingsOpen = false
        unreadOpen = false
        skinOpen = false
        quickOpen = false
        navDir = 1
        stack.add(page)
    }

    /** 左のメニューから開く(積み重ねを入れ替える) */
    fun openRoot(page: Page) {
        drawerOpen = false
        settingsOpen = false
        unreadOpen = false
        skinOpen = false
        for (p in stack.toList()) flushRead(p)
        navDir = 0
        stack.clear()
        stack.add(page)
        when (page) {
            is Page.Boards -> if (boards.isEmpty()) loadBoards()
            else -> {}
        }
    }

    // ── 板 ──

    /** 板一覧の取得元(bbsmenu の URL と名前) */
    var sites by mutableStateOf<List<Pair<String, String>>>(emptyList())
        private set
    /** 「板を探す」で見ているサイト(null なら最初のサイト) */
    var siteUrl by mutableStateOf<String?>(null)

    fun reloadSites() { viewModelScope.launch { sites = db.siteMenuUrls() } }

    /** hono-bbs のアカウントを保存する(空なら消す)。セッションは取り直す */
    fun setHonoAccount(user: String, password: String) {
        prefs.honoUser = user.trim()
        prefs.honoPassword = password
        HonoBbs.account = if (user.isNotBlank()) HonoBbs.Account(user.trim(), password) else null
        HonoBbs.clearSessions()
    }

    /** 知っている hono-bbs のサイト(web の origin)。この起動で読んだもの・開いている板・お気に入り板・サイト(BBS メニュー)に登録したものから */
    fun honoOrigins(): List<String> =
        (HonoBbs.knownOrigins() + listOfNotNull(prefs.lastBoardUrl?.let { HonoBbs.originOfBoard(it) }) +
            favorites.mapNotNull { HonoBbs.originOfBoard(it.url) } + sites.map { it.first }.mapNotNull { HonoBbs.originOfSite(it) }).distinct()

    /** 取ってある板一覧の板の URL(サイトごとの設定の一覧を作る材料) */
    suspend fun menuBoardUrls(): List<String> = db.cachedBoardUrls()

    fun selectSite(url: String) {
        siteUrl = url
        boards = emptyList()
        loadBoards()
    }

    /**
     * 最初から入れておく掲示板・板(assets の sites.json。PC 版と同じ packages/presets/sites.json)を足す。起動のたびに 1 回。
     * まだ足していない id のものだけを足し、足した id を覚える。板一覧は開いたときに取る
     */
    private suspend fun applyPresets() {
        // assets の読み出しと解析は画面のスレッドでしない
        val o = withContext(Dispatchers.IO) {
            runCatching { getApplication<android.app.Application>().assets.open("sites.json").bufferedReader().use { it.readText() } }.getOrNull()
                ?.let { json -> runCatching { org.json.JSONObject(json) }.getOrNull() }
        } ?: return
        val done = prefs.presetsApplied.split(',').filter { it.isNotEmpty() }.toMutableSet()
        val before = done.size
        val have = db.siteMenuUrls().map { it.first }.toSet()
        o.optJSONArray("sites")?.let { a ->
            for (i in 0 until a.length()) {
                val s = a.getJSONObject(i)
                val id = s.getString("id")
                if (id in done) continue
                if (s.getString("menu") !in have) db.addSite(s.getString("menu"), s.getString("name"))
                done += id
            }
        }
        o.optJSONArray("boards")?.let { a ->
            val favs = db.favorites().map { it.url }.toSet()
            for (i in 0 until a.length()) {
                val b = a.getJSONObject(i)
                val id = b.getString("id")
                if (id in done) continue
                if (b.getString("url") !in favs) db.setFavorite(Board(b.getString("url"), b.getString("name")), true)
                done += id
            }
        }
        if (done.size != before) {
            prefs.presetsApplied = done.joinToString(",")
            sites = db.siteMenuUrls()
            favorites = db.favorites()
        }
    }

    /** bbsmenu の URL を足す(読めるか確かめてから) */
    fun addSite(menuUrl: String, name: String) {
        viewModelScope.launch {
            try {
                // hono-bbs(web のトップ・板・API の URL のどれでも)なら、板の一覧の URL(https://…/boards)にそろえる
                // まちBBS(https://machi.to/)は、トップページから板の一覧を読む
                val url = if (menuUrl.contains("bbsmenu")) menuUrl.trim() else if (Machi.isSiteUrl(menuUrl)) "https://machi.to/" else HonoBbs.detectSite(menuUrl) ?: menuUrl.trim()
                val list = TwoCh.listBoards(url)
                if (list.isEmpty()) throw IllegalStateException("板が 1 つもありません")
                db.userOps.addSite(url, name.trim().ifEmpty { url.removePrefix("https://").substringBefore('/') })
                db.replaceBoards(url, list)
                sites = db.siteMenuUrls()
                toast = "サイトを足しました(${list.size} 板)"
            } catch (e: Exception) {
                toast = "足せませんでした: ${e.message ?: e}"
            }
        }
    }

    fun removeSite(menuUrl: String) {
        viewModelScope.launch {
            db.userOps.removeSite(menuUrl)
            sites = db.siteMenuUrls()
            if (siteUrl == menuUrl) { siteUrl = null; boards = emptyList() }
        }
    }

    // ── 板のフォルダ ──
    /** 先に画面を変えてから DB に書き、書いたら DB から読み直す(ずれを残さない) */
    private fun changeFolders(local: (List<io.github.contentsview08.obb.data.BoardFolder>) -> List<io.github.contentsview08.obb.data.BoardFolder>, write: suspend () -> Unit) {
        folders = local(folders)
        viewModelScope.launch {
            runCatching { write() }.onFailure { toast = "フォルダを保存できませんでした: ${it.message}" }
            folders = db.folders()
        }
    }

    fun createFolder(name: String, addBoard: Board? = null, remember: Boolean = false) {
        val id = java.util.UUID.randomUUID().toString()
        // ☆ の小窓で作って入れたときは、次の ☆ の入れ先にする
        if (remember) prefs.defaultBoardFolder = id
        changeFolders({ it + io.github.contentsview08.obb.data.BoardFolder(id, name, listOfNotNull(addBoard)) }) {
            db.userOps.folderCreate(id, name)
            addBoard?.let { db.userOps.folderBoardAdd(id, it) }
        }
    }

    fun setInFolder(folderId: String, board: Board, on: Boolean) {
        // 同じ板かは ☆ と同じく favoriteKey で。外すときは、フォルダに入っている URL で(書き方の違う URL で入っていることがある)
        val key = io.github.contentsview08.obb.data.favoriteKey(board.url)
        val stored = folders.firstOrNull { it.id == folderId }?.boards?.filter { io.github.contentsview08.obb.data.favoriteKey(it.url) == key }.orEmpty()
        if (on && stored.isNotEmpty()) return
        changeFolders({ list -> list.map { f -> if (f.id != folderId) f else f.copy(boards = f.boards.filter { io.github.contentsview08.obb.data.favoriteKey(it.url) != key } + if (on) listOf(board) else emptyList()) } }) {
            if (on) db.userOps.folderBoardAdd(folderId, board) else for (b in stored) db.userOps.folderBoardRemove(folderId, b.url)
        }
    }

    fun moveInFolder(folderId: String, i: Int, j: Int) {
        val f = folders.firstOrNull { it.id == folderId } ?: return
        val list = f.boards.toMutableList()
        if (i !in list.indices || j !in list.indices) return
        list.add(j, list.removeAt(i))
        changeFolders({ all -> all.map { if (it.id == folderId) it.copy(boards = list) else it } }) { db.userOps.folderBoardReorder(folderId, list.map { it.url }) }
    }

    fun renameFolder(folderId: String, name: String) =
        changeFolders({ list -> list.map { if (it.id == folderId) it.copy(name = name) else it } }) { db.userOps.folderRename(folderId, name) }

    /** フォルダを i から j へ動かす(板の登録の上へ・下へ) */
    fun moveFolder(i: Int, j: Int) {
        val list = folders.toMutableList()
        if (i !in list.indices || j !in list.indices) return
        list.add(j, list.removeAt(i))
        changeFolders({ list }) { db.userOps.folderReorder(list.map { it.id }) }
    }

    /** お気に入りか、どれかのフォルダに入っているか(☆ を塗るか) */
    fun isRegistered(board: Board): Boolean {
        val k = io.github.contentsview08.obb.data.favoriteKey(board.url)
        return isFavorite(board) || folders.any { f -> f.boards.any { io.github.contentsview08.obb.data.favoriteKey(it.url) == k } }
    }

    /**
     * 板の ☆(Chrome のブックマークと同じ動き。PC 版の useBoardStar): どこにも入っていなければ前に選んだフォルダ(初めはお気に入り)にすぐ入れ、
     * 入れる先を選び直す窓を出す。入っていれば窓だけ
     */
    fun starBoard(board: Board) {
        if (isRegistered(board)) { folderPickNotice = null; folderPick = board; return }
        val to = prefs.defaultBoardFolder.takeIf { id -> folders.any { it.id == id } } ?: "fav"
        if (to == "fav") setFavorite(board, true) else setInFolder(to, board, true)
        folderPickNotice = if (to == "fav") "お気に入りに入れました" else "フォルダ「${folders.first { it.id == to }.name}」に入れました"
        folderPick = board
    }

    /**
     * 板の登録の整理の画面で並べ直した結果を書く(お気に入りの並びと、フォルダごとの並び)。いまとの違いだけを書く。
     * 先に画面を変えてから、DB に書いて読み直す
     */
    fun applyOrganize(fav: List<Board>, byFolder: Map<String, List<Board>>) {
        val before = favorites
        favorites = fav
        folders = folders.map { f -> byFolder[f.id]?.let { f.copy(boards = it) } ?: f }
        viewModelScope.launch {
            runCatching {
                for (b in fav) if (before.none { it.url == b.url }) db.userOps.setFavorite(b, true)
                for (b in before) if (fav.none { it.url == b.url }) db.userOps.setFavorite(b, false)
                if (fav.map { it.url } != before.map { it.url }) db.userOps.reorderFavorites(fav.map { it.url })
                val now = db.folders()
                for ((id, list) in byFolder) {
                    val cur = now.firstOrNull { it.id == id }?.boards ?: continue
                    for (b in list) if (cur.none { it.url == b.url }) db.userOps.folderBoardAdd(id, b)
                    for (b in cur) if (list.none { it.url == b.url }) db.userOps.folderBoardRemove(id, b.url)
                    // 変わっていなければ積まない(並べ替えの操作を毎回送らない)
                    if (list.map { it.url } != cur.map { it.url }) db.userOps.folderBoardReorder(id, list.map { it.url })
                }
            }.onFailure { toast = "保存できませんでした: ${it.message}" }
            favorites = db.favorites()
            folders = db.folders()
        }
    }

    fun deleteFolder(folderId: String) = changeFolders({ list -> list.filter { it.id != folderId } }) { db.userOps.folderRemove(folderId) }

    /** お気に入り板を i 番目から j 番目へ(掴んで並べ替え) */
    fun moveFavorite(i: Int, j: Int) {
        val list = favorites.toMutableList()
        if (i !in list.indices || j !in list.indices) return
        list.add(j, list.removeAt(i))
        favorites = list
        viewModelScope.launch { db.userOps.reorderFavorites(list.map { it.url }) }
    }

    /**
     * 画像の保存先の {site}・{board} など。板の名前は 呼び名 → お気に入りの板 → 開いている一覧の板 → BBS メニューの名前 → URL の最後
     * (PC の App の setSavePlaceLookup と同じ順)。掲示板の名前は BBS メニューの名前(なければ保存のときにホスト名)
     */
    suspend fun savePlaceOf(page: Page.Thread): io.github.contentsview08.obb.data.SavePlace {
        val url = page.summary.boardUrl
        val place = runCatching { db.boardPlace(url) }.getOrNull()
        val board = prefs.boardMeta[url]?.alias?.takeIf { it.isNotBlank() }
            ?: favorites.firstOrNull { it.url == url }?.name
            ?: stack.filterIsInstance<Page.Threads>().firstOrNull { it.board.url == url }?.board?.name
            ?: place?.second
            ?: url.trimEnd('/').substringAfterLast('/')
        return io.github.contentsview08.obb.data.SavePlace(url, place?.first, board, page.title.ifEmpty { page.summary.title }, page.summary.key)
    }

    /** 画像をまとめて保存する(画像一覧を閉じても続ける)。nos は画像の載っていたレスの番号 */
    fun saveImages(urls: List<String>, page: Page.Thread? = null, nos: Map<String, Int> = emptyMap()) {
        toast = "${urls.size} 枚を保存しています…"
        viewModelScope.launch {
            val to = io.github.contentsview08.obb.data.SaveTarget(prefs.imageSaveBase, prefs.imageSaveName, page?.let { savePlaceOf(it) })
            val ok = io.github.contentsview08.obb.data.saveEach(urls) { io.github.contentsview08.obb.data.ImageSaver.save(getApplication<Application>(), it, to, nos[it]) }
            toast = "$ok 枚を保存しました" + if (ok < urls.size) "(${urls.size - ok} 枚は保存できませんでした)" else ""
        }
    }

    /** バックアップを書き出す: 設定・お気に入り板・お気に入りのスレ・サイト・NG(設定に入っている)・上げた画像の履歴 */
    fun exportBackup(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                val o = io.github.contentsview08.obb.data.backupJson(prefs.export(), db.favorites(), db.favoriteThreads().map { it.thread }, db.siteMenuUrls(), db.listUploads(), db.folders())
                withContext(Dispatchers.IO) {
                    getApplication<Application>().contentResolver.openOutputStream(uri, "wt")?.use { it.write(o.toString(2).toByteArray()) }
                }
                toast = "バックアップを保存しました"
            } catch (e: Exception) {
                toast = "保存できませんでした: ${e.message ?: e}"
            }
        }
    }

    /** まるごとバックアップ(DB と設定を 1 つの ZIP に)。PC 版の「まるごとバックアップ」に当たる */
    fun exportFullBackup(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                val app = getApplication<Application>()
                val tmp = java.io.File(app.cacheDir, "full-backup.db")
                db.exportDatabase(tmp.path)
                val settings = prefs.export()
                withContext(Dispatchers.IO) {
                    app.contentResolver.openOutputStream(uri, "wt")?.use { io.github.contentsview08.obb.data.FullBackup.writeZip(app, tmp, settings, it) } ?: throw IllegalStateException("書けませんでした")
                    tmp.delete()
                }
                toast = "まるごとバックアップを保存しました"
            } catch (e: Exception) {
                toast = "保存できませんでした: ${e.message ?: e}"
            }
        }
    }

    /**
     * まるごとバックアップから戻す。設定はその場で置き換え、DB は次の起動の控えに置いてアプリを閉じる(開いている DB はその場では替えられない)。
     * いまの DB は obb.before-restore-時刻.db として残る
     */
    fun importFullBackup(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                val app = getApplication<Application>()
                val settings = withContext(Dispatchers.IO) {
                    // 開けなかったときだけ失敗にする(stageRestore は、設定のファイルが ZIP に入っていて次の起動で戻るときは null を返す。それは失敗ではない)
                    val stream = app.contentResolver.openInputStream(uri) ?: throw IllegalStateException("読めませんでした")
                    stream.use { io.github.contentsview08.obb.data.FullBackup.stageRestore(app, it) }
                }
                if (settings != null) {
                    prefs.import(settings)
                    prefs.reloadNg()
                }
                toast = "戻す準備ができました。アプリを閉じます。開き直すとバックアップの状態になります"
                kotlinx.coroutines.delay(1500)
                // DB を差し替えるには一度終わるしかない(次に LogDb が作られるときに入れ替わる)
                kotlin.system.exitProcess(0)
            } catch (e: Exception) {
                toast = "戻せませんでした: ${e.message ?: e}"
            }
        }
    }

    /** 自分の配色を JSON のファイルに書き出す(「JSON をコピー」と同じ形。PC 版の配色の書き出しとも同じ) */
    fun exportScheme(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                // 選んでいる差し色も添える(読み込んだ端末で同じ見た目になるように)
                val json = io.github.contentsview08.obb.ui.CustomDef.parse(prefs.customScheme)?.copy(accentPick = prefs.accent)?.toJson() ?: throw IllegalStateException("まだ自分の配色を作っていません")
                withContext(Dispatchers.IO) {
                    getApplication<Application>().contentResolver.openOutputStream(uri, "wt")?.use { it.write(json.toByteArray()) }
                }
                toast = "配色を保存しました"
            } catch (e: Exception) {
                toast = "保存できませんでした: ${e.message ?: e}"
            }
        }
    }

    /** バックアップから戻す(今あるものに足す。設定は上書き)。自分の配色のファイルを選んだときは、その配色を取り込んで使う */
    /** 配色のファイルだけを読み込む(「配色を読み込む」。設定・NG のバックアップは読まない。前の版の設定の JSON は importBackup) */
    /** フォントのファイル(ttf・otf・ttc)を取り込んで、その字にする。読めなければ知らせる */
    fun importUserFont(uri: android.net.Uri) {
        viewModelScope.launch {
            val app = getApplication<Application>()
            val name = withContext(Dispatchers.IO) {
                runCatching {
                    app.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
                }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/') ?: "フォント"
            }
            val ok = withContext(Dispatchers.IO) { io.github.contentsview08.obb.data.Fonts.importUser(app, uri) }
            if (!ok) { toast = "フォントとして読めませんでした(ttf・otf・ttc のファイルを選んでください)"; return@launch }
            prefs.userFontName = name
            prefs.fontFamily = io.github.contentsview08.obb.data.Fonts.FILE
            toast = "「$name」の字にしました"
        }
    }

    /** スキン(JSON)か自分の配色(JSON)のファイルを読んで当てる */
    fun importScheme(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                val text = withContext(Dispatchers.IO) { getApplication<Application>().contentResolver.openInputStream(uri)?.use { String(it.readBytes()) } } ?: throw IllegalStateException("読めませんでした")
                toast = applyLookJson(text)
            } catch (e: Exception) {
                toast = e.message ?: "読み込めませんでした"
            }
        }
    }

    /**
     * スキン(data/LookTheme.kt)か、自分の配色(ui/CustomScheme.kt)の JSON を当てる。戻り値は知らせの文。
     * スキンは入っている項目だけを上書きする
     */
    suspend fun applyLookJson(text: String, key: String? = null): String {
        val o = runCatching { org.json.JSONObject(text.trim()) }.getOrNull() ?: throw IllegalArgumentException("JSON ではありません")
        val lt = io.github.contentsview08.obb.data.LookTheme
        if (lt.isTheme(o)) {
            val n = lt.apply(prefs, o)
            prefs.reloadNg()
            // 貼り付け・ファイルで来たスキンは保存して、次からドロップダウンで選べるように
            if (key == null) lt.save(prefs, o)
            prefs.lookThemeKey = key ?: "saved:${lt.nameOf(o)}"
            return "スキン「${lt.nameOf(o)}」を当てました($n 項目)"
        }
        val d = io.github.contentsview08.obb.ui.CustomDef.parse(o.toString()) ?: throw IllegalArgumentException("配色・テーマのファイルではありません")
        prefs.customScheme = d.copy(accentPick = "").toJson()
        prefs.followOsTheme = false
        prefs.scheme = "custom"
        // 一緒に書き出した差し色も戻す(なければテーマの色。差し色が残ると、読み込んだ「強調」の色が隠れる)
        prefs.accent = d.accentPick
        return "自分の配色を読み込んで、使うようにしました"
    }

    /** 設定の画面から(貼り付け)。key はドロップダウンで選んだスキンのキー(そのときは保存し直さない) */
    fun applyLookJsonNow(text: String, key: String? = null) {
        viewModelScope.launch { toast = runCatching { applyLookJson(text, key) }.getOrElse { it.message ?: "読み込めませんでした" } }
    }

    /** ドロップダウンで選んだスキンを当てる */
    fun pickLookTheme(key: String) {
        val lt = io.github.contentsview08.obb.data.LookTheme
        if (key.startsWith("builtin:")) {
            // 同梱のスキン(配色 + レスの見た目)
            val schemeKey = key.removePrefix("builtin:")
            val style = lt.builtinStyle(schemeKey) ?: return
            prefs.followOsTheme = false
            prefs.scheme = schemeKey
            prefs.postStyle = style
            prefs.lookThemeKey = key
            return
        }
        val text = lt.byKey(prefs, key) ?: return
        applyLookJsonNow(text, key)
    }

    // ── スキンの編集(設定のページ "skin")。入れたスキンは名前、同梱の配色・スキンを元にするときは null ──
    /** 編集しているスキンの名前(null なら、同梱のものを元にした新しいスキン) */
    var editingSkin by mutableStateOf<String?>(null)
        private set

    /**
     * スキンの編集を始める: そのスキンを当て、配色を「自分の配色」に写して(同梱の配色なら 6 色を写す)、編集のページを開く。
     * 変えた所はすぐ映る。終わったら「このスキンに保存」で書き戻す(途中で戻っても、見た目は変えたまま)
     */
    fun editSkin(key: String) {
        viewModelScope.launch {
            val lt = io.github.contentsview08.obb.data.LookTheme
            if (key.startsWith("saved:")) {
                lt.byKey(prefs, key)?.let { runCatching { applyLookJson(it, key) } }
                editingSkin = key.removePrefix("saved:")
            } else {
                pickLookTheme(key)
                if (!key.startsWith("builtin:")) { prefs.followOsTheme = false; prefs.scheme = key.removePrefix("scheme:"); prefs.lookThemeKey = "" }
                editingSkin = null
            }
            // 配色を「自分の配色」に(同梱の配色なら、その 6 色から)
            if (prefs.scheme != "custom" || io.github.contentsview08.obb.ui.CustomDef.parse(prefs.customScheme) == null) {
                val base = io.github.contentsview08.obb.ui.schemeOf(prefs.scheme).takeIf { it.key != "custom" } ?: io.github.contentsview08.obb.ui.SCHEMES[0]
                prefs.customScheme = io.github.contentsview08.obb.ui.CustomDef.of(base).toJson()
                prefs.scheme = "custom"
                prefs.followOsTheme = false
            }
            openSettings("skin")
        }
    }

    /** 編集した見た目を、そのスキンに書き戻す(名前を渡せば、その名前で。入れたスキンの出どころは外し、以後は自動で入れ替えない) */
    fun saveEditedSkin(name: String) {
        val lt = io.github.contentsview08.obb.data.LookTheme
        val n = name.trim().ifEmpty { return }
        val old = lt.saved(prefs).firstOrNull { lt.nameOf(it) == n }
        val theme = lt.export(prefs, n)
        old?.optString("note")?.takeIf { it.isNotEmpty() }?.let { theme.put("note", it) }
        // 別の名前で保存したときは、元のスキンを残す(前は消していた。名前を変えたいときは、保存してから元を消す)
        lt.save(prefs, theme)
        prefs.lookThemeKey = "saved:$n"
        editingSkin = n
        toast = "スキン「$n」に保存しました"
    }

    /** いまの見た目を、名前を付けてスキンとして保存する(同じ名前は入れ替え) */
    fun saveLookTheme(name: String) {
        val lt = io.github.contentsview08.obb.data.LookTheme
        lt.save(prefs, lt.export(prefs, name.trim()))
        prefs.lookThemeKey = "saved:${name.trim()}"
        toast = "スキン「${name.trim()}」を保存しました"
    }

    fun removeLookTheme(name: String) {
        io.github.contentsview08.obb.data.LookTheme.remove(prefs, name)
        if (prefs.lookThemeKey == "saved:$name") prefs.lookThemeKey = ""
    }

    /** いまの見た目をスキンの JSON に(名前は選んでいるスキンのもの) */
    fun themeJson(): String {
        val key = prefs.lookThemeKey
        val name = if (key.startsWith("saved:")) key.removePrefix("saved:") else ""
        return io.github.contentsview08.obb.data.LookTheme.export(prefs, name).toString(2)
    }

    /** いまの見た目をスキンの JSON のファイルに書き出す */
    fun exportTheme(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                val json = themeJson()
                withContext(Dispatchers.IO) {
                    getApplication<Application>().contentResolver.openOutputStream(uri, "wt")?.use { it.write(json.toByteArray()) }
                }
                toast = "スキンを保存しました"
            } catch (e: Exception) {
                toast = "保存できませんでした: ${e.message ?: e}"
            }
        }
    }

    fun importBackup(uri: android.net.Uri) {
        viewModelScope.launch {
            try {
                val text = withContext(Dispatchers.IO) { getApplication<Application>().contentResolver.openInputStream(uri)?.use { String(it.readBytes()) } } ?: throw IllegalStateException("読めませんでした")
                io.github.contentsview08.obb.ui.CustomDef.parse(text.trim())?.let { d ->
                    prefs.customScheme = d.copy(accentPick = "").toJson()
                    prefs.followOsTheme = false
                    prefs.scheme = "custom"
                    // 一緒に書き出した差し色も戻す(なければテーマの色。差し色が残ると、読み込んだ「強調」の色が隠れる)
                    prefs.accent = d.accentPick
                    toast = "自分の配色を読み込んで、使うようにしました"
                    return@launch
                }
                // 先に全部読む(途中の行が壊れていても、半分だけ戻さない)
                val b = io.github.contentsview08.obb.data.parseBackup(text)
                b.settings?.let {
                    prefs.import(it)
                    val before = prefs.reloadNg()
                    // 戻すのは消す操作ではないので、ファイルにない要素を全端末から消さない
                    changeNg(ngDiff(before, prefs.ngRules, io.github.contentsview08.obb.data.today(), keepRemoved = true))
                    reapplyNg()
                }
                for (x in b.boards) db.userOps.setFavorite(x, true)
                for (t in b.threads) db.userOps.setFavoriteThread(t, t.title, true)
                for ((u, n) in b.sites) db.userOps.addSite(u, n)
                db.userOps.importUploads(b.uploads)
                // フォルダ: 同じ id か同じ名前のフォルダがあればそこへ、なければ作って(id は保つ)、中の板を足す(PC 版の importBackupExtras と同じ)
                val have = db.folders().toMutableList()
                for (f in b.folders) {
                    val target = have.firstOrNull { it.id == f.id } ?: have.firstOrNull { it.name == f.name } ?: run {
                        db.userOps.folderCreate(f.id, f.name)
                        io.github.contentsview08.obb.data.BoardFolder(f.id, f.name, emptyList()).also { have += it }
                    }
                    val inside = target.boards.map { io.github.contentsview08.obb.data.favoriteKey(it.url) }.toMutableSet()
                    for (x in f.boards) if (inside.add(io.github.contentsview08.obb.data.favoriteKey(x.url))) db.userOps.folderBoardAdd(target.id, x)
                }
                if (b.folders.isNotEmpty()) folders = db.folders()
                uploads = db.listUploads()
                favorites = db.favorites()
                sites = db.siteMenuUrls()
                reloadSide()
                toast = "バックアップから戻しました"
            } catch (e: Exception) {
                toast = "戻せませんでした: ${e.message ?: e}"
            }
        }
    }

    /**
     * ChMate のバックアップ(ZIP)を読み込んで、スレのログと既読・自分の書き込みの印・お気に入りのスレ・NG・書き込みの履歴・キーワードを足す
     * (PC 版の importChmate と同じ決まり)。ログは、手元にないか ChMate の方が長いときだけ入れ替える
     */
    /** ChMate の取り込みの進み具合(段階・済み・全部)。null なら取り込んでいない */
    var chmateProgress by mutableStateOf<Triple<String, Int, Int>?>(null)
        private set

    fun importChmate(uri: android.net.Uri) {
        viewModelScope.launch {
            chmateProgress = Triple("ZIP を読んでいます", 0, 0)
            try {
                val app = getApplication<Application>()
                val now = System.currentTimeMillis()
                val parsed = withContext(Dispatchers.IO) {
                    val raw = app.contentResolver.openInputStream(uri)?.use { io.github.contentsview08.obb.data.Chmate.readZip(it, app.cacheDir) } ?: throw IllegalStateException("読めませんでした")
                    io.github.contentsview08.obb.data.Chmate.parse(raw, now) { io.github.contentsview08.obb.bbs.parseDat(it, 1) }
                }
                toast = "ChMate のバックアップを取り込んでいます…"
                fun summaryOf(boardUrl: String, key: String, title: String): ThreadSummary? {
                    val route = UrlRoute.parse(boardUrl) as? UrlRoute.BoardPage ?: return null
                    return ThreadSummary(route.boardUrl, key, title, 0, 0, io.github.contentsview08.obb.bbs.createdAtOf(key))
                }
                var threads = 0
                var favCount = 0
                var skippedBoards = 0
                // お気に入りの板(★)。板の URL が分かるものだけ(5ch 互換・したらば・まちBBS・hono-bbs)
                var favBoards = 0
                val haveBoards = db.favorites().mapTo(HashSet()) { it.url }
                for (b in parsed.favoriteBoards) {
                    val route = UrlRoute.parse(b.url) as? UrlRoute.BoardPage ?: continue
                    if (!haveBoards.add(route.boardUrl)) continue
                    db.userOps.setFavorite(io.github.contentsview08.obb.bbs.Board(route.boardUrl, b.name), true, now)
                    favBoards++
                }
                val untitled = ArrayList<ThreadSummary>()
                var seenThreads = 0
                for (t in parsed.threads) {
                    if (++seenThreads % 5 == 0) chmateProgress = Triple("スレのログを入れています", seenThreads, parsed.threads.size)
                    val s = summaryOf(t.boardUrl, t.key, t.title) ?: run { skippedBoards++; continue }
                    if (t.posts.isNotEmpty()) {
                        val existing = db.loadThread(s)
                        if (existing == null || existing.posts.size < t.posts.size) {
                            db.saveFetch(s.copy(postCount = t.posts.size), FetchResult(FetchStatus.RESET, t.posts, null, t.title.ifEmpty { null }), t.title)
                            threads++
                        }
                        if (t.readNo > 0) db.userOps.markRead(s, t.readNo, t.viewedAt)
                        db.userOps.threadView(s, t.viewedAt)
                        if (t.ownNos.isNotEmpty()) db.userOps.setOwnPosts(s, t.ownNos, true, t.viewedAt)
                        if (t.title.isEmpty() && UrlRoute.parse(t.boardUrl).let { it is UrlRoute.BoardPage && it.site == UrlRoute.Site.TWOCH }) untitled += s
                    }
                    if (t.favorite && !db.isFavoriteThread(s)) {
                        db.userOps.setFavoriteThread(s, t.title, true, t.viewedAt)
                        favCount++
                    }
                }
                chmateProgress = Triple("書き込みの履歴を入れています", 0, parsed.posts.size)
                // 書き込みの履歴は、同じスレ・同じ時刻のものがあれば重ねない(2 回読み込んでも増えない)
                val havePosts = db.postHistory(100000).mapTo(HashSet()) { "${it.thread.id}\t${it.postedAt}" }
                var posts = 0
                for (p in parsed.posts) {
                    val s = summaryOf(p.boardUrl, p.key, p.title) ?: continue
                    if (!havePosts.add("${s.id}\t${p.at}")) continue
                    db.userOps.postAdd(s, p.title, p.no, p.name, p.mail, p.body, p.at)
                    if (p.no != null) db.userOps.ownAdd(s, p.no, p.at)
                    posts++
                }
                val before = prefs.ngRules
                var ngAdded = 0
                // 数百件になることがあるので、1 件ずつ保存せずまとめて 1 回で
                ngAdded = prefs.addNgAll(parsed.ngRules)
                if (ngAdded > 0) {
                    changeNg(ngDiff(before, prefs.ngRules, io.github.contentsview08.obb.data.today(), keepRemoved = true))
                    reapplyNg()
                }
                // ChMate のキーワードは 1 つの言葉が 1 つのキーワード(同じものは重ねない)
                val keywordsAdded = prefs.addKeywordRules(parsed.keywords.map { io.github.contentsview08.obb.data.KeywordRule(kind = "title", pattern = it) })
                favorites = db.favorites()
                reloadSide()
                val text = io.github.contentsview08.obb.data.Chmate.describe(threads, favCount, posts, ngAdded, keywordsAdded, skippedBoards, favBoards)
                val titleNote = if (untitled.isNotEmpty()) "\nスレタイの分からないスレ ${untitled.size} 件は、裏で少しずつ取りに行って埋めます" else ""
                toast = (if (text.isNotEmpty()) "取り込みました($text)" else "取り込むものがありませんでした") + titleNote + parsed.notes.joinToString("") { "\n$it" }
                // スレタイの分からないスレ(ChMate の dat の 1 行目にない)は、2 秒おきに 1 つずつ取りに行って埋める(掲示板に負担をかけない)
                if (untitled.isNotEmpty()) launch(Dispatchers.IO) {
                    for (s in untitled) {
                        runCatching {
                            val r = TwoCh.fetchPosts(s, null)
                            if (!r.title.isNullOrEmpty()) db.saveFetch(s, r, r.title)
                        }
                        kotlinx.coroutines.delay(2000)
                    }
                    withContext(Dispatchers.Main) { reloadSide() }
                }
            } catch (e: Exception) {
                toast = "取り込めませんでした: ${e.message ?: e}"
            } finally {
                chmateProgress = null
            }
        }
    }

    fun loadBoards(refresh: Boolean = false) {
        if (boardsLoading) return
        viewModelScope.launch {
            boardsLoading = true
            boardsError = null
            try {
                if (sites.isEmpty()) sites = db.siteMenuUrls()
                val menuUrl = siteUrl ?: sites.firstOrNull()?.first ?: return@launch
                val cached = if (refresh) emptyList() else db.cachedBoards(menuUrl)
                boards = cached.ifEmpty { TwoCh.listBoards(menuUrl).also { db.replaceBoards(menuUrl, it) } }
            } catch (e: Exception) {
                boardsError = e.message ?: e.toString()
            } finally {
                boardsLoading = false
            }
        }
    }

    fun isFavorite(board: Board) = isFavoriteIn(favorites, board.url)

    fun toggleFavorite(board: Board) = setFavorite(board, !isFavorite(board))

    /** お気に入り板に入れる・外す。on は押した後の状態(画面に出ていた印の逆)。変え方は今の DB から決める */
    fun setFavorite(board: Board, on: Boolean) {
        viewModelScope.launch {
            val change = favoriteChange(db.favorites(), board, on)
            change.add?.let { db.userOps.setFavorite(it, true) }
            for (u in change.remove) db.userOps.setFavorite(Board(u, board.name), false)
            favorites = db.favorites()
            toast = if (on) "お気に入り板に足しました" else "お気に入り板から外しました"
        }
    }

    // ── スレ一覧 ──

    /** 板のスレ一覧を開く。root なら積み重ねを入れ替える(左のメニューから) */
    fun openBoard(board: Board, root: Boolean = true) {
        drawerOpen = false
        settingsOpen = false
        unreadOpen = false
        skinOpen = false
        syncScheduler.activity()
        val page = Page.Threads(board)
        navDir = if (root) 0 else 1
        if (root) stack.clear()
        stack.add(page)
        prefs.lastBoardUrl = board.url
        prefs.lastBoardName = board.name
        prefs.addRecentBoard(board.url, board.name)
        refreshBoard(page)
        // 板の既定の名前を先に読んでおく(スレを開いたとき、待たずに名無しを省けるように)
        viewModelScope.launch { TwoCh.nonameName(board.url) }
    }

    /** スレ一覧を取り直す。取り直しの印が一瞬で消えて、取れたか分からなくならないよう、印は 0.8 秒は出しておく */
    /** 手での更新(更新ボタン・引っぱって更新)の最短の間隔(PC 版の manualListRefresh・refreshThread と同じ) */
    private val LIST_REFRESH_COOLDOWN_MS = 5_000L
    private val THREAD_REFRESH_COOLDOWN_MS = 3_000L

    /** manual: 更新ボタン・引っぱって更新。前の取得から 5 秒は取り直さない(取ったばかりの一覧をもう一度頼まない) */
    fun refreshBoard(page: Page.Threads, manual: Boolean = false): Job? {
        if (page.loading) return null
        val start = System.currentTimeMillis()
        if (manual && start - page.fetchedAt < LIST_REFRESH_COOLDOWN_MS) {
            // クールダウン中は取りに行かず、画面の印だけ片付ける(PC の manualListRefresh と同じ): 「新」は前に一覧を取った時刻を境目にして外し、
            // 取り直したときと同じく一番上へ戻す(未読の顔ぶれも作り直す)
            page.newSince = prefs.boardVisit(page.board.url)
            page.forgetUnreadTop()
            page.refreshed++
            return null
        }
        return viewModelScope.launch {
            page.loading = true
            page.error = null
            page.fetchedAt = start
            // 取得に失敗しても未読の数は DB の最新にする
            page.states = db.threadStates(page.board.url)
            try {
                val list = TwoCh.listThreads(page.board)
                page.states = db.threadStates(page.board.url)
                // 前回この板の一覧を取った時刻より後に立ったスレに「新」の印を付ける。今回の時刻を次のために覚える
                page.newSince = prefs.boardVisit(page.board.url)
                prefs.setBoardVisit(page.board.url, System.currentTimeMillis())
                page.threads = list
                page.refreshed++
                noteBoardCounts(page.board.url, list)
            } catch (e: Exception) {
                page.error = loadErrorText(e)
            } finally {
                val left = 800 - (System.currentTimeMillis() - start)
                if (left > 0) kotlinx.coroutines.delay(left)
                page.loading = false
            }
        }
    }

    // ── スレ ──

    init {
        // 検索の窓が積み重ねから外れたら(戻る・左のメニューで入れ替え・まとめて戻る、のどれでも)、持っていた WebView を壊す
        // (上に画面を重ねている間に外れると、画面の側では壊す機会がなかった)
        viewModelScope.launch {
            var alive = emptySet<Page.Capture>()
            androidx.compose.runtime.snapshotFlow { stack.filterIsInstance<Page.Capture>().toSet() }.collect { now ->
                for (p in alive - now) releaseCapture(p)
                alive = now
            }
        }
    }

    /** 検索の窓の WebView を壊す(一度だけ。画面の側と、積み重ねの見張りのどちらから呼んでもよい) */
    fun releaseCapture(p: Page.Capture) {
        val web = p.web ?: return
        p.web = null
        (web.parent as? android.view.ViewGroup)?.removeView(web)
        web.stopLoading()
        web.destroy()
    }

    /** 検索の窓を開く(積み重ねの上に。結果のスレを開くとその上に重なり、戻るとこの窓に戻る) */
    fun openCapture(url: String, memory: Pair<io.github.contentsview08.obb.bbs.Services.SearchService, String>? = null) {
        drawerOpen = false
        settingsOpen = false
        unreadOpen = false
        forwardPage = null
        navDir = 1
        stack.add(Page.Capture(url, memory))
    }

    /**
     * 外部の検索(過去ログなど)を検索の窓で開く。言葉なし(︙ から)は、最後に見ていたその板の検索のページの続き。
     * 言葉ありは、前と同じ言葉なら前に見ていたページ(スレを見て、もう一度「探す」を押したとき)、違う言葉なら新しく探す
     */
    fun openSearchService(svc: io.github.contentsview08.obb.bbs.Services.SearchService, query: String, boardUrl: String) {
        val q = query.trim()
        val saved = prefs.searchPage("${svc.id} $boardUrl")?.takeIf {
            if (q.isEmpty()) io.github.contentsview08.obb.bbs.Services.isSearchPageOf(svc, it, boardUrl) else io.github.contentsview08.obb.bbs.Services.isSameSearch(svc, it, q, boardUrl)
        }
        openCapture(saved ?: svc.searchUrl(q, boardUrl), svc to boardUrl)
    }

    /** 検索の窓で見ているページを覚える(その検索先の、その板の検索のページだけ) */
    fun rememberCapturePage(page: Page.Capture, url: String) {
        val (svc, board) = page.memory ?: return
        if (io.github.contentsview08.obb.bbs.Services.isSearchPageOf(svc, url, board)) prefs.rememberSearchPage("${svc.id} $board", url)
    }

    /** no: 開いたらそのレスへ飛ぶ(書き込み履歴・画像の「貼ったレス」・URL のレス番号から) */
    fun openThread(t: ThreadSummary, no: Int? = null) {
        drawerOpen = false
        settingsOpen = false
        val fromPanel = unreadOpen
        unreadOpen = false
        skinOpen = false
        syncScheduler.activity()
        // このスレの知らせ(新着・あなた宛てのレス)は、開いたら用済みなので通知の欄から消す
        runCatching { io.github.contentsview08.obb.data.Notifier.cancelFor(getApplication(), TwoCh.webUrl(t)) }
        val page = Page.Thread(t)
        page.fromPanel = fromPanel
        page.jumpNo = no
        forwardPage = null
        navDir = 1
        stack.add(page)
        // 板ごとの設定に名前欄・メール欄の既定値があれば、そちらを入れる
        val meta = prefs.boardMeta[t.boardUrl]
        page.reply.name = meta?.defaultName ?: prefs.postName
        page.reply.mail = meta?.defaultMail ?: prefs.postMail
        viewModelScope.launch {
            // ログのないスレは同期の表から既読を戻してから読む(自動整理のあとに開き直すと既読が戻る)
            db.restoreThreadRead(t)
            // 手元のログを先に出し、そのあと新着を取りに行く
            val log = db.loadThread(t)
            page.ownNos = db.ownPosts(t)
            page.favorite = db.isFavoriteThread(t)
            if (log != null) {
                page.title = log.title
                page.readNo = log.readNo
                page.archived = log.archived
                // 「ここから未読」は、開いた時点の既読の次(まだ手元にないときは、届いた新着の頭に線が出る)。
                // 開く位置は画面が決める(レスが出たときに、覚えた位置・設定・未読から)ので、レスより先に入れておく
                page.unreadFrom = log.readNo + 1
                page.freshFrom = log.readNo + 1
                setPosts(page, log.posts)
                db.userOps.threadView(t)
                // メニューの閲覧履歴に、開いたスレをすぐ出す
                history = db.history()
            }
            // 同期で作った空の行は、取り終えるまで「レスなし」と見せない
            page.loaded = log != null && log.posts.isNotEmpty()
            refreshThread(page, firstOpen = true)
        }
    }

    /** のぞく: 手元のログ(なければ null)。同期で分かっている既読を先に戻し、窓もそこを基準に出す */
    suspend fun peekLog(t: ThreadSummary): io.github.contentsview08.obb.data.ThreadLog? {
        db.restoreThreadRead(t)
        return db.loadThread(t)
    }

    /**
     * のぞく: 新着を取ってログに足し、読み直したログを返す。のぞいただけで履歴に出たり既読が進んだりしないよう、
     * 既読(read_no)と閲覧(read_at)は書かない
     */
    suspend fun peekFetch(t: ThreadSummary): io.github.contentsview08.obb.data.ThreadLog? {
        // のぞいて作った行が、あとで同期の既読を戻すのを止めないように、先に戻しておく
        db.restoreThreadRead(t)
        val log = db.loadThread(t)
        val r = TwoCh.fetchPosts(t, log?.cursor)
        db.saveFetch(t, r, r.title ?: log?.title ?: t.title)
        return db.loadThread(t)
    }

    /** 新着を取る。取り直しの最中なら何もしない(null)。終わりを待つときは返した Job を join する。quiet: 自動更新から呼ぶとき(今は動きを変えない) */
    fun refreshThread(page: Page.Thread, firstOpen: Boolean = false, quiet: Boolean = false, manual: Boolean = false): Job? {
        if (page.loading) return null
        val now = System.currentTimeMillis()
        if (manual && now - page.fetchedAt < THREAD_REFRESH_COOLDOWN_MS) {
            // クールダウン中は取りに行かず、「ここから未読」とツリーの新着の印だけ、いま読んだところの次に引き直す(PC の refreshThread と同じ。
            // 一番下まで読んでいれば線は消える)
            // 既読の記録が間に合っていないと古い位置で引き直すので、先に記録する
            page.flushRead?.invoke()
            page.unreadFrom = page.readNo + 1
            page.freshFrom = maxOf(page.freshFrom, page.readNo + 1)
            return null
        }
        return viewModelScope.launch {
            page.loading = true
            page.error = null
            page.fetchedAt = now
            try {
                val t = page.summary
                val log = db.loadThread(t)
                val r = TwoCh.fetchPosts(t, log?.cursor)
                val title = r.title ?: log?.title ?: t.title
                db.saveFetch(t, r, title)
                // 別の端末で付けた自分のレスの印は、取り直すたびに写す(同期の適用と更新が前後しても揃う)
                page.ownNos = db.ownPosts(t)
                if (log == null) {
                    db.userOps.threadView(t)
                    history = db.history()
                }
                // 手元にログのあるスレに届いた新着なら、あなた宛てを知らせる(全部取り直したときと、初めて開くスレは知らせない)
                if (log != null && r.status != FetchStatus.RESET && r.posts.isNotEmpty()) {
                    runCatching { io.github.contentsview08.obb.data.Crawler.notifyReplies(getApplication(), prefs, t, title, r.posts, page.ownNos, page.justPosted) }
                }
                page.title = title
                if (r.status == FetchStatus.ARCHIVED || r.archived) page.archived = true
                // 「ここから未読」は、更新したときにその時点の既読の次へ引き直す(開いたときの取得では動かさない)。
                // ツリーの新着の印は、この更新で届いた分だけ(既読の次から全部ではない。ツリーの既読は途切れずに見た所までしか進まないため)
                if (!firstOpen) {
                    page.unreadFrom = page.readNo + 1
                    page.freshFrom = io.github.contentsview08.obb.ui.treeFreshFrom(page.freshFrom, page.readNo, log?.posts?.lastOrNull()?.no ?: 0, arrived = r.posts.isNotEmpty(), manual = !quiet)
                }
                val shown = renderSeq[page]?.second ?: page.index.posts
                mergeRefreshed(shown, log?.posts.orEmpty(), r.posts, r.status == FetchStatus.RESET)?.let { setPosts(page, it); noteThreadCount(t, it.size, page.readNo) }
            } catch (e: Exception) {
                page.error = loadErrorText(e)
            } finally {
                page.loaded = true
                page.loading = false
            }
        }
    }

    /**
     * スレごとの組み立ての通し番号。設定を変えたときの組み立て直しと新着の取り込みが重なると、遅れて終わった古い並びが
     * 新着を上書きして、届いたレスが抜け落ちる。最後に頼んだ組み立てだけを入れ、組み立て直しは最後に頼んだ並びで行う
     */
    private val renderSeq = java.util.WeakHashMap<Page.Thread, Pair<Int, List<Post>>>()

    /** レスの下ごしらえと組み立て(と NG の判定)を、画面とは別のスレッドで済ませてから入れる */
    private suspend fun setPosts(page: Page.Thread, posts: List<Post>) {
        val seq = (renderSeq[page]?.first ?: 0) + 1
        renderSeq[page] = seq to posts
        val rules = prefs.ngRules
        val recipe = threadRenderRecipe(page.summary.boardUrl)
        val collapse = prefs.tidyBlankLines
        val gross = if (prefs.blurGross) prefs.grossWords.lines().map { it.trim() }.filter { it.isNotEmpty() } else emptyList()
        val oldIndex = page.index
        val oldMemo = page.renderMemo
        val result = withContext(Dispatchers.Default) {
            val o = recipe.build(posts)
            val i = PostIndex.build(posts, collapse, gross, oldIndex)
            Triple(i, renderPostsReusing(i, page.links, o, oldMemo), ngOf(posts, rules, page.summary.boardUrl))
        }
        if (renderSeq[page]?.first != seq) return
        page.renderMemo = result.second
        page.rendered = result.second.rendered
        page.ngNos = result.third
        page.index = result.first
    }

    /** NG に当たるレスの番号(data/Ng.kt の NgMatcher。boardUrl はこのスレの板。「この板だけ」の NG を当てる) */
    private fun ngOf(posts: List<Post>, rules: List<NgRule>, boardUrl: String): Set<Int> {
        val m = io.github.contentsview08.obb.data.NgMatcher(rules)
        if (m.isEmpty) return emptySet()
        return posts.filter { m.post(it, boardUrl) }.map { it.no }.toSet()
    }

    // ── AI NG ──

    /** このスレの板に効く AI NG の条件(使っていなければ空) */
    fun aiRulesFor(page: Page.Thread) =
        if (prefs.aiNgEnabled) io.github.contentsview08.obb.data.activeRules(prefs.aiNgRules, page.summary.boardUrl) else emptyList()

    /** 印から学んだ判定(印が変わったときだけ学び直す) */
    private var learned: Pair<Map<String, io.github.contentsview08.obb.data.AiNgOverride>, Map<String, io.github.contentsview08.obb.data.RuleModel>>? = null

    /** スレのレスを判定し直す(当たり具合のないものはモデルに頼む)。当たり具合が届くたびに呼ぶ */
    fun applyAiNg(page: Page.Thread) {
        val rules = aiRulesFor(page)
        if (rules.isEmpty()) { page.aiNg = emptyMap(); return }
        val posts = page.index.posts
        val overrides = prefs.aiNgOverrides
        // 学ぶのは全部の条件について(有効な条件だけだと、あとで有効にした条件の判定が印を付け直すまで学ばれない)
        val allRules = prefs.aiNgRules
        viewModelScope.launch {
            val result = withContext(Dispatchers.Default) {
                val models = learned?.takeIf { it.first === overrides }?.second
                    ?: io.github.contentsview08.obb.data.trainRules(allRules, overrides).also { learned = overrides to it }
                // スレの話題(スレタイと 1 レス目の頭)。文脈つきの条件に添える
                val context = io.github.contentsview08.obb.data.threadContextOf(page.title, posts.firstOrNull()?.body)
                io.github.contentsview08.obb.data.AiModel.request(posts.asReversed(), rules.map { it.prompt }, rules.map { if (it.withContext) context else null })
                io.github.contentsview08.obb.data.judgeAiNg(posts, rules, io.github.contentsview08.obb.data.AiModel::scoreOf, overrides, models, context)
            }
            page.aiNg = result
        }
    }

    /** AI NG の手の印(true: 当たる・false: 当たらない・null: 外す) */
    fun markAi(p: Post, ruleId: String, mark: Boolean?) {
        prefs.setAiOverrides(io.github.contentsview08.obb.data.setOverride(prefs.aiNgOverrides, ruleId, p.body, mark))
        toast = when (mark) { true -> "AI NG に当たる、と印を付けました"; false -> "AI NG に当たらない、と印を付けました"; null -> "印を外しました" }
    }

    /** 自分のレスの印を手で付ける・外す。sameId なら、このスレの同じ ID のレスすべて */
    fun markOwn(page: Page.Thread, p: Post, own: Boolean, sameId: Boolean) {
        val nos = if (sameId && p.id != null) page.index.posts.filter { it.id == p.id }.map { it.no } else listOf(p.no)
        viewModelScope.launch {
            db.userOps.setOwnPosts(page.summary, nos, own)
            page.ownNos = if (own) page.ownNos + nos else page.ownNos - nos.toSet()
            toast = if (own) "自分のレスの印を付けました" else "自分のレスの印を外しました"
        }
    }

    /** NG を足して、開いているスレに当て直す */
    /** 操作の順で積む。順が入れ替わると、消したものが足し直しで戻る */
    private val ngOps = Dispatchers.IO.limitedParallelism(1)

    private fun changeNg(diff: io.github.contentsview08.obb.data.NgDiff) {
        val at = System.currentTimeMillis()
        viewModelScope.launch(ngOps) { db.userOps.ngChangeNow(diff, at) }
    }

    fun addNg(rule: NgRule) {
        if (prefs.addNg(rule)) changeNg(io.github.contentsview08.obb.data.NgDiff(upsert = listOf(rule)))
        reapplyNg()
        toast = "NG に足しました"
    }

    fun removeNg(rule: NgRule) {
        prefs.removeNg(rule)
        // 期限の切れたものは、どの端末でも同じ結果になるので送らない
        changeNg(ngDiff(listOf(rule), emptyList(), io.github.contentsview08.obb.data.today()))
        reapplyNg()
    }

    /** NG をまとめて消す(選んだもの・すべて)。同期にも消したことを送る */
    fun removeNgAll(rules: List<NgRule>) {
        if (rules.isEmpty()) return
        prefs.removeNgAll(rules.mapTo(HashSet()) { it.id })
        changeNg(ngDiff(rules, emptyList(), io.github.contentsview08.obb.data.today()))
        reapplyNg()
        toast = "NG を ${rules.size} 件消しました"
    }

    /** NG をまとめて有効・無効にする */
    fun setNgEnabledAll(rules: List<NgRule>, on: Boolean) {
        val changed = rules.filter { it.enabled != on }.map { it.copy(enabled = on) }
        if (changed.isEmpty()) return
        prefs.updateNgAll(changed)
        changeNg(io.github.contentsview08.obb.data.NgDiff(upsert = changed))
        reapplyNg()
    }

    /** NG を直す(同じ id を差し替える) */
    fun saveNg(rule: NgRule) {
        if (prefs.addNg(rule)) changeNg(io.github.contentsview08.obb.data.NgDiff(upsert = listOf(rule)))
        reapplyNg()
    }

    /** 期限の切れた NG を片づける。手元からだけ消し、送らない */
    fun dropExpiredNg() {
        if (prefs.dropExpiredNg(io.github.contentsview08.obb.data.today())) reapplyNg()
    }

    /**
     * スレのレスの組み立て方(スレ表示とのぞく窓で同じにする)。設定はここで読み、全レスを回す一番多い名前は
     * build で数える(画面のスレッドで回さず、組み立てと一緒に裏で数えられるように)
     */
    fun threadRenderRecipe(boardUrl: String): RenderRecipe {
        // 板の既定の名前(名無し)は省いて出す。読み終えていなければ(待つと表示が遅れるので)そのまま。
        // 板ごとの設定で、省くかどうかと、ほかに名無しとみなす名前を変えられる
        val meta = prefs.boardMeta[boardUrl]
        val omit = meta?.omitNoname ?: prefs.omitNoname
        val noname = if (omit) TwoCh.cachedNoname(boardUrl) else null
        return RenderRecipe(renderOptions(noname), omit, emptyList())
    }

    /** のぞく: 自分の書き込みの番号(LINE 風の右の吹き出しなど、スレ表示と同じ見た目にするため) */
    suspend fun peekOwnPosts(t: ThreadSummary): Set<Int> = db.ownPosts(t)

    /** 設定画面の見本のレス(ui/SettingParts.kt)を、スレ表示と同じ設定で組み立てる */
    fun sampleRenderOptions(noname: String?) = renderOptions(noname)

    private fun renderOptions(noname: String?) = RenderOptions(
        noname = noname, highlightOp = prefs.highlightOp, idColor = prefs.idStyle == "color", urlShorten = prefs.urlShorten,
        style = prefs.postStyle, heatText = prefs.heatStyle == "text", onSky = Palette.onSky(prefs.postStyle),
        dateStyle = prefs.dateStyle, idShort = prefs.idShort, idPosition = prefs.idPosition, watchoiShort = prefs.watchoiShort, nameSubtle = prefs.nameSubtle,
        replyQuote = prefs.styleOptions(prefs.postStyle).quote != "none",
    )

    /**
     * レスの見せ方に関わる設定と配色。変わったら、開いているスレを組み立て直す(設定画面から戻ったときに、もう新しい見た目になっている)
     */
    // 配色は名前でなく配色そのもの(自分の配色は直しても名前が custom のままなので、色を変えたら作り直された配色で比べる)
    private fun renderKey() = listOf(
        prefs.omitNoname, prefs.tidyBlankLines, prefs.highlightOp, prefs.idStyle, prefs.dateStyle, prefs.idShort, prefs.idPosition, prefs.watchoiShort, prefs.nameSubtle, prefs.urlShorten,
        prefs.blurGross, prefs.grossWords, Palette.scheme, prefs.postStyle, prefs.heatStyle, prefs.boardMeta, prefs.styleOptions(prefs.postStyle).quote,
    )

    /** 組み立て直すスレ(開いているものと、「進む」で開き直すもの) */
    private fun threadPages() = stack.filterIsInstance<Page.Thread>() + listOfNotNull(forwardPage)

    private fun rerenderAll() {
        for (p in threadPages()) if (p.loaded) viewModelScope.launch { setPosts(p, renderSeq[p]?.second ?: p.index.posts) }
    }

    private fun reapplyNg() {
        val rules = prefs.ngRules
        for (p in threadPages()) viewModelScope.launch { p.ngNos = withContext(Dispatchers.Default) { ngOf(p.index.posts, rules, p.summary.boardUrl) } }
    }

    fun markRead(page: Page.Thread, no: Int) {
        if (no <= page.readNo) return
        page.readNo = no
        // 開いている一覧(板のスレ一覧・未読のスレ)の既読も合わせる。古いままだと「次の未読スレへ」が読み終えたスレへ戻ってループする
        val t = page.summary
        for (p in stack.filterIsInstance<Page.Threads>()) if (p.board.url == t.boardUrl) {
            val st = p.states[t.key]
            p.states = p.states + (t.key to (st?.copy(readNo = maxOf(st.readNo, no)) ?: ThreadState(no, page.index.posts.size)))
        }
        // 未読の一覧と札はその場で直す(次の確かめを待たない)
        noteThreadCount(t, page.index.posts.size, no)
        // 変わるものがないときは書き換えない(読み手全員を作り直さない)
        if (history.any { it.thread.id == t.id && it.readNo < no }) history = history.map { if (it.thread.id == t.id && it.readNo < no) HistoryEntry(it.thread, no, it.readAt) else it }
        if (favThreads.any { it.thread.id == t.id && it.readNo < no }) favThreads = favThreads.map { if (it.thread.id == t.id && it.readNo < no) HistoryEntry(it.thread, no, it.readAt) else it }
        viewModelScope.launch { db.userOps.markRead(page.summary, no) }
    }

    /**
     * スレを取得した・読んだその場で、未読の一覧(allUnread)と札を直す。掲示板のレス数(remoteCounts)も手元の数に合わせる
     * (前は未読の確かめ(スレ一覧の取得)のときにしか作り直さず、読み切ったスレが残ったり、新着を取り込んだスレが入らなかったり、
     * 古いレス数で比べて未読が消えたりしていた)。count は手元のレス数、readNo は既読
     */
    private fun noteThreadCount(t: ThreadSummary, count: Int, readNo: Int) {
        if (count <= 0) return
        if ((remoteCounts[t.id] ?: 0) < count) updateRemoteCounts(remoteCounts + (t.id to count))
        // 履歴の行をその場で直す(DB から読み直すまで待たない)。履歴にないスレは先頭に足す(開いたので履歴に入る)
        val entry = history.firstOrNull { it.thread.id == t.id }
        val fresh = HistoryEntry((entry?.thread ?: t).copy(postCount = count), maxOf(entry?.readNo ?: 0, readNo), entry?.readAt ?: System.currentTimeMillis())
        if (entry == fresh) return
        history = if (entry == null) listOf(fresh) + history else history.map { if (it.thread.id == t.id) fresh else it }
    }

    /**
     * 板のスレ一覧を取ったら、その板の履歴・お気に入りのスレの掲示板のレス数を覚え、未読の一覧と札をその場で直す
     * (板の一覧で新着の札が見えているのに、ドロワーの未読の札には出ていなかった)。板の URL の書き方の揺れはそろえて比べる
     */
    private fun noteBoardCounts(boardUrl: String, list: List<ThreadSummary>) {
        fun norm(u: String) = io.github.contentsview08.obb.sync.normalizeBoardUrl(u) ?: u
        val board = norm(boardUrl)
        val mine = (history + favThreads).filter { norm(it.thread.boardUrl) == board }.distinctBy { it.thread.id }
        if (mine.isEmpty()) return
        val byKey = list.associateBy { it.key }
        val next = remoteCounts.toMutableMap()
        var changed = false
        for (e in mine) {
            val t = byKey[e.thread.key] ?: continue
            if (next[e.thread.id] != t.postCount) { next[e.thread.id] = t.postCount; changed = true }
        }
        if (!changed) return
        updateRemoteCounts(next)
    }

    /**
     * 次の未読スレ(PC 版の「次の未読スレへ」): このスレを開いた一覧(板のスレ一覧・閲覧履歴・お気に入りのスレ)で、
     * このスレより後ろにある、新着のある読んだスレ。なければ一覧の頭から探す。一覧の名前と、スレと未読の数を返す
     */
    fun nextUnread(page: Page.Thread): Triple<String, ThreadSummary, Int>? {
        fun unreadOf(h: HistoryEntry) = h.thread to maxOf(0, unreadTotalOf(h, remoteCounts) - h.readNo)
        // パネル(未読・閲覧履歴・お気に入りのスレ)から開いたスレは、そのパネルの一覧の中で次を探す
        if (page.fromPanel) {
            val (name, list) = when (panelTab) {
                "history" -> "閲覧履歴" to history.map(::unreadOf)
                "fav" -> "お気に入りのスレ" to favThreads.map(::unreadOf)
                "unread" -> "未読のスレ" to allUnread.map(::unreadOf)
                else -> return null
            }
            return nextUnreadIn(page, name, list)
        }
        val i = stack.indexOf(page)
        val under = stack.getOrNull(i - 1) ?: return null
        val (name, list) = when (under) {
            is Page.Threads -> under.board.name to under.threads.map { t -> t to (under.states[t.key]?.let { maxOf(0, t.postCount - it.readNo) } ?: 0) }
            else -> return null
        }
        return nextUnreadIn(page, name, list)
    }

    /** list(スレと未読の数)の中で、page のスレより後ろにある未読のあるスレ。なければ頭から */
    private fun nextUnreadIn(page: Page.Thread, name: String, list: List<Pair<ThreadSummary, Int>>): Triple<String, ThreadSummary, Int>? {
        val at = list.indexOfFirst { it.first.id == page.summary.id }
        val order = if (at >= 0) list.drop(at + 1) + list.take(at) else list
        val hit = order.firstOrNull { it.second > 0 && it.first.id != page.summary.id } ?: return null
        return Triple(name, hit.first, hit.second)
    }

    /** 次の未読スレを、今のスレと入れ替えて開く(戻ると一覧へ) */
    fun openNextUnread(page: Page.Thread, t: ThreadSummary) {
        val i = stack.indexOf(page)
        if (i >= 0) stack.removeAt(i)
        openThread(t)
    }

    /** スレ一覧の長押しから: お気に入りのスレに足す・外す */
    fun toggleFavoriteThread(t: ThreadSummary) {
        viewModelScope.launch {
            val on = !db.isFavoriteThread(t)
            db.userOps.setFavoriteThread(t, t.title, on)
            favThreads = db.favoriteThreads()
            toast = if (on) "お気に入りのスレに足しました" else "お気に入りのスレから外しました"
        }
    }

    /** スレ一覧の長押しから: ログを削除(開いていないスレ) */
    /** ログを消したスレを、履歴の一覧と覚えたレス数からその場で外す(DB を読み直す前に札の数を合わせる) */
    private fun dropFromCounts(ids: Collection<String>) {
        val set = ids.toSet()
        history = history.filter { it.thread.id !in set }
        if (remoteCounts.keys.any { it in set }) updateRemoteCounts(remoteCounts.filterKeys { it !in set })
    }

    fun deleteLogOf(t: ThreadSummary) {
        viewModelScope.launch {
            db.userOps.deleteLogs(listOf(t))
            dropFromCounts(listOf(t.id))
            forgetPositions(listOf(t.id))
            if (forwardPage?.summary?.id == t.id) forwardPage = null
            (stack.lastOrNull() as? Page.Threads)?.let { it.states = db.threadStates(it.board.url) }
            reloadSide()
            toast = "ログを削除しました"
        }
    }

    /** 履歴から外す。ログと既読は残す */
    fun removeFromHistory(t: ThreadSummary) {
        viewModelScope.launch {
            db.userOps.historyRemove(t)
            history = history.filter { it.thread.id != t.id }
            reloadSide()
            toast = "履歴から外しました"
        }
    }

    /** 履歴で選んだスレのログをまとめて削除 */
    fun deleteLogsOf(list: List<ThreadSummary>) {
        viewModelScope.launch {
            db.userOps.deleteLogs(list)
            dropFromCounts(list.map { it.id })
            forgetPositions(list.map { it.id })
            if (list.any { it.id == forwardPage?.summary?.id }) forwardPage = null
            // スタックの下のスレ一覧も、既読の印を読み直す
            for (p in stack.filterIsInstance<Page.Threads>()) p.states = db.threadStates(p.board.url)
            reloadSide()
            toast = "${list.size} 件のログを削除しました"
        }
    }

    suspend fun isFavoriteThread(t: ThreadSummary) = db.isFavoriteThread(t)

    fun toggleFavoriteThread(page: Page.Thread) {
        viewModelScope.launch {
            val on = !page.favorite
            db.userOps.setFavoriteThread(page.summary, page.title, on)
            page.favorite = on
            favThreads = db.favoriteThreads()
            toast = if (on) "お気に入りのスレに足しました" else "お気に入りのスレから外しました"
        }
    }

    /** 次スレを探す(板のスレ一覧を取り直して、似たスレタイを並べる) */
    fun findNext(page: Page.Thread) {
        page.nextCandidates = null
        viewModelScope.launch {
            try {
                val list = TwoCh.listThreads(Board(page.summary.boardUrl, ""))
                val title = page.title
                page.nextCandidates = withContext(Dispatchers.Default) { findNextThreads(page.summary, title, list) }
            } catch (e: Exception) {
                toast = "探せませんでした: ${e.message ?: e}"
                page.nextCandidates = emptyList()
            }
        }
    }

    fun openBoardOf(page: Page.Thread) {
        val url = page.summary.boardUrl
        openBoard(favorites.firstOrNull { it.url == url } ?: boards.firstOrNull { it.url == url } ?: Board(url, url.removePrefix("https://").trimEnd('/')), root = true)
    }

    /** 2ch 互換・hono-bbs・したらば・まちBBS のスレ・板の URL なら、アプリの中で開いて true。形の読み方は bbs/UrlRoute.kt */
    fun openUrl(url: String): Boolean {
        val u = url.trim()
        when (val r = UrlRoute.parse(u) ?: return false) {
            is UrlRoute.Itest -> viewModelScope.launch {
                // サーバー名が URL にないときは、itest の板のページから探す。分からなければブラウザで開く
                // 手元の板の一覧は古い URL のことがあるので、dat 落ちしたスレ(過去ログの閲覧の URL)のときだけ使う。生きているスレは itest に聞く
                runCatching { TwoCh.itestServer(r.domain, r.board, if (r.kako) db.boardUrlsByDir(r.board) else emptyList()) }.onSuccess { openUrl(r.realUrl(it)) }.onFailure {
                    toast = "アプリでは開けないので、ブラウザで開きます"
                    openInOs(u)
                }
            }
            is UrlRoute.Thread -> if (r.site != UrlRoute.Site.TWOCH || knownBoard(r.thread.boardUrl) != null) openThread(r.thread, r.no) else viewModelScope.launch {
                // 形だけではスレか分からない。ログがあるか、板があると確かめられたら開く(PC 版の ensureBoard と同じ)。だめなら OS の既定のアプリへ
                val ok = db.loadThread(r.thread) != null || kotlinx.coroutines.withTimeoutOrNull(8000) { TwoCh.isBoard(r.thread.boardUrl) } == true
                if (ok) openThread(r.thread, r.no) else openInOs(u)
            }
            is UrlRoute.BoardPage -> openBoardPage(r, u)
        }
        return true
    }

    private fun knownBoard(boardUrl: String) = favorites.firstOrNull { it.url == boardUrl } ?: boards.firstOrNull { it.url == boardUrl }

    private fun openBoardPage(r: UrlRoute.BoardPage, u: String) {
        val bu = r.boardUrl
        knownBoard(bu)?.let { openBoard(it, root = false); return }
        val dir = bu.removeSuffix("/").substringAfterLast('/')
        viewModelScope.launch {
            val name = when (r.site) {
                UrlRoute.Site.HONO -> runCatching { HonoBbs.boardName(bu) }.getOrElse { toast = it.message ?: "hono-bbs の板を開けません"; return@launch } ?: dir
                UrlRoute.Site.SHITARABA -> runCatching { Shitaraba.boardName(bu) }.getOrElse { toast = it.message ?: "したらばの板を開けません"; return@launch }
                UrlRoute.Site.MACHI -> runCatching { Machi.boardName(bu) }.getOrElse { toast = it.message ?: "まちBBS の板を開けません"; return@launch }
                UrlRoute.Site.TWOCH -> {
                    // 形だけでは板か分からない(youtu.be/xxx も同じ形)。スレ一覧の形の応答なら板とする(スレが 0 件の板も開ける)。だめなら OS の既定のアプリへ
                    if (kotlinx.coroutines.withTimeoutOrNull(8000) { TwoCh.isBoard(bu) } != true) { openInOs(u); return@launch }
                    kotlinx.coroutines.withTimeoutOrNull(3000) { TwoCh.setting(bu)["BBS_TITLE"] }?.ifEmpty { null } ?: dir
                }
            }
            openBoard(Board(bu, name), root = false)
        }
    }

    /** OS の既定のアプリで開く(YouTube のリンクなら YouTube のアプリ) */
    /** アプリでは開けなかった URL(板のような形だが板ではなかった など)を開く。設定「リンクをアプリの中で開く」に従う(前は必ず OS のブラウザで、本文のリンクの開き方がまちまちに見えた) */
    private fun openInOs(url: String) {
        runCatching { io.github.contentsview08.obb.ui.openExternal(getApplication(), url, prefs.openLinksInApp) }.onFailure { toast = "開けるアプリがありません" }
    }

    fun deleteLog(page: Page.Thread) {
        viewModelScope.launch {
            db.userOps.deleteLogs(listOf(page.summary))
            dropFromCounts(listOf(page.summary.id))
            forgetPositions(listOf(page.summary.id))
            back()
            // 消したスレを「進む」で開き直さない
            forwardPage = null
            // メニューの閲覧履歴とスレ一覧の未読の印から、消したスレをすぐ外す
            for (p in stack.filterIsInstance<Page.Threads>()) p.states = db.threadStates(p.board.url)
            reloadSide()
            toast = "ログを削除しました"
        }
    }

    // ── 書き込み ──

    /** 本文の最後に、新しい行として足す */
    private fun withLine(body: String, line: String) = if (body.isEmpty() || body.endsWith("\n")) body + line else body + "\n" + line

    /** 書き込み欄を開く。insert(「>>12」など)があれば本文の最後に足す */
    fun openReply(page: Page.Thread, insert: String? = null) {
        val r = page.reply
        // チャット欄をフッターに置いていなければ、画面いっぱいの書き込みの画面で出す
        if ("replyField" !in io.github.contentsview08.obb.ui.toolbarLayout(prefs, "thread").footer) r.popup = true
        viewModelScope.launch {
            if (!r.draftLoaded) {
                r.draftLoaded = true
                if (r.body.isEmpty()) r.body = db.draft(page.summary)
            }
            if (insert != null) r.body = withLine(r.body, insert)
            r.notice = null
            r.focusSeq++
        }
    }

    private suspend fun addUpload(url: String, name: String, size: Long, hash: String?, deleteUrl: String? = null) {
        db.userOps.addUpload(io.github.contentsview08.obb.data.UploadRecord(url, name, size, System.currentTimeMillis(), hash = hash, deleteUrl = deleteUrl))
        uploads = db.listUploads()
    }

    /**
     * 選んだ画像(一度に 10 枚まで)を 1 枚ずつ順番に上げ、上げ終わるたびに本文の最後に URL を足す(書き込みとスレ立てで共通)。
     * 上げている途中に選び足したら、列の後ろに並べる。上げ先は板で決める(hono-bbs の板はその掲示板の置き場、ほかは設定の上げ先。data/Uploader.kt)
     */
    fun attach(r: ReplyState, uris: List<android.net.Uri>, stamp: io.github.contentsview08.obb.data.Uploader.Stamp? = null) {
        if (uris.isEmpty()) return
        r.notice = null
        // ブラウザで開くだけの上げ先(imgur): 画面を開いて、上げたリンクは利用者に貼ってもらう(ここへは来ないはずだが、来ても列に入れない)
        if (openUploadPage(r)) return
        val running = r.uploading
        if (!running) r.uploads.forEach { it.inBatch = false }
        r.uploads.removeAll { it.state is UploadItem.State.Failed }
        r.uploads += uris.take(10).map { UploadItem(it, stamp) }
        if (uris.size > 10) r.notice = "一度に上げられるのは 10 枚までです(先頭の 10 枚だけ上げます)"
        if (running) return
        viewModelScope.launch {
            while (true) {
                val item = r.uploads.firstOrNull { it.state is UploadItem.State.Waiting } ?: break
                item.state = UploadItem.State.Uploading
                try {
                    val api = HonoBbs.apiFor(r.boardUrl)
                    val up = io.github.contentsview08.obb.data.Uploader
                    val (name, type, bytes) = up.prepareFor(getApplication(), item.uri, prefs.uploadMaxDimension, item.stamp)
                    // 同じ中身の画像を前に上げていれば、上げずにその URL を使う(履歴のハッシュで引く)
                    val hash = up.sha256(bytes)
                    val known = db.findUploadByHash(hash)
                    val sent = if (known != null) null else up.send(name, type, bytes, api, io.github.contentsview08.obb.data.Uploader.Options(prefs.uploadHost, prefs.imgbbApiKey, prefs.tadaupAuth, prefs.uploadAdult))
                    val url = known ?: sent!!.url
                    val deleteUrl = sent?.deleteUrl
                    // 設定の上げ先に上げられないもの(Pixhost に動画・10MB 超)は別の置き場に回したので、そう知らせる
                    if (sent != null && api == null && sent.hostKey != prefs.uploadHost) r.notice = "${if (type.startsWith("video/")) "動画" else "大きい画像"}なので ${sent.host} に上げました"
                    // いつも最新の本文に足す(前の画像の URL を消さない)
                    r.body = withLine(r.body, url + "\n")
                    addUpload(url, name, bytes.size.toLong(), hash, deleteUrl)
                    item.state = UploadItem.State.Done(url)
                } catch (e: Exception) {
                    uploadFailed(r, item, e)
                } catch (e: OutOfMemoryError) {
                    uploadOutOfMemory(r, item)
                }
            }
        }
    }

    /**
     * 上げ先がブラウザで開くだけのもの(imgur)なら、アップロードの画面を OS のブラウザで開いて true(hono-bbs の板はその掲示板の置き場なので false)。
     * ページの自動操作や WebView に入れるのは規約で禁止なので、開くだけ。上げたリンクは利用者が本文に貼る
     */
    fun openUploadPage(r: ReplyState): Boolean {
        if (HonoBbs.isBoardUrl(r.boardUrl)) return false
        val page = io.github.contentsview08.obb.data.Uploader.HOSTS.firstOrNull { it.key == prefs.uploadHost }?.openPage ?: return false
        runCatching {
            getApplication<android.app.Application>().startActivity(
                android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(page)).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }
        r.notice = "imgur のアップロードの画面をブラウザで開きました。上げたら、出てきたリンクを本文に貼ってください"
        return true
    }

    /** 思いがけない失敗(メモリが足りないなど)も、理由を出して次の画像へ進む */
    private fun uploadFailed(r: ReplyState, item: UploadItem, e: Exception) {
        val msg = (e as? io.github.contentsview08.obb.data.Uploader.UploadException)?.message
            ?: "${e.javaClass.simpleName}${e.message?.let { ": $it" } ?: ""}"
        item.state = UploadItem.State.Failed(msg)
        r.notice = "画像を上げられませんでした: $msg。画像を押すと上げ直します"
    }

    private fun uploadOutOfMemory(r: ReplyState, item: UploadItem) {
        item.state = UploadItem.State.Failed("メモリが足りません")
        r.notice = "画像が大きすぎて読めませんでした(メモリが足りません)。設定の「大きい画像を縮める」を小さくしてください"
    }

    fun retryUpload(r: ReplyState, item: UploadItem) {
        r.uploads.remove(item)
        attach(r, listOf(item.uri), item.stamp)
    }

    /** 本文から画像の URL を外す(サムネイルの ×) */
    fun removeImageUrl(r: ReplyState, url: String) {
        r.body = r.body.lines().filter { it.trim() != url }.joinToString("\n").let { if (it.contains(url)) it.replace(url, "") else it }
        r.uploads.removeAll { (it.state as? UploadItem.State.Done)?.url == url }
    }

    /** 書きかけを戻す(開いたとき 1 回。もう何か書いていたら、そちらを優先する) */
    fun loadDraft(page: Page.Thread) {
        val r = page.reply
        if (r.draftLoaded) return
        r.draftLoaded = true
        viewModelScope.launch { if (r.body.isEmpty()) r.body = db.draft(page.summary) }
    }

    private var draftJob: Job? = null
    /** 書くのが止まって少ししたら、書きかけを保存する(1 文字ごとに DB へ書かないように) */
    fun saveDraftLater(page: Page.Thread) {
        draftJob?.cancel()
        draftJob = viewModelScope.launch { kotlinx.coroutines.delay(400); db.saveDraft(page.summary, page.reply.body) }
    }

    fun saveDraft(page: Page.Thread) {
        viewModelScope.launch { db.saveDraft(page.summary, page.reply.body) }
    }

    /** 長押しの「「草」とすぐ書き込む」: >>番号 と定型文を、書き込み欄を開かずに送る */
    fun quickPost(page: Page.Thread, no: Int, phrase: String) {
        val r = page.reply
        if (r.sending) return
        val body = ">>$no\n$phrase"
        val mail = r.mail.trim()
        val over = TwoCh.overLimits(page.summary.boardUrl, body, r.name, mail)
        if (over.isNotEmpty()) { toast = over.joinToString(" / "); return }
        handlePost(page, body, r.name, mail, quick = true) { TwoCh.createPost(page.summary, PostInput(r.name, mail, body)) }
    }

    fun send(page: Page.Thread) {
        val r = page.reply
        if (r.sending || r.body.isBlank()) return
        val body = r.body
        val mail = r.mail.trim()
        val over = TwoCh.overLimits(page.summary.boardUrl, body, r.name, mail)
        if (over.isNotEmpty()) { r.notice = over.joinToString(" / "); return }
        handlePost(page, body, r.name, mail) { TwoCh.createPost(page.summary, PostInput(r.name, mail, body)) }
    }

    /** 5ch の書き込み確認で承諾した */
    fun acceptConfirm(page: Page.Thread) {
        val c = page.reply.confirm ?: return
        page.reply.confirm = null
        val p = page.reply.confirmPost ?: return
        handlePost(page, p.body, p.name, p.mail, p.quick) { TwoCh.submitConfirm(c) }
    }

    /** quick: 長押しの「すぐ書き込む」(書き込み欄の下書きは消さず、うまくいかなければ知らせで出す) */
    private fun handlePost(page: Page.Thread, body: String, name: String, mail: String, quick: Boolean = false, send: suspend () -> PostResult) {
        val r = page.reply
        viewModelScope.launch {
            r.sending = true
            r.notice = null
            try {
                when (val res = send()) {
                    is PostResult.Ok -> {
                        if (!quick) {
                            r.body = ""; r.uploads.clear()
                            // 書き込めたらキーボードをしまう(書いたレスと返事が見えるように)
                            r.blurSeq++
                            r.done = "書き込みました"
                            // 遅れて保存する書きかけが、空にしたあとで古い本文を書き戻さないように止める
                            draftJob?.cancel()
                            db.saveDraft(page.summary, "")
                            // 板ごとの既定値がある欄は、ふだんの値を書き換えない
                            val meta = prefs.boardMeta[page.summary.boardUrl]
                            if (meta?.defaultName == null) prefs.postName = name
                            // 欄ごとの履歴(名前・メール)に覚える
                            prefs.recordFieldHistory(name, mail)
                            if (meta?.defaultMail == null) prefs.postMail = mail
                        }
                        toast = "書き込みました"
                        // 自動更新の最中だと取り直しが飛ばされ、自分のレスが見つからない。終わるのを待ってから取り直す
                        while (page.loading) kotlinx.coroutines.delay(100)
                        // いま書いたレスが自分のレスへのアンカーでも、自分宛てとして知らせない
                        page.justPosted = body.trim()
                        refreshThread(page)?.join()
                        // 自分の書き込みを覚える。番号が返らない掲示板では、新着から同じ本文の一番新しいレスを探す
                        val no = res.resNumber ?: page.index.posts.lastOrNull { it.body.trim() == body.trim() }?.no
                        if (no != null) {
                            db.userOps.ownAdd(page.summary, no)
                            page.ownNos = page.ownNos + no
                        }
                        db.userOps.postAdd(page.summary, page.title, no, name, mail, body)
                    }
                    is PostResult.Auth -> r.auth = res
                    is PostResult.Confirm -> {
                        r.confirmPost = ConfirmPost(body, name, mail, quick)
                        r.confirm = res
                    }
                    is PostResult.Error -> if (quick) toast = res.message else r.notice = res.message
                }
            } catch (e: Exception) {
                if (quick) toast = "書き込めませんでした: ${e.message ?: e}" else r.notice = "書き込めませんでした: ${e.message ?: e}"
            } finally {
                r.sending = false
            }
        }
    }

    /** スレを立てる欄を開く。書きかけがなければ、板ごとの既定値かふだんの名前・メールを入れる */
    fun openNewThread(page: Page.Threads) {
        val r = page.newThread
        if (r.title.isEmpty() && r.body.isEmpty()) {
            val meta = prefs.boardMeta[page.board.url]
            r.name = meta?.defaultName ?: prefs.postName
            r.mail = meta?.defaultMail ?: prefs.postMail
        }
        r.open = true
    }

    /** スレを立てる。立てたら一覧を取り直し、同じスレタイのスレを開く */
    fun createThread(page: Page.Threads) {
        val r = page.newThread
        if (r.sending || r.title.isBlank() || r.body.isBlank()) return
        val mail = r.mail.trim()
        val over = TwoCh.overLimits(page.board.url, r.body, r.name, mail, r.title)
        if (over.isNotEmpty()) { r.notice = over.joinToString(" / "); return }
        // 板ごとの既定値がある欄は、ふだんの値を書き換えない
        val meta = prefs.boardMeta[page.board.url]
        if (meta?.defaultName == null) prefs.postName = r.name
        viewModelScope.launch {
            r.sending = true
            r.notice = null
            try {
                when (val res = TwoCh.createThread(page.board, r.title, PostInput(r.name, mail, r.body))) {
                    is PostResult.Ok -> {
                        val title = r.title.trim()
                        if (meta?.defaultMail == null) prefs.postMail = r.mail
                        r.title = ""
                        r.body = ""; r.uploads.clear()
                        r.open = false
                        prefs.setNewThreadDraft(page.board.url, "", "", "", "")
                        toast = "スレを立てました"
                        // 立てたあとの一覧の取り直しに失敗しても、立てられなかったとは出さない
                        runCatching { TwoCh.listThreads(page.board) }.onSuccess { list ->
                            page.threads = list
                            noteBoardCounts(page.board.url, list)
                            list.firstOrNull { it.title.trim() == title }?.let { openThread(it) }
                        }
                    }
                    is PostResult.Auth -> r.auth = res
                    is PostResult.Confirm -> r.confirm = res
                    is PostResult.Error -> r.notice = res.message
                }
            } catch (e: Exception) {
                r.notice = "立てられませんでした: ${e.message ?: e}"
            } finally {
                r.sending = false
            }
        }
    }

    // 中で画面のスレッドの処理を始めるので、すべてのプロパティを初期化したあとに置く
    init {
        prefs.onSettingChange = ::noteSettingChange
        Http.init(app)
        // hono-bbs のアカウント(保存してあれば、書き込みのときにログインして使う)
        if (prefs.honoUser.isNotEmpty()) HonoBbs.account = HonoBbs.Account(prefs.honoUser, prefs.honoPassword)
        io.github.contentsview08.obb.data.ImageStore.init(app)
        // 画像を同時に読む枚数: 設定(1・2・4)か、自動(Wi-Fi 4・モバイル 2)
        io.github.contentsview08.obb.data.ImageStore.limitSource = {
            when (prefs.imageParallel) { "1" -> 1; "2" -> 2; "4" -> 4; else -> if (io.github.contentsview08.obb.ui.isWifi(app)) 4 else 2 }
        }
        io.github.contentsview08.obb.data.VideoThumbs.init(app)
        io.github.contentsview08.obb.data.Favicons.db = db
        // 起動したら、前回の板のスレ一覧(初めてならエッヂ)
        val url = prefs.lastBoardUrl ?: "https://bbs.eddibb.cc/liveedge/"
        openBoard(Board(url, prefs.lastBoardName ?: "エッヂ"), root = true)
        // 最初から入れておく掲示板・板を足してから、左のメニューを読む
        viewModelScope.launch { runCatching { applyPresets() }; reloadSide() }
        viewModelScope.launch { uploads = db.listUploads() }
        viewModelScope.launch { snapshotFlow { renderKey() }.drop(1).collectLatest { rerenderAll() } }
        // 起動したら、しばらく開いていないスレのログを消す(設定)
        viewModelScope.launch { runCatching { pruneLogs(prefs.logRetentionDays) } }
        // 定期確認: アプリを開いている間は、閲覧履歴・お気に入りのスレ・キーワードをそれぞれの間隔で。閉じている間は WorkManager で
        viewModelScope.launch {
            val clock = io.github.contentsview08.obb.data.CrawlClock()
            kotlinx.coroutines.delay(30_000)
            while (true) {
                // 閉じている間は、ここで止まって起きない
                snapshotFlow { appVisible }.first { it }
                // キーワードは知らせるだけのものなので、知らせないときはスレ一覧を取りに行かない
                val keywordMin = if (prefs.osNotify && prefs.notifyKeyword && prefs.keywordRules.any { it.enabled }) prefs.keywordWatchMin else 0
                clock.due(System.currentTimeMillis(), prefs.historyCheckMin, prefs.favCheckMin, keywordMin)?.let { scope ->
                    // スレ一覧の読み取りが重いので、画面のスレッドでは動かさない(ANR になる)
                    runCatching { withContext(Dispatchers.Default) { io.github.contentsview08.obb.data.Crawler.run(app, db, prefs, scope) } }.onSuccess { updateRemoteCounts(remoteCounts + it) }
                }
                kotlinx.coroutines.delay(60_000)
            }
        }
        viewModelScope.launch {
            snapshotFlow { prefs.osNotify to prefs.historyCheckMin }.collect { runCatching { io.github.contentsview08.obb.data.Crawler.schedule(app, prefs) } }
        }
    }
}
