package io.github.contentsview08.obb.ui

import androidx.compose.ui.draw.clip
import androidx.compose.material.icons.filled.History
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.FormatSize
import androidx.compose.material.icons.automirrored.filled.Notes
import androidx.compose.material.icons.filled.GridOn
import androidx.compose.material.icons.filled.AccountTree
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.KeyboardDoubleArrowDown
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.UnfoldLess
import androidx.compose.material.icons.filled.UnfoldMore
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.PersonRemove
import androidx.compose.material.icons.filled.HowToReg
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.GroupRemove
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.VerticalAlignBottom
import androidx.compose.material.icons.filled.VerticalAlignTop
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import kotlin.math.roundToInt
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.imePadding
import kotlinx.coroutines.flow.first
import androidx.compose.ui.draw.shadow
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.ui.draw.drawBehind
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.Animatable
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.Page
import io.github.contentsview08.obb.bbs.Filter
import io.github.contentsview08.obb.bbs.Post
import io.github.contentsview08.obb.bbs.TwoCh
import io.github.contentsview08.obb.bbs.toImageUrl
import io.github.contentsview08.obb.data.NgRule
import io.github.contentsview08.obb.data.ThumbMode
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/** 絞り込みのタブ。「すべて」は FilterTabs で足す */
private val TABS: List<Pair<Filter, ImageVector>> = listOf(
    Filter.POPULAR to Icons.Filled.LocalFireDepartment,
    Filter.IMAGE to Icons.Filled.Image,
    Filter.VIDEO to Icons.Filled.PlayCircle,
    Filter.LINK to Icons.Filled.Link,
)

/** スレタイの後ろの番号([1234567890])。見せるときは省く */
private val TITLE_THREAD_NO = Regex("\\s*[\\[［][0-9]{6,12}[\\]］]\\s*$")

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun ThreadScreen(vm: AppViewModel, page: Page.Thread, modifier: Modifier = Modifier) {
    val index = page.index
    // AI NG: レス・条件・手の印が変わったときと、当たり具合が届いたときに判定し直す
    val ai = io.github.contentsview08.obb.data.AiModel
    LaunchedEffect(index, ai.version, ai.status, vm.prefs.aiNgEnabled, vm.prefs.aiNgRules, vm.prefs.aiNgOverrides) { vm.applyAiNg(page) }
    val context = LocalContext.current
    val view = androidx.compose.ui.platform.LocalView.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val bars = rememberHideOnScroll()
    // 一覧へ戻って「進む」で開き直しても残すためページに持つ
    var filter by page::filter
    var searching by page::searching
    var query by page::query
    // 検索の語(本文・頭の当たる所を目立たせる)
    val highlightTerms = remember(query) { io.github.contentsview08.obb.data.searchTerms(query) }
    // 下から順に。押した所の高さ・押したレスは、指を置いたときに控えておく
    val popups = remember { mutableStateListOf<PopupEntry>() }
    // アンカーをたどったレスに色を付けるのはやめた(スマホはキーボードがなく「今どのレスか」を示す意味がない。PC 版のカーソルの色とは別)
    var popupSeq by remember { mutableIntStateOf(0) }
    var downY by remember { mutableFloatStateOf(0f) }
    var downX by remember { mutableFloatStateOf(-1f) }
    var downNo by remember { mutableIntStateOf(0) }
    fun openPopup(posts: List<Post>, tree: List<io.github.contentsview08.obb.bbs.TreeRow>? = null, focus: Int? = null) {
        if (posts.isNotEmpty()) popups += PopupEntry(++popupSeq, posts, tree, downY, focus, downX)
    }
    // ポップアップを閉じて帯を出してから欄に入る。ポップアップが残ると欄を隠し、メニューの窓が閉じきる前だとキーボードが出ない
    fun replyWith(text: String?) {
        popups.clear()
        bars.show()
        vm.openReply(page, text)
    }
    var menu by remember { mutableStateOf(false) }
    var postMenu by remember { mutableStateOf<Post?>(null) }
    /** 種類「i」「n」と、そのレス */
    var headMenu by remember { mutableStateOf<Pair<Char, Post>?>(null) }
    /** 本文のリンクを長押しした(URL)。共有・コピー・ブラウザで開く */
    var linkMenu by remember { mutableStateOf<String?>(null) }
    var gallery by remember { mutableStateOf(false) }
    var nextSheet by remember { mutableStateOf(false) }
    /** 中身を見せている NG のレス */
    var revealed by remember { mutableStateOf(emptySet<Int>()) }
    var viewer by remember { mutableStateOf<String?>(null) }
    /** サムネイルから開いたときの、そのレスの画像とレス。null ならスレ全体 */
    var viewerPost by remember { mutableStateOf<Post?>(null) }
    var confirmDelete by remember { mutableStateOf(false) }
    fun askDeleteLog() { if (vm.prefs.confirmDeleteLog) confirmDelete = true else vm.deleteLog(page) }
    /** 設定「ツールバー設定」の並び(ヘッダー・フッターの部品)。定義は BarActions.kt */
    val toolbar = toolbarLayout(vm.prefs, "thread")
    /** チャット欄をフッターに出している。出していなければ、書き込みは画面いっぱいの書き込みの画面(ReplyFullSheet) */
    val replyField = "replyField" in toolbar.footer
    fun openReplyPanel() { page.reply.popup = true }
    fun favoriteItem() = MenuItem(if (page.favorite) "お気に入りのスレから外す" else "お気に入りのスレに足す", if (page.favorite) Icons.Filled.Bookmark else Icons.Outlined.BookmarkBorder) { vm.toggleFavoriteThread(page) }
    var styleSheet by remember { mutableStateOf(false) }
    val safeName = remember(page.title) { page.title.replace(Regex("[\\\\/:*?\"<>|]"), "_").take(60) }
    val saveText = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.CreateDocument("text/plain")) { uri -> if (uri != null) vm.saveThread(page, uri, html = false) }
    val saveHtml = androidx.activity.compose.rememberLauncherForActivityResult(androidx.activity.result.contract.ActivityResultContracts.CreateDocument("text/html")) { uri -> if (uri != null) vm.saveThread(page, uri, html = true) }
    /** 長押しで「AAとして表示」「文字列として表示」を選んだレス */
    var aaOverride by remember { mutableStateOf(mapOf<Int, Boolean>()) }
    var aaZoom by remember { mutableStateOf<Int?>(null) }
    /** 「選んでコピー」で開いているレスの番号 */
    var pickCopy by remember { mutableStateOf<Int?>(null) }
    var pinchLabel by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(pinchLabel) { if (pinchLabel != null) { delay(900); pinchLabel = null } }
    val swipe = rememberSwipeState()
    var ngEditing by remember { mutableStateOf<NgRule?>(null) }
    // 長押しの「詳しく設定して NG に」で開く、新しい NG の下書き(正規表現・この板だけ・期限・メモを決めて足す。設定の NgEditSheet と同じ板)
    var ngAdding by remember { mutableStateOf<NgRule?>(null) }
    // NG のレスだけ調べる。レスの数だけ毎回は調べない。判定の道具はルールが変わったときだけ作る(数百の正規表現を押すたびに作り直さない)
    val ngHitMatcher = remember(vm.prefs.ngRules) { io.github.contentsview08.obb.data.NgMatcher(vm.prefs.ngRules) }
    fun ngHitsOf(p: Post) = if (p.no in page.ngNos) ngHitMatcher.postHits(p, page.summary.boardUrl) else null
    // その文字ちょうどの NG は押すだけで外す。正規表現・部分一致は別のレスにも効いているので編集を開く
    fun ngOffItems(rules: List<NgRule>, what: String, value: String?): List<MenuItem> {
        val (exact, others) = io.github.contentsview08.obb.data.splitNgHits(rules, value)
        return (if (exact.isEmpty()) emptyList() else listOf(MenuItem("この${if (what == "ID") " ID " else what}を NG から外す", Icons.AutoMirrored.Filled.Undo) {
            exact.forEach { vm.removeNg(it) }
            vm.toast = "NG から外しました"
        })) + others.map { r ->
            MenuItem("$what の NG「${if (r.pattern.length > 12) r.pattern.take(12) + "…" else r.pattern}」を開く", Icons.Filled.EditNote) { ngEditing = r }
        }
    }
    fun idNgItems(p: Post): List<MenuItem> = p.id?.let { id ->
        listOf(
            MenuItem("この ID を NG に(今日だけ)", Icons.Filled.Schedule) { vm.addNg(NgRule("posterId", id, expiresOnDate = io.github.contentsview08.obb.data.today())) },
            MenuItem("この ID を NG に", Icons.Filled.Block) { vm.addNg(NgRule("posterId", id)) },
            MenuItem("この ID を詳しく設定して NG に…", Icons.Filled.EditNote) { ngAdding = NgRule("posterId", id) },
        )
    }.orEmpty()
    // 名前と本文は、そのままの文字で足すことがまずないので(ワッチョイの一部・言葉の一部)、いつも編集の板を開いて直してから足す。ID だけはその場で足せる
    fun nameNgItems(p: Post) = if (p.name.isBlank()) emptyList() else listOf(
        MenuItem("この名前を NG に…", Icons.Filled.Block) { ngAdding = NgRule("posterName", p.name) },
    )
    /** 本文の言葉の NG: 1 行目を入れた下書きを開き、言葉を直して(正規表現・期限・板も決めて)足す */
    fun wordNgItem(p: Post) = MenuItem("本文の言葉を NG に…", Icons.Filled.Block) {
        ngAdding = NgRule("content", p.body.lineSequence().firstOrNull { it.isNotBlank() }?.trim()?.take(30) ?: "")
    }
    val own = page.ownNos
    val toOwn = remember(index, own) { own.flatMap { index.replies[it] ?: emptyList() }.toSet() - own }
    val wifi = rememberIsWifi(vm.prefs.thumbMode == ThumbMode.WIFI)
    val autoLoad = when (vm.prefs.thumbMode) {
        ThumbMode.ALWAYS -> true
        ThumbMode.WIFI -> wifi
        ThumbMode.TAP, ThumbMode.NEVER -> false
    }
    val counts = remember(index, own) { Filter.entries.associateWith { index.count(it, own) } }
    // 実況モードでまだ出していないレスは並べない
    val liveLimit = page.scroll.liveLimit
    val shown = remember(index, filter, own, query, liveLimit) {
        var list = index.posts
        if (liveLimit != Int.MAX_VALUE) list = list.filter { it.no <= liveLimit }
        val f = filter
        if (f != null) list = list.filter { index.matches(it, f, own) }
        val terms = io.github.contentsview08.obb.data.searchTerms(query)
        if (terms.isNotEmpty()) list = list.filter { io.github.contentsview08.obb.data.matchesTerms("${it.no} ${it.name} ${it.id ?: ""} ${it.body}", terms) }
        list
    }
    // ツリー表示(見た目ごとの設定)。絞り込み・検索・実況モードの間は番号の順(設定はそのまま)
    val styleOpts = vm.prefs.styleOptions(vm.prefs.postStyle)
    val treeWanted = styleOpts.tree && vm.prefs.postStyle in io.github.contentsview08.obb.bbs.TREE_STYLES && filter == null && query.isBlank() && !page.scroll.liveOn
    // アンカー先として、ないものとして扱うレス(NG・AI NG であぼーん)
    val treeAborn = remember(page.ngNos, page.aiNg) { page.ngNos + page.aiNg.filterValues { it.rule.show != "mark" }.keys }
    // 組み立ては画面とは別のスレッドで。組み終わるまでは前の並びを出しておく(新着で組み直しても、行のキーで読んでいる位置が残る)
    var treeMemo by remember { mutableStateOf<Pair<List<Any>, List<io.github.contentsview08.obb.bbs.TreeLine>>?>(null) }
    // 新着(開いたときは既読より後、更新では届いた分)は木に入れず、後ろに新着のまとまりとして並べる(bbs/PostTree.kt)
    if (treeWanted) LaunchedEffect(index, treeAborn, styleOpts.treeDepth, page.freshFrom) {
        val key = listOf(index, treeAborn, styleOpts.treeDepth, page.freshFrom)
        if (treeMemo?.first == key) return@LaunchedEffect
        val lines = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) { io.github.contentsview08.obb.bbs.threadTree(index, treeAborn, styleOpts.treeDepth, page.freshFrom) }
        treeMemo = key to lines
    }
    val treeLines = if (treeWanted) treeMemo?.second else null
    /** 新着のまとまりの頭の行(「ここから未読」の線を出し、開いたときに送る先)。なければ -1 */
    val treeFreshAt = remember(treeLines, page.freshFrom) { treeLines?.let { io.github.contentsview08.obb.bbs.freshRowAt(it, page.freshFrom) } ?: -1 }
    val byNo = remember(index) { index.posts.associateBy { it.no } }
    /** アンカーツリー: ツリー表示と同じ組み立て(あぼーん・深さの上限も同じ)から、そのレスを含む根の部分木 */
    fun anchorTreeOf(no: Int) = io.github.contentsview08.obb.bbs.anchorTree(index, no, treeAborn, styleOpts.treeDepth)
    /** アンカーツリーをポップアップで開く。つながるレスがなければ開かない */
    fun openAnchorTree(no: Int) {
        val rows = anchorTreeOf(no).takeIf { it.size > 1 } ?: return
        openPopup(rows.mapNotNull { r -> byNo[r.no] }.distinctBy { it.no }, rows, no)
    }
    /** アンカー(>>n)を押したのと同じポップアップで、そのレスを出す(ツリーの重ねて出した分を押したとき) */
    fun openAnchor(no: Int) {
        val p = byNo[no] ?: return
        openPopup(listOf(p))
    }
    /** 並んでいる行のレス番号(2 回目以降の出現は 0)。スクロールの覚えとミニマップが使う */
    val rowNos = remember(treeLines, shown) { treeLines?.map { if (it.ghost || it.quote) 0 else it.no } ?: shown.map { it.no } }
    val rowCount = rowNos.size
    // 続けて並んだあぼーんのまとまり。絞り込み・検索の間はまとめない。薄く表示の NG は読めるのでまとめない。
    // ツリー表示では番号の順に並ばないのでまとめない
    val ngStyleNow = vm.prefs.ngMode
    val ngGroups = remember(index, page.ngNos, page.aiNg, ngStyleNow, vm.prefs.groupNg, filter, query, page.unreadFrom, treeWanted) {
        if (!vm.prefs.groupNg || filter != null || query.isNotBlank() || treeWanted) io.github.contentsview08.obb.data.NgRuns.NONE
        else io.github.contentsview08.obb.data.ngRuns(index.posts.map { it.no }, page.unreadFrom) { no ->
            val ai = page.aiNg[no]
            when {
                no in page.ngNos -> when (ngStyleNow) {
                    "aborn" -> io.github.contentsview08.obb.data.NgRunKind.RULE
                    "hide" -> io.github.contentsview08.obb.data.NgRunKind.SKIP
                    else -> null
                }
                ai?.rule?.show == "fold" -> io.github.contentsview08.obb.data.NgRunKind.AI
                ai?.rule?.show == "hide" -> io.github.contentsview08.obb.data.NgRunKind.SKIP
                else -> null
            }
        }
    }
    /** 広げたまとまり(先頭のレス番号) */
    var openRuns by remember { mutableStateOf(emptySet<Int>()) }
    val listState = page.listState
    // ポップアップを出している間は、いちばん上のポップアップを送る(後ろの本文は動かさない)
    VolumeScrollEffect(popups.lastOrNull()?.state ?: listState, enabled = vm.stack.lastOrNull() === page)

    val ctl = page.scroll
    var footerH by remember { mutableFloatStateOf(0f) }
    // 作ったときの並びを覚えたままだと、開いたときに位置が見つからず一番下へ飛ぶ
    val shownNow = androidx.compose.runtime.rememberUpdatedState(rowNos)
    val treeNow = androidx.compose.runtime.rememberUpdatedState(treeLines != null)
    val treeWantedNow = androidx.compose.runtime.rememberUpdatedState(treeWanted)
    val treeFreshAtNow = androidx.compose.runtime.rememberUpdatedState(treeFreshAt)
    val scroller = remember(page, listState) {
        ThreadScroller(ctl, listState, scope, { shownNow.value }, { footerH }, with(density) { 80.dp.toPx() }, { treeNow.value }, { treeFreshAtNow.value })
    }
    // 更新の前に既読を知らせる。「ここから未読」を古い位置で引き直さないように
    fun refresh(): kotlinx.coroutines.Job? {
        // 実況モードの間は、実況モードの間隔で取りに行くので、手では取りに行かない(更新ボタンは残りの時間を出して押せなくしている)
        if (ctl.liveOn) { vm.toast = "実況モードの間は自動で更新します"; return null }
        reportRead(ctl, scroller, vm, page); return vm.refreshThread(page, manual = true)
    }
    LaunchedEffect(page, index.posts.isNotEmpty()) {
        if (ctl.positioned || index.posts.isEmpty()) return@LaunchedEffect
        // レスの行が実際に並んでから位置を決める。並ぶ前(下の -END- の行だけのとき)に決めると、先頭へ送っても何も起きず、
        // そのあとレスが並んだときに一覧が -END- の行を画面に留めたまま一番下になる(見たことのないスレをツリー表示で開くと一番下が出ていた)。
        // 行の数(rowNos)は組み立てた並び、layoutInfo は並べ終えた一覧。後者が前者を含む大きさになるまで待つ。
        // ツリー表示のときは、ツリーが組み上がって並びが変わってから(番号の順の並びで決めると、組み上がった後にずれる)
        snapshotFlow {
            val rows = shownNow.value.size
            rows > 0 && listState.layoutInfo.totalItemsCount > rows && (!treeWantedNow.value || treeNow.value)
        }.first { it }
        // レスへ飛ぶときは、ふだんの開く位置を読んだことにしない
        val jumpNo = page.jumpNo
        ctl.keepJump = jumpNo != null
        if (jumpNo != null) {
            // 飛ぶ先が手元にあれば、最初の描画からそのレスを真ん中に(先頭を一瞬映さない)。まだなければ、届いてから下の処理で飛ぶ
            val here = index.posts.any { it.no == jumpNo }
            scroller.open(null, "top", jumpTo = jumpNo.takeIf { here })
            if (here && page.jumpNo == jumpNo) { page.jumpNo = null; reportRead(ctl, scroller, vm, page) }
        } else {
            // 覚えた位置は前に閉じたときのもの。開く位置の設定を先にし、全部読んでいたときだけそこへ戻す
            scroller.open(null, vm.prefs.openPosition, closed = vm.position(page.summary.id))
            reportRead(ctl, scroller, vm, page)
        }
    }
    // 飛ぶ先のレスは新着の取得で届くことがあるので、取り終えるまで待つ
    val fetched = page.loaded && !page.loading
    LaunchedEffect(page, page.jumpNo, ctl.positioned, index.posts.size, fetched) {
        val no = page.jumpNo ?: return@LaunchedEffect
        if (!ctl.positioned) return@LaunchedEffect
        if (index.posts.any { it.no == no }) {
            scroller.jumpToNow(no)
            page.jumpNo = null
            reportRead(ctl, scroller, vm, page)
        } else if (fetched) {
            page.jumpNo = null
            vm.toast = "$no 番のレスはありません"
        }
    }
    // 一覧へ戻って「進む」で開き直したとき: 一番下まで読んでいたなら一番下へ(戻る前と同じ所から続けて読めるように)。
    // 次の並べ直しで効く頼み方にして、最初の描画から一番下に(前の位置を一瞬映さない)
    remember(page) {
        if (ctl.positioned && vm.position(page.summary.id)?.bottom == true) {
            listState.requestScrollToItem(rowCount + 2)
            bars.show()
        }
        Unit
    }
    LaunchedEffect(index.posts.size) { scroller.grew(vm.prefs.autoScrollOnNew, vm.prefs.liveRefreshSec * 1000L) }
    // 一覧へ戻る直前に、待っている既読と位置を書く(位置が決まる前は、まだ読んでいないので書かない)
    DisposableEffect(page, scroller) {
        val flush = { if (ctl.positioned) reportRead(ctl, scroller, vm, page) }
        page.flushRead = flush
        onDispose { if (page.flushRead === flush) page.flushRead = null }
    }
    // grew のあとに外す(同じ組み立てで新着と取得の終わりが届いたときも、新着で位置を動かさないように)
    LaunchedEffect(fetched) { if (fetched) ctl.keepJump = false }
    LaunchedEffect(listState) {
        snapshotFlow { Triple(listState.firstVisibleItemIndex, listState.firstVisibleItemScrollOffset, listState.layoutInfo.totalItemsCount) }
            .collectLatest {
                // 見えたレスはすぐ覚え(速く流しても途切れないように)、既読を書くのは止まってから
                if (ctl.positioned) scroller.noteSeen()
                delay(300)
                if (ctl.positioned) reportRead(ctl, scroller, vm, page)
            }
    }
    // なぞらずに眺めているだけでも、少し経ったら見えているレスは読んだことにする
    LaunchedEffect(ctl.positioned) {
        if (!ctl.positioned) return@LaunchedEffect
        delay(READ_DWELL_MS + 100)
        reportRead(ctl, scroller, vm, page)
    }
    // 利用者がスクロールしたら、それ以降の新着へは動かして見せる
    LaunchedEffect(listState) {
        listState.interactionSource.interactions.collect {
            if (it is androidx.compose.foundation.interaction.DragInteraction.Start) ctl.untouched = false
        }
    }
    // 実況モードは開いているスレに対して。閉じたらやめる
    DisposableEffect(page) { onDispose { ctl.stopLive() } }
    if (ctl.liveOn) LaunchedEffect(page, listState) {
        runLiveMode(
            ctl, listState,
            // 本文の 1 行(本文の字 × 行間)。字を大きくしても体感の速さが変わらないように
            lineHeightPx = { with(density) { (io.github.contentsview08.obb.data.POST_BODY_BASE_PX * vm.prefs.bodyScale).sp.toPx() } * vm.prefs.lineHeight },
            speed = { vm.prefs.liveSpeed },
            report = { reportRead(ctl, scroller, vm, page) },
        )
    }
    // 新着の頭が見えたら(通り越したときも)札を消す
    LaunchedEffect(ctl.newToast) {
        val t = ctl.newToast ?: return@LaunchedEffect
        snapshotFlow { scroller.isVisible(t.second) || (listState.layoutInfo.visibleItemsInfo.firstOrNull { it.key is Int }?.key as Int? ?: 0) > t.second }.first { it }
        ctl.newToast = null
    }

    // 番号・ID・アンカー・URL を押したとき(組み立て済みの文字列から呼ばれる)
    SideEffect {
        page.links.onTag = { tag ->
            val v = tag.drop(2)
            when (tag[0]) {
                'a' -> {
                    val nos = v.split(',').map { it.toInt() }.toSet()
                    val list = index.posts.filter { it.no in nos }
                    openPopup(list)
                }
                'r' -> {
                    val no = v.toInt()
                    val list = (index.replies[no] ?: emptyList()).mapNotNull { n -> index.byNo[n] }
                    openPopup(list)
                }
                'i' -> openPopup(index.posts.filter { it.id == v }, focus = downNo)
                // 名前: 同じ名前のレス(タグはレス番号。名前に何が入っていてもよいように)
                'n' -> index.byNo[v.toInt()]?.let { src -> openPopup(index.posts.filter { it.name == src.name }, focus = src.no) }
                'x' -> v.toIntOrNull()?.let { if (it !in page.expandedImages) page.expandedImages += it }
                'u' -> when {
                    // 画像はサムネイルから見るので URL はブラウザで開く。サムネイルを出さない設定ならビューアーでしか見られない
                    toImageUrl(v)?.let { it in index.allImages } == true && vm.prefs.thumbMode == io.github.contentsview08.obb.data.ThumbMode.NEVER -> viewer = toImageUrl(v)
                    toImageUrl(v)?.let { it in index.allImages } == true -> openExternal(context, v, vm.prefs.openLinksInApp)
                    // 動画はアプリの中のブラウザの再生に任せる。10 秒送り・速さの切り替えなどがそのまま使える
                    io.github.contentsview08.obb.bbs.isVideoFileUrl(v) -> openExternal(context, v, true)
                    !vm.openUrl(v) -> openExternal(context, v, vm.prefs.openLinksInApp)
                }
            }
        }
    }

    fun runBarAction(id: String) {
        when (id) {
            "reply" -> openReplyPanel()
            "quickAccess" -> vm.openQuick()
            "search" -> { searching = true; bars.show() }
            "refresh" -> refresh()
            "favorite" -> vm.toggleFavoriteThread(page)
            "gallery" -> gallery = true
            "findNext" -> { vm.findNext(page); nextSheet = true }
            "autoScroll" -> if (ctl.liveOn) ctl.stopLive() else ctl.startLive()
            "top" -> scope.launch { listState.scrollToItem(0); bars.show() }
            "bottom" -> { scroller.toBottom(); bars.show() }
            "openBoard" -> vm.openBoardOf(page)
            "share" -> shareText(context, page.title, "${page.title}\n${TwoCh.webUrl(page.summary)}")
            "openBrowser" -> openExternal(context, TwoCh.webUrl(page.summary), false)
            "style" -> styleSheet = true
            "delete" -> askDeleteLog()
            else -> runNavAction(vm, id)
        }
    }

    val ended = page.archived || index.posts.size >= 1000

    /** 戻る操作で、スレを閉じる前に外すもの。外したら true */
    fun localBack(): Boolean {
        when {
            page.reply.open -> { page.reply.blurSeq++; vm.saveDraft(page) }
            searching || query.isNotEmpty() -> { searching = false; query = "" }
            popups.isNotEmpty() -> popups.clear()
            filter != null -> filter = null
            else -> return false
        }
        return true
    }
    BackHandler(enabled = page.reply.open || searching || query.isNotEmpty() || popups.isNotEmpty() || filter != null) { localBack() }

    val style = vm.prefs.postStyle
    fun iconKey(p: Post): String? = if (vm.prefs.iconFromWatchoi) watchoiOf(p.name) ?: p.id else p.id
    val iconCounts = remember(index, vm.prefs.iconFromWatchoi) { index.posts.mapNotNull { iconKey(it) }.groupingBy { it }.eachCount() }
    fun previewOf(no: Int): ReplyPreview? {
        val t = index.byNo[no] ?: return null
        val body = io.github.contentsview08.obb.bbs.splitBeIcon(t.body).second
        // 全文: 画面に出す本文(続いた空行を整えたもの)を全部。引用元があぼーんなら全文でも「あぼーん」の 1 行(PC と同じ)
        if (styleOpts.quote == "full" && no in page.ngNos) return ReplyPreview(no, null, "あぼーん")
        val full = if (styleOpts.quote == "full") index.info[no]?.display ?: body else null
        return ReplyPreview(no, iconKey(t), body.lineSequence().firstOrNull { it.isNotBlank() && !it.trimStart().startsWith(">>") }?.trim() ?: "", full, full != null && (page.rendered[no]?.aa ?: false))
    }
    fun replyOf(r: RenderedPost?): ReplyPreview? = if (styleOpts.quote == "none") null else r?.replyTo?.let { previewOf(it) }
    val postRow = @Composable { p: Post, prev: Post?, inMain: Boolean ->
        val hit = remember(p.no) { HeaderHit() }
        // 出る動きは、届いた時に画面に出ていたレスだけ。あとからスクロールして出てきたレスは、待たせずにすぐ描く
        val delayMs = ctl.flash[p.no]?.takeIf { System.currentTimeMillis() - ctl.flashAt < it + 150 }
        val anim = remember(p.no, delayMs) { if (delayMs != null) Animatable(0f) else null }
        val jf = ctl.jumpFlash?.takeIf { it.first == p.no }
        val jumpGlow = remember(jf) { if (jf != null) Animatable(1f) else null }
        if (jumpGlow != null) LaunchedEffect(jumpGlow) {
            delay(JUMP_FLASH_HOLD_MS)
            jumpGlow.animateTo(0f, tween(JUMP_FLASH_FADE_MS, easing = androidx.compose.animation.core.LinearEasing))
            if (ctl.jumpFlash == jf) ctl.jumpFlash = null
        }
        val flash = remember(p.no, delayMs) { if (anim != null) Animatable(1f) else null }
        if (anim != null) LaunchedEffect(anim) {
            delay(delayMs!!.toLong())
            launch { flash!!.animateTo(0f, tween(1000, easing = androidx.compose.animation.core.LinearEasing)) }
            anim.animateTo(1f, tween(180, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)))
        }
        // 実況モードのライブの段で出たレスは、ポンと出る(少し小さく下から現れて、元の大きさに)
        val popAt = ctl.livePop[p.no]?.takeIf { inMain && System.currentTimeMillis() - it < LIVE_POP_MS }
        val pop = remember(p.no, popAt) { if (popAt != null) Animatable(0f) else null }
        if (pop != null) LaunchedEffect(pop) { pop.animateTo(1f, tween(LIVE_POP_MS, easing = CubicBezierEasing(0.34f, 1.4f, 0.64f, 1f))) }
        // 光る色は色みのない白か黒。強調色だと配色によって見分けにくい
        val whiteFlash = Palette.dark || Palette.onSky(style)
        val flashColor = if (whiteFlash) Color.White else Color.Black
        Box(
            Modifier
                .then(if (anim != null) Modifier.graphicsLayer { alpha = anim.value; translationY = (1f - anim.value) * 8.dp.toPx() } else Modifier)
                .then(if (pop != null) Modifier.graphicsLayer {
                    val v = pop.value
                    alpha = v.coerceIn(0f, 1f)
                    scaleX = 0.94f + 0.06f * v; scaleY = scaleX
                    translationY = (1f - v) * 16.dp.toPx()
                    transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.5f, 1f)
                } else Modifier)
                .then(if (jumpGlow != null) Modifier.drawBehind { drawRect(flashColor.copy(alpha = JUMP_FLASH_ALPHA * jumpGlow.value)) } else Modifier)
                .then(if (flash != null) Modifier.drawBehind {
                    val f = flash.value
                    val a = if (f > 0.55f) 0.16f + (f - 0.55f) / 0.45f * 0.08f else f / 0.55f * 0.16f
                    drawRect(flashColor.copy(alpha = a * if (whiteFlash) 0.8f else 0.5f))
                } else Modifier)
                .onGloballyPositioned { hit.row = it }
                .pointerInput(p.no) {
                    awaitEachGesture {
                        val d = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                        downNo = p.no
                        // ID・名前の上での長押しは、字のリンクより先にここで受ける。リンクが指を受け取ると、離したときに押したことになる
                        val tag = hit.tagAt(d.position) ?: return@awaitEachGesture
                        val up = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
                            var e: androidx.compose.ui.input.pointer.PointerEvent
                            do {
                                e = awaitPointerEvent(PointerEventPass.Initial)
                                val c = e.changes.firstOrNull { it.id == d.id } ?: break
                                if ((c.position - d.position).getDistance() > viewConfiguration.touchSlop) break
                            } while (e.changes.any { it.pressed })
                            true
                        }
                        if (up == null) {
                            // 離すまでの指の動きは下へ渡さない(リンクも行の長押しも動かさない)
                            Haptics.longPress(view)
                            if (tag.startsWith("u:")) linkMenu = tag.substring(2) else headMenu = tag[0] to p
                            do { val e = awaitPointerEvent(PointerEventPass.Initial); e.changes.forEach { it.consume() } } while (e.changes.any { it.pressed })
                        }
                    }
                }
                .combinedClickable(
                    interactionSource = null, indication = null,
                    onClick = { openAnchorTree(p.no) },
                    onLongClick = {
                        // ID・名前の上の長押しは上で受けている
                        if (headMenu == null && linkMenu == null) { Haptics.longPress(view); postMenu = p }
                    },
                    // オフなら 1 回のタップを待たせない
                    onDoubleClick = if (vm.prefs.doubleTapReply) ({ Haptics.tick(view); replyWith(">>${p.no}\n") }) else null,
                ),
        ) {
            val ngStyle = vm.prefs.ngMode
            val ai = page.aiNg[p.no]
            if (ai != null && ai.rule.show != "mark" && p.no !in page.ngNos && p.no !in revealed) {
                if (ai.rule.show == "fold") Row(Modifier.fillMaxWidth().clickable { revealed = revealed + p.no }.padding(start = 14.dp, end = 8.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("${p.no}  あぼーん  ${ai.label}", Modifier.weight(1f), color = Palette.textMuted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    TextButton(onClick = { vm.markAi(p, ai.rule.id, if (ai.manual) null else false) }) { Text(if (ai.manual) "印を外す" else "当たらない", fontSize = 12.sp) }
                }
            } else if (p.no in page.ngNos && p.no !in revealed && ngStyle != "dim") {
                if (ngStyle == "aborn") Text(
                    // 外の行の長押しは、この押せる行に指を取られて届かないので、ここでも受ける
                    "${p.no}  あぼーん", Modifier.fillMaxWidth().combinedClickable(onLongClick = { Haptics.longPress(view); postMenu = p }) { revealed = revealed + p.no }.padding(horizontal = 14.dp, vertical = 10.dp),
                    color = Palette.textMuted, fontSize = 13.sp,
                )
            } else Column {
                if (ai != null && ai.rule.show == "mark") Text(ai.label, Modifier.padding(start = 14.dp, top = 4.dp), color = Palette.markPurple, fontSize = 11.sp)
                androidx.compose.runtime.CompositionLocalProvider(LocalHeaderHit provides hit) { WithoutBaseFont { page.rendered[p.no]?.let {
                val continued = styleOpts.group && ((index.replyCount[p.no] ?: 0) == 0 || (style == "line" && p.no in own)) && (style == "discord" || style == "line") && prev != null && p.id != null && prev.id == p.id && it.replyTo == null && prev.no !in page.ngNos
                if (p.no in page.ngNos && p.no !in revealed) Box(Modifier.graphicsLayer { alpha = 0.3f }) { PostItem(
                    it, style = style, id = p.id, continued = false, reply = null, onReply = {}, heat = null, aa = it.aa, own = false, toOwn = false,
                    info = null, autoLoad = false, gross = false,
                ) } else PostItem(
                    it, style = style, id = p.id, iconCount = iconCounts[iconKey(p)] ?: 0, continued = continued, reply = if (LocalInTree.current) null else replyOf(it),
                    highlight = highlightTerms,
                    onReply = { n -> index.byNo[n]?.let { t -> openPopup(listOf(t)) } },
                    heat = Palette.heat(index.heatCount[p.no] ?: 0),
                    imagesExpanded = p.no in page.expandedImages,
                    onAvatar = iconKey(p)?.let { k -> { openPopup(index.posts.filter { iconKey(it) == k }, focus = p.no) } },
                    aa = aaOverride[p.no] ?: it.aa, own = p.no in own, toOwn = p.no in toOwn, info = index.info[p.no], autoLoad = autoLoad, onImage = { url -> viewerPost = p; viewer = url }, onUrl = { url -> page.links.onTag("u:$url") }, gross = p.no in index.gross)
            } } }
            }
        }
    }
    // 「次の未読スレへ」の上に挟む空き。レスが画面に満たないとき、ボタンを見える範囲(フッターの上)の一番下に寄せ、
    // 長いスレの一番下と同じ位置にする(続けて押すときに、押す位置がスレごとに変わらないように)。
    // 空きはボタンの行の中に入れ、行の数は変えない(一番下の判定が最後の 2 行・-END- の行を見ているため)
    var nextUnreadH by remember { mutableIntStateOf(0) }
    val nextUnreadGap by remember {
        derivedStateOf {
            val info = listState.layoutInfo
            val items = info.visibleItemsInfo
            val btn = items.lastOrNull()?.takeIf { it.key == "nextUnread" }
            // 先頭から最後までが見えているとき(=画面に収まるとき)だけ。ボタンより上の行の高さは空きに左右されないので、測り直しても揺れない
            if (btn == null || nextUnreadH == 0 || items.first().index != 0 || items.first().offset != 0) 0
            else maxOf(0, info.viewportEndOffset - info.afterContentPadding - btn.offset - nextUnreadH)
        }
    }
    val atBottom by remember {
        derivedStateOf {
            val info = listState.layoutInfo
            val last = info.visibleItemsInfo.lastOrNull()
            !listState.canScrollForward || (last != null && last.index >= info.totalItemsCount - 2)
        }
    }

    val prefs = vm.prefs
    val gestures = if (!prefs.gesturesEnabled) emptyMap()
    // ポップアップが出ている間: 戻るでまとめて閉じ、先頭へ・一番下へは一番上のポップアップの中を送る。ほかは効かせない
    else if (popups.isNotEmpty()) buildGestures(
        prefs.gestures("thread"), "thread",
        mapOf(
            "back" to { popups.clear() },
            "top" to { scope.launch { popups.lastOrNull()?.state?.scrollToItem(0) }; Unit },
            "bottom" to { scope.launch { popups.lastOrNull()?.let { it.state.scrollToItem(maxOf(0, it.state.layoutInfo.totalItemsCount - 1)) } }; Unit },
        ),
    ).let { if ("right" in it) it else it + ("right" to SwipeAction("閉じる") { popups.clear() }) }
    else buildGestures(
        prefs.gestures("thread"), "thread",
        mapOf(
            "back" to { if (!localBack()) vm.back() },
            "reply" to { replyWith(null) },
            "bottom" to { scroller.toBottom(); bars.show() },
            "top" to { scope.launch { listState.scrollToItem(0); bars.show() }; Unit },
            "refresh" to { refresh(); Unit },
            "deleteLog" to { askDeleteLog() },
            "drawer" to { vm.drawerOpen = true },
            "search" to { searching = true; bars.show() },
            "quick" to { vm.openQuick() },
            "favorite" to { vm.toggleFavoriteThread(page) },
            "next" to { vm.findNext(page); nextSheet = true },
        ) + navGestureActions(vm),
    )
    bars.enabled = prefs.hideBarsOnScroll
    bars.atTop = { !listState.canScrollBackward }
    bars.atBottom = { !listState.canScrollForward }
    // 書いている間・返事が出ている間はフッターを隠さない
    fun footerShown() = if (page.reply.open || page.reply.done != null || page.reply.notice != null || !bars.enabled) 1f else 1f - bars.footerHidden
    val topPull = remember { PullState { Haptics.confirm(view) } }
    val bottomPull = remember { PullState { Haptics.confirm(view) } }
    val pullConn = remember(page) { PullConnection(topPull, bottomPull, density.density, scope) { refresh()?.join() } }
    // 実況モードの間は、ふだんの自動更新の設定とは別に、実況モードの間隔で取りに行く(下まで読んでいなくても)。
    // 入ったらすぐ取りに行き、取り終えてから間隔ごとに。次に取りに行く時刻を更新ボタンに出す
    if (ctl.liveOn) LaunchedEffect(prefs.liveRefreshSec, page) {
        val maxPosts = if (io.github.contentsview08.obb.bbs.HonoBbs.isBoardUrl(page.summary.boardUrl)) null else AUTO_REFRESH_MAX_POSTS
        var fails = 0
        try {
            while (true) {
                ctl.liveNextAt = 0L
                // ほかの取得(開いたときの取得など)の最中なら、それが済むのを待つ
                while (page.loading) delay(100)
                if (vm.appVisible && shouldAutoRefresh(true, page.archived, page.index.posts.size, maxPosts)) {
                    reportRead(ctl, scroller, vm, page)
                    vm.refreshThread(page, quiet = true)?.join()
                    // 失敗が続いたら次までの待ちを倍々に延ばす(掲示板が落ちているときに 3 秒ごとに叩き続けない)
                    fails = if (page.error != null) fails + 1 else 0
                }
                // 届いたレスが並んでから(高さが変わってから)ライブの段に入れるよう、少し描くのを待つ
                if (!ctl.livePrimed) { repeat(2) { androidx.compose.runtime.withFrameNanos { } }; ctl.livePrimed = true }
                val ms = backoffMs(prefs.liveRefreshSec * 1000L, fails)
                ctl.liveNextAt = System.currentTimeMillis() + ms
                delay(ms)
            }
        } finally { ctl.liveNextAt = 0L }
    }
    val refreshSec = if (ctl.liveOn) 0 else prefs.autoRefreshSec
    if (refreshSec > 0) LaunchedEffect(refreshSec, page) {
        val maxPosts = if (io.github.contentsview08.obb.bbs.HonoBbs.isBoardUrl(page.summary.boardUrl)) null else AUTO_REFRESH_MAX_POSTS
        var fails = 0
        while (true) {
            // 失敗が続いたら次までの待ちを倍々に延ばす(掲示板が落ちているときに同じ間隔で叩き続けない)
            delay(backoffMs(refreshSec * 1000L, fails))
            // アプリが裏にある間と、もう増えないスレ(dat 落ち・上限到達)では掲示板へ取りに行かない。もう増えないスレは開き直すまで止める
            if (!shouldAutoRefresh(true, page.archived, page.index.posts.size, maxPosts)) break
            if (vm.appVisible && !page.loading) {
                vm.refreshThread(page, quiet = true)?.join()
                fails = if (page.error != null) fails + 1 else 0
            }
        }
    }
    // キーボードが出たら、スレ表示ごと縮め、本文をキーボードの高さだけ送る。下のレスが隠れずに上がるように
    val imeInsets = androidx.compose.foundation.layout.WindowInsets.ime
    // 高さはキーボードの動きの間ずっと変わるので、組み立ての外で見る
    LaunchedEffect(listState, density) {
        // 開いたときに残っているキーボード(URL の入力など)は、ここで送った分ではないので、引っ込んでも本文を動かさない
        var lastIme = imeInsets.getBottom(density)
        var sent = 0f
        snapshotFlow { imeInsets.getBottom(density) }.collect { ime ->
            val d = ime - lastIme
            lastIme = ime
            if (d > 0) runCatching { sent += listState.scrollBy(d.toFloat()) }
            else if (d < 0 && sent > 0f) {
                val back = minOf(-d.toFloat(), sent)
                sent -= back
                runCatching { listState.scrollBy(-back) }
            }
        }
    }
    Box(
        modifier.fillMaxSize().background(if (LocalBackground.current != null) Color.Transparent else Palette.threadBg(vm.prefs.postStyle)).imePadding()
            .swipeGestures(swipe, gestures, onEdgeRight = if (prefs.gesturesEnabled && popups.isEmpty()) ({ vm.drawerOpen = true }) else null, sensitivity = prefs.gestureSensitivity)
            .pointerInput(Unit) { awaitEachGesture { awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial).position.let { downY = it.y; downX = it.x } } }
            // ピンチで本文の字の大きさを変える(設定に入る。設定 → 文字 で切れる)。1 本指の操作には触らない
            .pointerInput(prefs.pinchFont) {
                if (!prefs.pinchFont) return@pointerInput
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                    var acc = 1f
                    val start = vm.prefs.bodyScale
                    do {
                        val e = awaitPointerEvent(PointerEventPass.Initial)
                        if (e.changes.count { it.pressed } >= 2) {
                            acc *= e.calculateZoom()
                            val px = fontSizeOf(start * acc, 15)
                            val v = scaleOf(px, 15)
                            if (v != vm.prefs.bodyScale) { vm.prefs.bodyScale = v; Haptics.tick(view) }
                            pinchLabel = "本文 $px"
                            e.changes.forEach { it.consume() }
                        }
                    } while (e.changes.any { it.pressed })
                }
            },
    ) {
        Box(
            Modifier.fillMaxSize().clipToBounds().nestedScroll(bars.connection).nestedScroll(pullConn),
        ) {
            Box(Modifier.fillMaxSize()) {
                when {
                    // ツリー表示で開いたときは、組み上がるまで待つ(番号の順で開く位置を決めてから並びが変わらないように)
                    !page.loaded || (treeWanted && treeLines == null && !ctl.positioned && index.posts.isNotEmpty()) -> Skeleton(with(density) { bars.topHeight.toDp() }, post = true)
                    page.error != null && index.posts.isEmpty() -> LoadError(page.error, page.loading, with(density) { bars.topHeight.toDp() }, onBack = { if (!localBack()) vm.back() }, externalUrl = TwoCh.webUrl(page.summary), extra = { ArchiveSearchRows(vm, page) }) { refresh() }
                    // dat 落ちで過去ログも見つからず、レスが 1 つもない: 過去ログを探せる板なら、その道を出す
                    index.posts.isEmpty() && !page.loading && io.github.contentsview08.obb.bbs.Services.archiveFor(page.summary.boardUrl).isNotEmpty() ->
                        LoadError("レスがありません(dat 落ちで、過去ログも見つかりませんでした)", page.loading, with(density) { bars.topHeight.toDp() }, onBack = { if (!localBack()) vm.back() }, externalUrl = TwoCh.webUrl(page.summary), extra = { ArchiveSearchRows(vm, page) }) { refresh() }
                    // 位置が決まるまでは描かない(最初の並べ方は先頭なので、覚えた位置へ動かす前の 1 コマが先頭に見える)。その間は骨組みを重ねる
                    else -> LazyColumn(
                        Modifier.fillMaxSize().graphicsLayer { alpha = if (ctl.positioned || index.posts.isEmpty()) 1f else 0f }, state = listState,
                        contentPadding = PaddingValues(
                            top = with(density) { bars.topHeight.toDp() }, end = if (vm.prefs.showMinimap && rowCount > 1) MINIMAP_WIDTH + 2.dp else 0.dp,
                            bottom = with(density) { footerH.toDp() },
                        ),
                    ) {
                        val divider = when (style) {
                            "matome" -> Palette.border.copy(alpha = 0.3f)
                            "discord", "line" -> null
                            else -> Palette.border
                        }
                        if (treeLines != null) itemsIndexed(
                            treeLines, key = { _, l -> if (l.ghost) "g${l.parent}-${l.no}" else if (l.quote) "q${l.no}" else l.no }, contentType = { _, l -> if (l.ghost || l.quote) 2 else if (l.no in page.ngNos) 1 else 0 },
                        ) { i, l ->
                            val p = byNo[l.no] ?: return@itemsIndexed
                            // 新着のまとまりの頭に「ここから未読」の線(新着は下にまとまるので、レスごとの印は付けない)
                            if (i == treeFreshAt) UnreadDivider()
                            TreeRowFrame(l, divider, onGhost = { openAnchor(l.no) }) { postRow(p, null, !l.ghost && !l.quote) }
                        }
                        else itemsIndexed(shown, key = { _, it -> it.no }, contentType = { _, it -> if (it.no in page.ngNos) 1 else 0 }) { i, p ->
                            if (filter == null && query.isBlank() && p.no == page.unreadFrom) UnreadDivider()
                            // まとめた分は高さのない行にする。行の並びはレス番号のまま(スクロールの覚えがレスの並びに頼っているため)
                            val runFirst = ngGroups.firstOf[p.no]
                            val runClosed = runFirst != null && runFirst !in openRuns
                            if (runFirst == p.no) ngGroups.runs[p.no]?.let { run ->
                                NgRunRow(run, open = !runClosed) { openRuns = if (runClosed) openRuns + p.no else openRuns - p.no }
                            }
                            if (!runClosed) postRow(p, shown.getOrNull(i - 1), true)
                            if (!runClosed || runFirst == p.no) divider?.let { HorizontalDivider(color = it) }
                        }
                        item(key = "end") {
                            Row(
                                Modifier.fillMaxWidth().clickable {
                                    val mine = index.posts.filter { it.no in own }
                                    if (mine.isEmpty()) vm.toast = "このスレに自分の書き込みはありません" else openPopup(mine)
                                }.padding(horizontal = 6.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                val sky = Palette.onSky(style)
                                Box(Modifier.weight(1f).height(3.dp).background(if (sky) Palette.skyMuted.copy(alpha = 0.5f) else Palette.border))
                                Text(
                                    if (page.archived) "-END-(dat 落ち)" else "-END-", Modifier.padding(horizontal = 12.dp),
                                    color = if (sky) Palette.skyText else Palette.textMuted, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 3.sp,
                                )
                                Box(Modifier.weight(1f).height(3.dp).background(if (sky) Palette.skyMuted.copy(alpha = 0.5f) else Palette.border))
                            }
                        }
                        if (ended && vm.prefs.showNextCandidatesAtEnd && filter == null && query.isBlank()) item(key = "next") {
                            LaunchedEffect(Unit) { if (page.nextCandidates == null) vm.findNext(page) }
                            Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp).padding(bottom = 24.dp).border(1.dp, Palette.border, RoundedCornerShape(6.dp)).background(Palette.surface, RoundedCornerShape(6.dp))) {
                                NextCandidates(page) { vm.openThread(it) }
                            }
                        }
                        // 次スレの候補の後ろに置き、レスが少ないときは空きを挟んで一番下へ(nextUnreadGap)。
                        // 絞り込み・検索で少ないときも出す(PC 版と同じ)。出さない設定でも行は残す(一番下の判定が「最後の 2 行」を見ているので、行の数を変えない)
                        item(key = "nextUnread") {
                            val next = if (vm.prefs.showNextUnreadAtEnd) remember(index.posts.size, page.readNo) { vm.nextUnread(page) } else null
                            if (next == null) { Spacer(Modifier.height(16.dp)); return@item }
                            Spacer(Modifier.height(with(density) { nextUnreadGap.toDp() }))
                            Row(
                                Modifier.onSizeChanged { nextUnreadH = it.height }.fillMaxWidth().padding(horizontal = 12.dp).padding(bottom = 16.dp)
                                    .border(1.dp, Palette.border, RoundedCornerShape(6.dp)).background(Palette.surface, RoundedCornerShape(6.dp))
                                    .clickable { vm.openNextUnread(page, next.second) }
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(Icons.AutoMirrored.Filled.ArrowForward, null, tint = Palette.accent, modifier = Modifier.size(22.dp))
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text("次の未読スレへ(${next.first})", color = Palette.textMuted, fontSize = 11.sp, maxLines = 1)
                                    Text(next.second.title, color = Palette.textStrong, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Spacer(Modifier.width(8.dp))
                                Badge(badgeCount(next.third), Palette.unread, Palette.unreadText)
                            }
                        }
                    }
                }
                if (page.loaded && !ctl.positioned && index.posts.isNotEmpty() && !(treeWanted && treeLines == null)) Skeleton(with(density) { bars.topHeight.toDp() }, post = true)
            }

            if (vm.prefs.showMinimap && rowCount > 1) {
                val mapPosts = remember(treeLines, shown, byNo) { treeLines?.mapNotNull { byNo[it.no] } ?: shown }
                val mapSkip = remember(treeLines) { treeLines?.withIndex()?.filter { it.value.ghost || it.value.quote }?.map { it.index }?.toSet() ?: emptySet() }
                Minimap(
                    // 「ここから未読」の線: 番号の順は既読の次、ツリーは新着のまとまりの頭(freshFrom)
                    mapPosts, index, own, toOwn, if (filter != null || query.isNotBlank()) null else if (treeLines == null) page.unreadFrom else page.freshFrom.takeIf { it > 1 }, listState,
                    // フッターが隠れても伸ばさない。伸び縮みすると縮図が動いて見にくい
                    Modifier.align(Alignment.TopEnd).barPadding(top = { bars.topHeight * (1f - bars.hidden) + 4.dp.toPx() }, bottom = { footerH + 4.dp.toPx() }).padding(end = 2.dp)
                        .graphicsLayer { alpha = if (ctl.positioned) 1f else 0f },
                    onJump = { no, flash -> scroller.jumpTo(no, flash); bars.show(); if (ctl.liveOn && ctl.livePhase == LivePhase.LIVE) ctl.leaveLive() },
                    onDragEnd = { scroller.flashCenter() },
                    readNo = if (treeLines == null) page.readNo else 0,
                    skip = mapSkip,
                )
            } else if (rowCount > 1) {
                val progress by remember(rowCount) {
                    derivedStateOf {
                        val last = listState.layoutInfo.visibleItemsInfo.lastOrNull { it.key is Int }?.index ?: 0
                        (last + 1f) / rowCount
                    }
                }
                Box(
                    Modifier.align(Alignment.TopStart).barPadding(top = { bars.topHeight * (1f - bars.hidden) })
                        .fillMaxWidth(progress.coerceIn(0f, 1f)).height(2.dp).background(Palette.accent.copy(alpha = 0.7f)),
                )
            }

            SwipeLabel(swipe)

            Column(Modifier.fillMaxWidth().onSizeChanged { bars.topHeight = it.height.toFloat() }.graphicsLayer { translationY = -bars.hidden * bars.topHeight }) {
                if (searching) {
                    SearchBar(query, { query = it }, "レスを探す(本文・名前・ID)") { searching = false; query = "" }
                } else {
                    HeaderBar(remember(page.title) { page.title.replace(TITLE_THREAD_NO, "") }, onNav = { vm.drawerOpen = true }, onTitle = { menu = true }) {
                        // 設定「ボタンの配置」でヘッダーに置いた操作(既定はレス検索だけ)
                        for (id in toolbar.header) toolbarPart("thread", id)?.let { d -> if (!d.fills) ToolbarButton(d, vm.prefs, tint = if (d.id == "reply") Palette.accent else Palette.textMuted, showLabel = toolbar.header.size <= 3) { runBarAction(d.id) } }
                        MoreButton { menu = true }
                    }
                }
                FilterTabs(filter, counts) { filter = it }
                HorizontalDivider(color = Palette.border)
            }

            if (!atBottom && index.posts.isNotEmpty()) {
                Box(
                    Modifier.align(Alignment.BottomEnd).barPadding(bottom = { 14.dp.toPx() + footerH * footerShown() }).padding(end = if (vm.prefs.showMinimap && rowCount > 1) MINIMAP_WIDTH + 16.dp else 16.dp).size(48.dp)
                        .background(Palette.surface2, RoundedCornerShape(6.dp)).border(1.dp, Palette.borderStrong, RoundedCornerShape(6.dp))
                        .clickable { scroller.toBottom(); bars.show() },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Filled.KeyboardDoubleArrowDown, "一番下へ", tint = Palette.textBody) }
            }

            PullSpinner(topPull, 1, Modifier.align(Alignment.TopCenter).barPadding(top = { bars.topHeight * (1f - bars.hidden) }))
            PullSpinner(bottomPull, -1, Modifier.align(Alignment.BottomCenter).barPadding(bottom = { footerH * footerShown() }))

            // 実況モードの流す速さ。ヘッダーの下の右(縮図の左)に。動かすと設定の値がそのまま変わる
            if (ctl.liveOn) LiveSpeedSlider(
                prefs.liveSpeed, { prefs.liveSpeed = it },
                Modifier.align(Alignment.TopEnd).barPadding(top = { bars.topHeight * (1f - bars.hidden) + 8.dp.toPx() })
                    .padding(end = if (vm.prefs.showMinimap && rowCount > 1) MINIMAP_WIDTH + 8.dp else 10.dp),
                onTouch = { swipe.claimed = true },
            )

            ctl.newToast?.let { (count, first) ->
                val slide = remember(first) { Animatable(0f) }
                LaunchedEffect(first) { slide.animateTo(1f, tween(260, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f))) }
                Row(
                    Modifier.align(Alignment.BottomCenter).barPadding(bottom = { footerH * footerShown() + 20.dp.toPx() })
                        .graphicsLayer { alpha = slide.value; translationX = (1f - slide.value) * size.width * 1.1f }
                        .shadow(8.dp, RoundedCornerShape(50)).background(Palette.accent, RoundedCornerShape(50))
                        .clickable { ctl.newToast = null; scroller.toUnread(first, animate = true); ctl.flashJump(first) }.padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Filled.ArrowDownward, null, tint = Palette.accentText, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("新着 +$count", color = Palette.accentText, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                }
            }

            Box(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().onSizeChanged { footerH = it.height.toFloat() }
                    .graphicsLayer { translationY = (1f - footerShown()) * footerH },
            ) {
                ThreadFooter(vm, page, live = if (ctl.liveOn) LiveRefresh(ctl.liveNextAt, prefs.liveRefreshSec * 1000L) else null, parts = toolbar.footer, run = { runBarAction(it) }) { refresh() }
            }

        }
        pinchLabel?.let {
            Text(
                it, Modifier.align(Alignment.Center).background(Palette.surface3.copy(alpha = 0.95f), RoundedCornerShape(8.dp)).padding(horizontal = 16.dp, vertical = 10.dp),
                color = Palette.textStrong, fontSize = 15.sp, fontWeight = FontWeight.Bold,
            )
        }
        // 本文のスクロールの外に置く。中をスクロールしても、後ろの帯が隠れたり、引っぱって更新が動いたりしないように
        PopupLayer(
            popups, bg = Palette.threadBg(style), topInset = { bars.topHeight * (1f - bars.hidden) }, endInset = 0.dp,
            onCloseTop = { popups.removeAt(popups.lastIndex) },
            onGhost = { openAnchor(it) },
        ) { postRow(it, null, false) }
    }

    // ヘッダーのスレタイと ︙ は同じメニュー
    if (menu) {
        MenuSheet(
            listOf(
                listOfNotNull(
                    if (!replyField) MenuItem("書き込む", Icons.Filled.Edit) { openReplyPanel() } else null,
                    favoriteItem(),
                    MenuItem("更新", Icons.Filled.Refresh) { refresh() },
                    MenuItem("レス検索", Icons.Filled.Search) { searching = true; bars.show() },
                    styleMenuItem { styleSheet = true },
                    MenuItem(if (filter == Filter.OWN) "自分の書き込みの絞り込みを外す" else "自分の書き込みだけ(${counts[Filter.OWN] ?: 0})", Icons.Filled.Person) { filter = if (filter == Filter.OWN) null else Filter.OWN },
                    MenuItem("画像一覧", Icons.Filled.PhotoLibrary) { gallery = true },
                    MenuItem("次スレを探す", Icons.Filled.SkipNext) { vm.findNext(page); nextSheet = true },
                ),
                listOf(
                    MenuItem("板に戻る", Icons.AutoMirrored.Filled.List) { vm.openBoardOf(page) },
                    MenuItem("先頭へ", Icons.Filled.VerticalAlignTop) { scope.launch { listState.scrollToItem(0); bars.show() } },
                    MenuItem("一番下へ", Icons.Filled.VerticalAlignBottom) { scroller.toBottom(); bars.show() },
                    MenuItem("実況モード", Icons.Filled.LiveTv, checked = ctl.liveOn) { if (ctl.liveOn) ctl.stopLive() else ctl.startLive() },
                ),
                listOf(
                    MenuItem("コピー", Icons.Filled.ContentCopy, children = listOf(
                        MenuItem("スレタイをコピー", Icons.Filled.ContentCopy) { copyText(context, page.title); vm.toast = "スレタイをコピーしました" },
                        MenuItem("URL をコピー", Icons.Filled.Link) { copyText(context, TwoCh.webUrl(page.summary)); vm.toast = "URL をコピーしました" },
                        MenuItem("スレタイと URL をコピー", Icons.Filled.ContentCopy) { copyText(context, "${page.title}\n${TwoCh.webUrl(page.summary)}"); vm.toast = "スレタイと URL をコピーしました" },
                    )) {},
                    MenuItem("共有", Icons.Filled.Share, children = listOf(
                        MenuItem("共有する", Icons.Filled.Share) { shareText(context, page.title, "${page.title}\n${TwoCh.webUrl(page.summary)}") },
                        MenuItem("リンクをコピー", Icons.Filled.Link) { copyText(context, TwoCh.webUrl(page.summary)); vm.toast = "リンクをコピーしました" },
                    )) {},
                    MenuItem("スレを保存", Icons.Filled.Save, children = listOf(
                        MenuItem("HTML で保存", Icons.Filled.Save) { saveHtml.launch("$safeName.html") },
                        MenuItem("テキストで保存", Icons.Filled.Save) { saveText.launch("$safeName.txt") },
                    )) {},
                    MenuItem("ブラウザで開く", Icons.AutoMirrored.Filled.OpenInNew) { openExternal(context, TwoCh.webUrl(page.summary), false) },
                ),
                listOf(
                    MenuItem("NG", Icons.Filled.Block, children = listOf(
                        MenuItem("スレタイを NG に…", Icons.Filled.Block, danger = true) { ngAdding = NgRule("threadTitle", page.title) },
                    )) {},
                    MenuItem("ログを削除して閉じる", Icons.Filled.Delete, danger = true) { askDeleteLog() },
                ),
            ),
            header = {
                val count = index.posts.size
                val heat = page.summary.createdAt?.let { " ・ 勢い ${momentumText(momentumOf(count, it, System.currentTimeMillis()))}" }.orEmpty()
                MenuInfo(page.title.ifEmpty { page.summary.key }, "${count}レス$heat")
            },
        ) { menu = false }
    }
    aaZoom?.let { n -> page.rendered[n]?.let { AaZoom(it) { aaZoom = null } } }
    pickCopy?.let { n ->
        page.index.posts.firstOrNull { it.no == n }?.let { p ->
            PickCopyPanel(
                header = "${p.no} ${p.name} ${p.date}${p.id?.let { " ID:$it" } ?: ""}",
                body = p.body,
                onCopyHeader = { copyText(context, it); vm.toast = "コピーしました" },
                onCopyBody = { copyClip(vm, context, "body", it) },
                onDismiss = { pickCopy = null },
            )
        }
    }
    if (styleSheet) StyleSheet(vm.prefs, thread = true, onOpenSkins = { vm.openSkins() }, boardUrl = page.summary.boardUrl, onNotice = { vm.toast = it }) { styleSheet = false }

    if (ngEditing != null) {
        val r = ngEditing!!
        NgEditSheet(r, page.summary.boardUrl to (vm.favorites.firstOrNull { it.url == page.summary.boardUrl }?.name ?: page.summary.boardUrl), isNew = false, onDismiss = { ngEditing = null }, onDelete = { vm.removeNg(r); ngEditing = null }, boards = vm.favorites.map { it.url to it.name }) { vm.saveNg(it); ngEditing = null }
    }

    postMenu?.let { p ->
        val isAA = aaOverride[p.no] ?: page.rendered[p.no]?.aa ?: false
        MenuSheet(
            listOf(
                listOf(
                    MenuItem("返信", Icons.AutoMirrored.Filled.Reply) { replyWith(">>${p.no}\n") },
                    MenuItem("引用して返信", Icons.Filled.FormatQuote) {
                        val quote = p.body.lines().filter { it.isNotBlank() && !it.trimStart().startsWith(">>") }.take(3).joinToString("\n") { "> ${it.trim()}" }
                        replyWith(">>${p.no}\n$quote\n")
                    },
                ) +
                    vm.prefs.quickPhraseList.map { ph ->
                        MenuItem("「$ph」とすぐ書き込む", Icons.Filled.Bolt) { vm.quickPost(page, p.no, ph) }
                    } +
                    listOfNotNull(
                        if (anchorTreeOf(p.no).size > 1) MenuItem("アンカーツリーを表示", Icons.Filled.AccountTree) { openAnchorTree(p.no) } else null,
                    ),
                // すでに当たっている NG があれば、足す項目の代わりに外す項目を出す
                listOf(MenuItem("NG", Icons.Filled.Block, children = ngHitsOf(p).let { hits ->
                    (if (!hits?.id.isNullOrEmpty()) ngOffItems(hits!!.id, "ID", p.id) else idNgItems(p)) +
                        (if (!hits?.name.isNullOrEmpty()) ngOffItems(hits!!.name, "名前", p.name) else nameNgItems(p)) +
                        ngOffItems(hits?.body.orEmpty(), "本文", null) +
                        wordNgItem(p)
                } +
                vm.aiRulesFor(page).map { r ->
                    val on = page.aiNg[p.no]?.rule?.id == r.id
                    if (on) MenuItem("AI NG「${r.name}」に当たらない(誤判定)", Icons.Filled.Psychology) { vm.markAi(p, r.id, if (page.aiNg[p.no]?.manual == true) null else false) }
                    else MenuItem("AI NG「${r.name}」に当たる", Icons.Filled.Psychology) { vm.markAi(p, r.id, true) }
                }) {}),
                listOf(
                    MenuItem("ヘッダ含めてコピー", Icons.Filled.ContentCopy) {
                        copyText(context, "${p.no} ${p.name} ${p.date}${p.id?.let { " ID:$it" } ?: ""}\n${p.body}"); vm.toast = "コピーしました"
                    },
                    // 本文だけ・一部だけは、選ぶ画面で(ヘッダーと本文を別の欄に出し、それぞれで選べる)
                    MenuItem("選んでコピー", Icons.Filled.ContentCopy) { pickCopy = p.no },
                    MenuItem("共有", Icons.Filled.Share, children = TwoCh.postWebUrl(TwoCh.webUrl(page.summary), p.no).let { url ->
                        listOf(
                            MenuItem("共有する", Icons.Filled.Share) { shareText(context, page.title, "${page.title}\n$url") },
                            MenuItem("リンクをコピー", Icons.Filled.Link) { copyText(context, url); vm.toast = "リンクをコピーしました" },
                        )
                    }) {},
                    MenuItem(if (isAA) "文字列として表示" else "AAとして表示", if (isAA) Icons.AutoMirrored.Filled.Notes else Icons.Filled.GridOn) { aaOverride = aaOverride + (p.no to !isAA) },
                ) + listOfNotNull(
                    // 縮めて収めた AA は字が小さすぎて読めないことがある
                    if (isAA) MenuItem("AA を拡大して見る", Icons.Filled.ZoomIn) { aaZoom = p.no } else null,
                ),
                // ほかの専ブラ・ブラウザから書いたレスにも自分の印を付けられるように、手で付け外しする
                (p.no in own).let { isOwn ->
                    listOfNotNull(
                        if (isOwn) MenuItem("自分のレスの印を外す", Icons.Filled.PersonRemove) { vm.markOwn(page, p, own = false, sameId = false) }
                        else MenuItem("自分のレスの印を付ける", Icons.Filled.HowToReg) { vm.markOwn(page, p, own = true, sameId = false) },
                        if (p.id == null) null
                        else if (isOwn) MenuItem("同じ ID のレスすべての印を外す", Icons.Filled.GroupRemove) { vm.markOwn(page, p, own = false, sameId = true) }
                        else MenuItem("同じ ID のレスすべてに印を付ける", Icons.Filled.Group) { vm.markOwn(page, p, own = true, sameId = true) },
                    )
                },
            ),
            MenuAt.Center,
            // 名前を省略して出しているときも、長押しで書いた人と日時が分かるように
            header = { MenuInfo("${p.no}: ${p.name}${if (p.mail.isNotEmpty()) " [${p.mail}]" else ""}", "${p.date}${p.id?.let { " ID:$it" } ?: ""}") },
        ) { postMenu = null }
    }

    // 書き込みの画面(書き込み欄をチャットの形で出していないとき。画面いっぱい。ChMate と同じ形)。書き込めたら閉じる
    LaunchedEffect(page.reply.done) { if (page.reply.done != null && page.reply.popup) page.reply.popup = false }
    if (page.reply.popup) ReplyFullSheet(vm, page)
    // 本文のリンクの長押し: そのリンクを共有・コピー・ブラウザで開く(動画やソースのリンクを別のアプリに送れるように)
    linkMenu?.let { url ->
        MenuSheet(
            listOf(
                listOf(
                    MenuItem("開く", Icons.AutoMirrored.Filled.OpenInNew) { if (!vm.openUrl(url)) openExternal(context, url, vm.prefs.openLinksInApp) },
                    MenuItem("ブラウザで開く", Icons.AutoMirrored.Filled.OpenInNew) { openExternal(context, url, false) },
                    MenuItem("共有する", Icons.Filled.Share) { shareText(context, page.title, url) },
                    MenuItem("リンクをコピー", Icons.Filled.Link) { copyText(context, url); vm.toast = "リンクをコピーしました" },
                ),
            ),
            MenuAt.Center,
            header = { MenuInfo(url.removePrefix("https://").removePrefix("http://"), "リンク") },
        ) { linkMenu = null }
    }
    headMenu?.let { (kind, p) ->
        val sameId = if (kind == 'i' && p.id != null) index.posts.filter { it.id == p.id } else emptyList()
        val sameName = if (kind == 'n') index.posts.filter { it.name == p.name } else emptyList()
        MenuSheet(
            listOf(
                if (kind == 'i' && p.id != null) listOf(MenuItem("NG", Icons.Filled.Block, children = ngHitsOf(p)?.id.orEmpty().let { hits -> if (hits.isNotEmpty()) ngOffItems(hits, "ID", p.id) else idNgItems(p) }) {}) + listOf(
                    MenuItem("この ID のレスを見る(${sameId.size})", Icons.Filled.Search) { openPopup(sameId, focus = p.no) },
                    MenuItem("ID をコピー", Icons.Filled.ContentCopy) { copyClip(vm, context, "id", p.id) },
                ) else listOf(MenuItem("NG", Icons.Filled.Block, children = ngHitsOf(p)?.name.orEmpty().let { hits -> if (hits.isNotEmpty()) ngOffItems(hits, "名前", p.name) else nameNgItems(p) }) {}) + listOf(
                    MenuItem("同じ名前のレスを見る(${sameName.size})", Icons.Filled.Search) { openPopup(sameName, focus = p.no) },
                    MenuItem("名前をコピー", Icons.Filled.ContentCopy) { copyClip(vm, context, "name", p.name, stored = nameForField(p.name)) },
                // メールがあるレスは、メールもコピーできる(書き込み欄のメールの候補にたまる)
                ) + (if (p.mail.isNotBlank()) listOf(MenuItem("メールをコピー(${p.mail})", Icons.Filled.ContentCopy) { copyClip(vm, context, "mail", p.mail) }) else emptyList()),
            ),
            MenuAt.Center,
        ) { headMenu = null }
    }
    ngAdding?.let { r ->
        NgEditSheet(r, page.summary.boardUrl to (vm.favorites.firstOrNull { it.url == page.summary.boardUrl }?.name ?: page.summary.boardUrl), isNew = true, onDismiss = { ngAdding = null }, boards = vm.favorites.map { it.url to it.name }) { vm.addNg(it); ngAdding = null }
    }

    if (gallery) GalleryPanel(index.allImages, onOpen = { viewerPost = null; viewer = it }, save = { urls ->
        val nos = index.allImages.zip(index.allImagePosts).associate { (u, p) -> u to p.no }
        vm.saveImages(urls, page, nos)
    }) { gallery = false }

    if (nextSheet) {
        CenterPanel(onDismiss = { nextSheet = false }) {
            Column(Modifier.padding(bottom = 4.dp)) {
                NextCandidates(page) { nextSheet = false; vm.openThread(it) }
            }
        }
    }

    if (confirmDelete) ConfirmDeleteDialog(vm.prefs, onDelete = { vm.deleteLog(page) }) { confirmDelete = false }

    viewer?.let { url ->
        val own = viewerPost?.let { post -> index.info[post.no]?.images?.takeIf { url in it }?.let { post to it } }
        val place: suspend () -> io.github.contentsview08.obb.data.SavePlace = { vm.savePlaceOf(page) }
        if (own != null) ImageViewer(own.second, url, onClose = { viewer = null }, posts = own.second.map { own.first }, place = place)
        else if (url in index.allImages) ImageViewer(index.allImages, url, onClose = { viewer = null }, posts = index.allImagePosts, place = place)
        else ImageViewer(listOf(url), url, onClose = { viewer = null }, place = place)
    }
}

private fun reportRead(ctl: ThreadScrollCtl, scroller: ThreadScroller, vm: AppViewModel, page: Page.Thread) {
    val (last, pos) = scroller.progress()
    // 位置にはそのときの既読を添える(開き直すとき、同期で既読が先へ進んでいれば覚えた位置ではなく既読の次から)
    if (pos != null) vm.savePosition(page.summary.id, pos.copy(readNo = maxOf(ctl.sent, last, page.readNo)))

    if (last > ctl.sent) {
        ctl.sent = last
        vm.markRead(page, last)
    }
}

@Composable
private fun NgRunRow(run: io.github.contentsview08.obb.data.NgRun, open: Boolean, onToggle: () -> Unit) {
    val parts = listOfNotNull(if (run.ai > 0) "AI NG ${run.ai}" else null, if (run.rule > 0) "NG ${run.rule}" else null).joinToString("・")
    Row(Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(if (open) Icons.Filled.UnfoldLess else Icons.Filled.UnfoldMore, null, tint = Palette.textMuted, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(6.dp))
        Text(
            "${run.nos.first()}〜${run.nos.last()}  あぼーん × ${run.ai + run.rule}($parts)" + if (open) " — まとめる" else "",
            color = Palette.textMuted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun FilterTabs(filter: Filter?, counts: Map<Filter, Int>, onSelect: (Filter?) -> Unit) {
    Row(Modifier.fillMaxWidth().background(Palette.bar.copy(alpha = LocalBarAlpha.current))) {
        for ((f, icon) in TABS) Tab(Modifier.weight(1f), filter == f, { onSelect(if (filter == f) null else f) }) {
            // 絞り込みは大事な情報ではないので、アイコンは色を付けず控えめにする
            Icon(icon, null, tint = if (filter == f) Palette.accent else Palette.textMuted.copy(alpha = 0.8f), modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(3.dp))
            Text(f.label, fontSize = 14.sp, color = if (filter == f) Palette.accent else Palette.textMuted, maxLines = 1)
            val n = counts[f] ?: 0
            if (n > 0) Text("$n", Modifier.padding(start = 2.dp), fontSize = 10.sp, color = Palette.textMuted)
        }
        // 「すべて」はいつもの状態なので面を塗らない
        Tab(Modifier.weight(1f), filter == null || filter == Filter.OWN, { onSelect(null) }, wash = filter == Filter.OWN) {
            if (filter == Filter.OWN) {
                Icon(Icons.Filled.Person, null, tint = Palette.own, modifier = Modifier.size(17.dp))
                Text("自分", fontSize = 14.sp, color = Palette.accent)
            } else Text("すべて", fontSize = 14.sp, color = Palette.accent)
        }
    }
}

@Composable
private fun Tab(modifier: Modifier, active: Boolean, onClick: () -> Unit, wash: Boolean = true, content: @Composable () -> Unit) {
    Box(modifier.background(if (active && wash) Palette.accentWash else Color.Transparent).clickable(onClick = onClick).heightIn(min = 40.dp), contentAlignment = Alignment.Center) {
        Row(verticalAlignment = Alignment.CenterVertically) { content() }
        if (active) Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(2.dp).background(Palette.accent))
    }
}

/**
 * ツリー表示の 1 行: 段の分だけ字下げし(1 段 14dp)、字下げの左に段ごとの細い縦線。
 * 2 回目以降の出現と、新着のまとまりの引用元(前からのレス)は薄く出し、押すとアンカー(>>n)と同じポップアップでそのレスを出す(中のリンクや長押しは受けない)
 */
@Composable
private fun TreeRowFrame(line: io.github.contentsview08.obb.bbs.TreeLine, divider: Color?, onGhost: () -> Unit, content: @Composable () -> Unit) {
    val step = TREE_STEP
    val rule = Palette.textMuted.copy(alpha = 0.35f)
    Box(
        Modifier.fillMaxWidth().drawBehind {
            val s = step.toPx()
            for (k in 0 until line.depth) drawRect(rule, androidx.compose.ui.geometry.Offset(s * k + s / 2, 0f), androidx.compose.ui.geometry.Size(1.dp.toPx(), size.height))
        }.padding(start = step * line.depth),
    ) {
        val dim = line.ghost || line.quote
        Column(Modifier.fillMaxWidth().then(if (dim) Modifier.graphicsLayer { alpha = 0.5f } else Modifier)) {
            content()
            divider?.let { HorizontalDivider(color = it) }
        }
        if (dim) Box(Modifier.matchParentSize().clickable(remember { androidx.compose.foundation.interaction.MutableInteractionSource() }, null, onClick = onGhost))
    }
}

/** ツリー表示の字下げ 1 段(PC 版の TREE_INDENT 24px に合わせた比率。アンカーツリーのポップアップも同じ) */
val TREE_STEP = 14.dp

@Composable
private fun UnreadDivider() {
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f).height(3.dp).background(Palette.unreadInk.copy(alpha = 0.4f)))
        Text("ここから未読", Modifier.padding(horizontal = 12.dp), color = Palette.unreadInk, fontSize = 14.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.4.sp)
        Box(Modifier.weight(1f).height(3.dp).background(Palette.unreadInk.copy(alpha = 0.4f)))
    }
}


@Composable
private fun NextCandidates(page: Page.Thread, onOpen: (io.github.contentsview08.obb.bbs.ThreadSummary) -> Unit) {
    Text("次スレの候補", Modifier.padding(horizontal = 16.dp, vertical = 10.dp), color = Palette.textStrong, fontWeight = FontWeight.Bold)
    val list = page.nextCandidates
    when {
        list == null -> Text("探しています…", Modifier.padding(16.dp), color = Palette.textMuted, fontSize = 14.sp)
        list.isEmpty() -> Text("似たスレタイのスレは、まだ立っていないようです", Modifier.padding(16.dp), color = Palette.textMuted, fontSize = 14.sp)
        else -> for ((i, c) in list.withIndex()) {
            if (i > 0) HorizontalDivider(color = Palette.border)
            Column(Modifier.fillMaxWidth().clickable { onOpen(c.thread) }.padding(horizontal = 16.dp, vertical = 12.dp)) {
                Text(c.thread.title, color = Palette.textStrong, fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text((if (c.isNextNumber) "番号が次 ・ " else "") + "${c.thread.postCount}レス ・ ${relativeTime(c.thread.createdAt)}", color = Palette.textMuted, fontSize = 12.sp)
            }
        }
    }
}

/** 読めないスレの「このスレを〇〇で探す」(この板で過去ログを探せる連携だけ。スレタイで検索の窓を開く) */
@Composable
private fun ArchiveSearchRows(vm: AppViewModel, page: Page.Thread) {
    val context = androidx.compose.ui.platform.LocalContext.current
    // スレタイで探すので、スレタイが分からない(リンクから開いて一度も読めていない)ときは出さない
    if (page.title.ifEmpty { page.summary.title }.isBlank()) return
    for (svc in io.github.contentsview08.obb.bbs.Services.archiveFor(page.summary.boardUrl)) {
        Row(
            Modifier.padding(top = 14.dp).clip(RoundedCornerShape(10.dp)).border(1.dp, Palette.border, RoundedCornerShape(10.dp))
                .clickable {
                    val u = svc.searchUrl(page.title.ifEmpty { page.summary.title }, page.summary.boardUrl)
                    if (svc.open == io.github.contentsview08.obb.bbs.Services.Open.CAPTURE) vm.openSearchService(svc, page.title.ifEmpty { page.summary.title }, page.summary.boardUrl) else openExternal(context, u, false)
                }
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Filled.History, null, tint = Palette.accent, modifier = Modifier.size(20.dp))
            Text("このスレを${svc.label}", Modifier.padding(start = 10.dp), color = Palette.textStrong, fontSize = 14.sp)
        }
    }
}
