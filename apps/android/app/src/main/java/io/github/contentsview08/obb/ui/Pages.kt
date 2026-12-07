package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Reply
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Public
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import kotlinx.coroutines.launch
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.text.withStyle
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.bbs.Board
import io.github.contentsview08.obb.data.HistoryEntry
import io.github.contentsview08.obb.data.PAST_TABS
import io.github.contentsview08.obb.data.shownPastTabs

/** サイトの見せる名前(5ch の bbsmenu は「5ちゃんねる」と出す) */
fun siteLabel(url: String, name: String): String = if (url.contains("menu.5ch.")) "5ちゃんねる" else name

/**
 * 板を探す: サイト(5ちゃんねる・red-edge など) → カテゴリ → 板 の順に入っていく(スマホのファイルの選び方と同じ)。
 * 戻る(左上・端末の戻る)で 1 段上へ。☆ でお気に入り板に足す。押すとその板を開く。
 * 探す(虫めがね)は、いま見ているサイトの板の名前・カテゴリから
 */
@Composable
fun BoardsScreen(vm: AppViewModel, page: io.github.contentsview08.obb.Page.Boards) {
    var searching by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var urlDialog by rememberSaveable { mutableStateOf(false) }
    // 板一覧と同期で来た行は URL の書き方が違うことがあるので、同じ板の鍵で比べる
    val favKeys = remember(vm.favorites) { io.github.contentsview08.obb.data.favoriteKeys(vm.favorites) }
    androidx.compose.runtime.LaunchedEffect(Unit) { vm.reloadSites() }
    // サイトを選んだら、その板の一覧を読む
    androidx.compose.runtime.LaunchedEffect(page.site) { page.site?.let { if (vm.siteUrl != it || vm.boards.isEmpty()) vm.selectSite(it) } }
    val up = { if (page.category != null) page.category = null else page.site = null }
    androidx.activity.compose.BackHandler(enabled = page.site != null && !searching) { up() }
    androidx.activity.compose.BackHandler(enabled = searching) { searching = false; query = "" }
    val siteName = page.site?.let { u -> vm.sites.firstOrNull { it.first == u }?.let { siteLabel(it.first, it.second) } }
    Column(Modifier.fillMaxSize().background(Palette.base)) {
        if (searching) SearchBar(query, { query = it }, "板の名前・カテゴリ") { searching = false; query = "" }
        else if (page.site == null) HeaderBar("板を探す", onNav = { vm.drawerOpen = true })
        else HeaderBar(page.category ?: siteName ?: "", onNav = up, navIsBack = true) {
            BarIcon(Icons.Filled.Search, "探す") { searching = true }
            BarIcon(Icons.Filled.Refresh, "取り直す") { vm.loadBoards(refresh = true) }
        }
        HorizontalDivider(color = Palette.border)
        val loaded = page.site != null && vm.siteUrl == page.site
        when {
            // 探す: いま見ているサイトの板から
            searching && query.isNotBlank() -> {
                val q = query.trim()
                val hits = vm.boards.filter { it.name.contains(q, true) || (it.category ?: "").contains(q, true) }
                LazyColumn(Modifier.fillMaxSize()) {
                    items(hits, key = { it.url }) { b -> BoardRow(b, io.github.contentsview08.obb.data.favoriteKey(b.url) in favKeys, onStar = { on -> vm.setFavorite(b, on) }, onClick = { vm.openBoard(b) }) }
                    item { Spacer(Modifier.navigationBarsPadding()) }
                }
            }
            // 1 段目: サイト
            page.site == null -> LazyColumn(Modifier.fillMaxSize()) {
                item { SectionLabel("サイト") }
                items(vm.sites, key = { it.first }) { (url, name) ->
                    FolderRow(siteLabel(url, name), url.removePrefix("https://").substringBefore('/'), Icons.Filled.Public) { page.site = url; page.category = null }
                }
                item { SectionLabel("ほかの掲示板") }
                item { FolderRow("サイトを足す", "bbsmenu・hono-bbs のサイトの URL から", Icons.Filled.Add, chevron = false) { vm.openSettings("menus") } }
                item { FolderRow("URL で板・スレを開く", "板の一覧がない掲示板は、板・スレの URL から", Icons.Filled.Link, chevron = false) { urlDialog = true } }
                item { Spacer(Modifier.navigationBarsPadding()) }
            }
            vm.boardsLoading && (!loaded || vm.boards.isEmpty()) -> Hint("読み込み中…")
            vm.boardsError != null && vm.boards.isEmpty() -> Hint("読み込めませんでした: ${vm.boardsError}")
            // 2 段目: カテゴリ
            page.category == null -> {
                val cats = remember(vm.boards) { vm.boards.groupBy { it.category ?: "その他" }.map { it.key to it.value.size } }
                LazyColumn(Modifier.fillMaxSize()) {
                    items(cats, key = { it.first }) { (cat, n) -> FolderRow(cat, "$n 板", Icons.Filled.Folder) { page.category = cat } }
                    item { Spacer(Modifier.navigationBarsPadding()) }
                }
            }
            // 3 段目: 板
            else -> {
                val list = remember(vm.boards, page.category) { vm.boards.filter { (it.category ?: "その他") == page.category } }
                LazyColumn(Modifier.fillMaxSize()) {
                    items(list, key = { it.url }) { b -> BoardRow(b, io.github.contentsview08.obb.data.favoriteKey(b.url) in favKeys, onStar = { on -> vm.setFavorite(b, on) }, onClick = { vm.openBoard(b) }) }
                    item { Spacer(Modifier.navigationBarsPadding()) }
                }
            }
        }
    }
    if (urlDialog) OpenUrlDialog(vm) { urlDialog = false }
}

/** 段の見出し(小さく) */
@Composable
private fun SectionLabel(text: String) =
    Text(text, Modifier.fillMaxWidth().padding(start = 20.dp, top = 18.dp, bottom = 6.dp), color = Palette.textMuted, fontSize = 13.sp, fontWeight = FontWeight.Bold)

/** 入っていく行(サイト・カテゴリ): アイコン、名前と小さな説明、右に › */
@Composable
private fun FolderRow(title: String, sub: String?, icon: androidx.compose.ui.graphics.vector.ImageVector, chevron: Boolean = true, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 60.dp).padding(start = 20.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(icon, null, tint = Palette.textMuted, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f).padding(vertical = 10.dp)) {
            Text(title, color = Palette.textStrong, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (sub != null) Text(sub, color = Palette.textMuted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (chevron) Icon(Icons.Filled.ChevronRight, null, tint = Palette.textMuted)
    }
    HorizontalDivider(color = Palette.border)
}

/**
 * 板の行: ☆ 以外を押すと板を開き、☆ はお気に入りに入れる(★)・外す(☆)。
 * onStar には押した後の状態を渡す(見えている印から決め、見た目と結果をずらさない)
 */
@Composable
private fun BoardRow(b: Board, favorite: Boolean, onStar: (Boolean) -> Unit, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            b.name, Modifier.weight(1f).heightIn(min = 56.dp).clickable(onClick = onClick).padding(start = 20.dp, end = 8.dp).wrapContentHeight(Alignment.CenterVertically),
            color = Palette.textStrong, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        // 押せる広さは 56dp 四方。☆ は外枠だけの星、★ は塗った星(印だけで入っているかが分かるように)
        Box(Modifier.size(56.dp).clickable { onStar(!favorite) }.padding(end = 4.dp), contentAlignment = Alignment.Center) {
            Icon(
                if (favorite) Icons.Filled.Star else Icons.Filled.StarBorder, if (favorite) "お気に入りから外す" else "お気に入りに追加",
                Modifier.size(30.dp), tint = if (favorite) Palette.markFav else Palette.textMuted,
            )
        }
    }
    HorizontalDivider(color = Palette.border)
}

/**
 * 履歴の画面の枠: 題「履歴」と、未読(全板)・閲覧履歴・お気に入り・書き込み・画像の切り替えのタブ、その間に一覧。
 * タブの並びと置き場(ヘッダーの下・フッター)は設定の pastTabs・pastTabsPosition。
 * headerOverlay はヘッダーとタブの全体に重ねる帯(選んでいる間)
 */
@Composable
private fun PastFrame(
    vm: AppViewModel, current: String, onRefresh: (() -> Unit)?,
    actions: @Composable () -> Unit = {},
    headerOverlay: @Composable androidx.compose.foundation.layout.BoxScope.() -> Unit = {},
    belowHeader: @Composable () -> Unit = {},
    /** 上に重ねるパネルとして出す: 題はタブの名前、左はメニュー、右の × で閉じる、タブはいつも下 */
    panel: Boolean = false,
    content: @Composable () -> Unit,
) {
    val footer = panel || vm.prefs.pastTabsPosition == "footer"
    Column(Modifier.fillMaxSize().background(Palette.base)) {
        Box {
            Column {
                // 確かめている間は更新のボタンを回す(一覧の上にくるくるを重ねない)
                val refreshButton: @Composable () -> Unit = {
                    if (onRefresh != null) {
                        if (vm.checking) SpinningBarIcon("新着を確かめています") else BarIcon(Icons.Filled.Refresh, "新着を確かめる") { onRefresh() }
                    }
                }
                if (panel) HeaderBar(PAST_TABS.firstOrNull { it.first == current }?.second ?: "未読", onNav = { vm.drawerOpen = true }) {
                    actions()
                    refreshButton()
                    BarIcon(Icons.Filled.Close, "閉じる") { vm.closeUnread() }
                } else HeaderBar("履歴", onNav = { vm.drawerOpen = true }) {
                    actions()
                    refreshButton()
                }
                if (!footer) PastTabBar(vm, current, footer = false)
                HorizontalDivider(color = Palette.border)
            }
            headerOverlay()
        }
        belowHeader()
        // タブが画面の下の余白を受け持つので、一覧の側で重ねて空けない
        val insets = if (footer) Modifier.consumeWindowInsets(androidx.compose.foundation.layout.WindowInsets.navigationBars) else Modifier
        Box(Modifier.weight(1f).fillMaxWidth().then(insets)) { content() }
        if (footer) {
            HorizontalDivider(color = Palette.border)
            PastTabBar(vm, current, footer = true)
        }
    }
}

/** 履歴のタブ。スレ一覧のタブと同じ見た目。余った幅は等分して足し、入りきらなければ横に動かせる */
@Composable
private fun PastTabBar(vm: AppViewModel, current: String, footer: Boolean) {
    val tabs = shownPastTabs(vm.prefs.pastTabs)
    val height = if (footer) vm.prefs.footerHeight else PAST_TAB_HEIGHT
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().background(Palette.bar).then(if (footer) Modifier.navigationBarsPadding() else Modifier)) {
        val available = constraints.maxWidth
        androidx.compose.ui.layout.Layout(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            content = {
            for (k in tabs) {
                val on = k == current
                // 未読は未読のレスの数の合計(スレの数ではない)
                val count = when (k) { "unread" -> vm.unreadTotal; "fav" -> vm.favThreads.size; else -> 0 }
                Box(
                    Modifier.clickable(enabled = !on) { vm.openPast(k) }
                        .background(if (on) Palette.accentWash else Color.Transparent).heightIn(min = height.dp).padding(horizontal = 10.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(PAST_TABS.first { it.first == k }.second, color = if (on) Palette.accent else Palette.textMuted, fontSize = 14.sp, maxLines = 1, softWrap = false)
                        if (count > 0) {
                            if (k == "unread") UnreadBadge(count)
                            else Text(badgeCount(count), color = Palette.textMuted, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
                        }
                    }
                    // 選んでいる印の線は本文の側に引く
                    if (on) Box(Modifier.matchParentSize()) {
                        Box(Modifier.align(if (footer) Alignment.TopCenter else Alignment.BottomCenter).fillMaxWidth().height(2.dp).background(Palette.accent, RoundedCornerShape(1.dp)))
                    }
                }
            }
            },
        ) { measurables, _ ->
            val natural = measurables.map { it.maxIntrinsicWidth(Int.MAX_VALUE) }
            val spare = maxOf(0, available - natural.sum())
            val extra = spare / measurables.size
            val placeables = measurables.mapIndexed { i, m ->
                // 割り切れない分は前のタブから 1 画素ずつ足し、右端に隙間を残さない
                m.measure(androidx.compose.ui.unit.Constraints.fixedWidth(natural[i] + extra + if (i < spare % measurables.size) 1 else 0))
            }
            layout(placeables.sumOf { it.width }, placeables.maxOf { it.height }) {
                var x = 0
                for (pl in placeables) { pl.placeRelative(x, 0); x += pl.width }
            }
        }
    }
}

internal const val PAST_TAB_HEIGHT = 44

/** 履歴の行の補足に出す dat 落ちの字(この部分だけ赤くする) */
private const val ARCHIVED_LABEL = "dat 落ち"

/** 過去のスレの 1 行(どのタブでも同じ形): スレタイ、下に板と時間、右に レス数と未読。書き込みのタブは、書いた本文を下に */
@Composable
private fun PastRow(
    vm: AppViewModel, t: io.github.contentsview08.obb.bbs.ThreadSummary, meta: String, total: Int?, unread: Int,
    archived: Boolean = false, own: String? = null, ownNo: Int? = null, checked: Boolean? = null,
    /** 読んだスレ(未読なし)のスレタイを薄くするか。閲覧履歴では読んだものが混ざるので薄くし、お気に入り・未読ではほとんど読んだものなので薄くしない */
    dimRead: Boolean = true,
    /** お気に入りのスレ(読んだスレの色を、細かい色「読んだお気に入りのスレのスレタイ」にする) */
    favorite: Boolean = false,
    onLongClick: ((androidx.compose.ui.geometry.Rect?) -> Unit)? = null, onClick: (() -> Unit)? = null,
) = WithoutBaseFont {
    // のぞく窓をこの行の位置から広げる
    val anchor = rememberPeekAnchor()
    val view = androidx.compose.ui.platform.LocalView.current
    // スレ一覧と同じく、字の大きさはスレ一覧の文字で決める
    val k = vm.prefs.listFontScale
    @OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
    Row(
        Modifier.fillMaxWidth().height(IntrinsicSize.Min).peekAnchor(anchor).combinedClickable(onLongClick = onLongClick?.let { f -> { f(anchor.screenRect(view)) } }) { if (onClick != null) onClick() else vm.openThread(t) },
    ) {
        // 左の帯: 未読があれば未読の色(未読が多いほど濃く)
        Box(Modifier.width(3.dp).fillMaxHeight().background(if (unread > 0) Palette.unread.copy(alpha = 0.35f + 0.65f * minOf(1f, kotlin.math.log10(unread + 1f) / 2.5f)) else Color.Transparent))
        // 選んでいる間は、行を押すと選ぶ(チェックは飾りで、押した指は行が受ける)
        if (checked != null) androidx.compose.material3.Checkbox(checked, null, Modifier.align(Alignment.CenterVertically).padding(start = 10.dp), colors = androidx.compose.material3.CheckboxDefaults.colors(checkedColor = Palette.accent))
        // 字を小さくしたら余白も一緒に狭く(スレ一覧の行と同じ)
        Column(Modifier.weight(1f).padding(start = (13 * k).dp, end = (12 * k).dp, top = (10 * k).dp, bottom = (10 * k).dp)) {
            Text(
                t.title.ifEmpty { t.key }, color = if (unread > 0 || !dimRead) Palette.textStrong else if (favorite) Palette.threadFavReadTitle else Palette.threadReadTitle, fontSize = (15 * k).sp, lineHeight = (20 * k).sp,
                maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = if (unread > 0) FontWeight.SemiBold else FontWeight.Normal,
            )
            if (own != null) Row(Modifier.padding(top = (5 * k).dp), verticalAlignment = Alignment.Top) {
                if (ownNo != null) Badge(">>$ownNo", Palette.ownWash, Palette.own)
                Spacer(Modifier.width(6.dp))
                Text(own, color = Palette.textBody, fontSize = (13 * k).sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                // dat 落ちは、補足の「dat 落ち」の字だけを赤に(スレタイや行は変えない)
                Text(
                    androidx.compose.ui.text.buildAnnotatedString {
                        val at = meta.indexOf(ARCHIVED_LABEL)
                        if (at < 0) append(meta)
                        else {
                            append(meta.substring(0, at))
                            withStyle(androidx.compose.ui.text.SpanStyle(color = Palette.markDanger)) { append(ARCHIVED_LABEL) }
                            append(meta.substring(at + ARCHIVED_LABEL.length))
                        }
                    },
                    Modifier.weight(1f), color = Palette.textMuted, fontSize = (11 * k).sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
                if (total != null) Text("${total}レス", color = Palette.textMuted, fontSize = (11 * k).sp)
                if (unread > 0) {
                    Spacer(Modifier.width(8.dp))
                    UnreadBadge(unread)
                }
            }
        }
    }
    HorizontalDivider(color = Palette.border)
}

private fun boardName(vm: AppViewModel, url: String) = vm.favorites.firstOrNull { it.url == url }?.name ?: url.removePrefix("https://").trimEnd('/')

/** 未読の数の札 */
@Composable
internal fun UnreadBadge(unread: Int) {
    Badge(badgeCount(unread), Palette.unread, Palette.unreadText)
}

/** 書いた本文の頭の行(アンカーだけの行は飛ばす) */
internal fun postedHeadLine(body: String): String? = body.lines().firstOrNull { it.isNotBlank() && !it.trimStart().startsWith(">>") }?.trim()

/** 過去のスレの「未読」「閲覧」「お気に入り」のタブ。読んだ位置と、手元で分かっている未読の数 */
@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
fun ThreadEntryList(vm: AppViewModel, tab: String, entries: List<HistoryEntry>, empty: String, onRefresh: (() -> Unit)? = null, panel: Boolean = false) {
    val refresh = onRefresh ?: { vm.checkNew(entries, force = true) }
    var menuFor by remember { mutableStateOf<PeekTarget?>(null) }
    val hv = androidx.compose.ui.platform.LocalView.current
    menuFor?.let { p -> ThreadPeek(vm, p, hasLog = true) { menuFor = null } }
    // お気に入りのスレは、開いたときに新着を確かめる(開いた直後は一覧がまだ空なので、そろったときにも)
    androidx.compose.runtime.LaunchedEffect(tab, entries.size) { if (tab == "fav") vm.checkNew(entries) }
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()
    val pullState = androidx.compose.material3.pulltorefresh.rememberPullToRefreshState()
    val swipe = rememberSwipeState()
    // スレタイ検索(未読・閲覧・お気に入りのどのタブでも)。閲覧のふだんの一覧は 300 件までなので、探すあいだは全部から探す
    var searching by remember(tab) { mutableStateOf(false) }
    var query by remember(tab) { mutableStateOf("") }
    var pool by remember(tab) { mutableStateOf<List<HistoryEntry>?>(null) }
    androidx.compose.runtime.LaunchedEffect(searching, entries) { if (searching) pool = if (tab == "history") vm.allHistory() else entries }
    val shown = remember(entries, pool, searching, query) {
        val terms = io.github.contentsview08.obb.data.searchTerms(query)
        if (!searching) entries else (pool ?: entries).filter { io.github.contentsview08.obb.data.matchesTerms(it.thread.title, terms) }
    }
    androidx.activity.compose.BackHandler(enabled = searching) { searching = false; query = "" }
    // 閲覧のタブで選んでログを消す。選ぶのは見えている行(検索で絞っていれば絞った中)から
    var selecting by remember(tab) { mutableStateOf(false) }
    var selected by remember(tab) { mutableStateOf(emptySet<String>()) }
    var confirmDel by remember(tab) { mutableStateOf(false) }
    val picked = remember(shown, selected) { shown.filter { it.thread.id in selected }.map { it.thread } }
    // お気に入りのスレ(閲覧・未読のタブに混ざっているものも、お気に入りのスレタイの色で)
    val favIds = remember(vm.favThreads) { vm.favThreads.map { it.thread.id }.toSet() }
    fun stopSelecting() { selecting = false; selected = emptySet() }
    androidx.activity.compose.BackHandler(enabled = selecting) { stopSelecting() }
    if (confirmDel) ConfirmDeleteDialog(vm.prefs, count = picked.size, onDelete = { vm.deleteLogsOf(picked); stopSelecting() }) { confirmDel = false }
    Box(Modifier.fillMaxSize().then(pastGestures(vm, listState, refresh, swipe))) {
    PastFrame(
        vm, tab, refresh,
        panel = panel,
        actions = {
            BarIcon(Icons.Filled.Search, "スレタイを探す") { searching = true }
            if (tab == "history" && entries.isNotEmpty()) BarIcon(Icons.Filled.Checklist, "選んでログを削除") { selecting = true }
        },
        // 選んでいる間の帯はヘッダーに重ねる(差し込むと、一覧が下にずれて押す所が動く)
        headerOverlay = {
            if (selecting) Row(Modifier.matchParentSize().background(Palette.bar).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                BarIcon(Icons.Filled.Close, "選ぶのをやめる") { stopSelecting() }
                Text("${picked.size} 件", Modifier.weight(1f), color = Palette.textStrong, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                val allOn = shown.isNotEmpty() && picked.size == shown.size
                TextButton(onClick = { selected = if (allOn) emptySet() else shown.map { it.thread.id }.toSet() }) { Text(if (allOn) "すべて外す" else "すべて選ぶ", color = Palette.textBody) }
                TextButton(onClick = { confirmDel = true }, enabled = picked.isNotEmpty()) {
                    Icon(Icons.Filled.Delete, null, tint = if (picked.isNotEmpty()) Palette.markDanger else Palette.textMuted, modifier = Modifier.size(18.dp))
                    Text("ログを削除", color = if (picked.isNotEmpty()) Palette.markDanger else Palette.textMuted, fontWeight = FontWeight.Bold)
                }
            }
        },
        belowHeader = { if (searching) SearchBar(query, { query = it }, "スレタイを探す") { searching = false; query = "" } },
    ) {
        if (searching && shown.isEmpty() && pool != null) Hint("見つかりませんでした")
        // 未読を確かめている間に空なら、何もない画面でくるくるだけが回らないよう、確かめていることを出す
        else if (entries.isEmpty() && tab == "unread" && vm.checking) Hint("新着を確かめています…")
        else if (entries.isEmpty()) Hint(empty)
        else androidx.compose.material3.pulltorefresh.PullToRefreshBox(
            isRefreshing = vm.checking, onRefresh = { refresh() }, modifier = Modifier.fillMaxSize(), state = pullState,
            // パネルでは一覧の上にくるくるを重ねない(ヘッダーの更新のボタンが回る)
            indicator = { if (!panel) androidx.compose.material3.pulltorefresh.PullToRefreshDefaults.Indicator(state = pullState, isRefreshing = vm.checking, modifier = Modifier.align(Alignment.TopCenter)) },
        ) { LazyColumn(Modifier.fillMaxSize(), state = listState) {
            items(shown, key = { it.thread.id }) { h ->
                // 掲示板で分かったレス数と手元の数の大きい方で未読を数える(-1 は dat 落ち。未読の一覧・札と同じ数え方)
                val remote = vm.remoteCounts[h.thread.id]
                val total = io.github.contentsview08.obb.data.unreadTotalOf(h, vm.remoteCounts)
                val unread = maxOf(0, total - h.readNo)
                // 読んだスレのスレタイを薄くするのは閲覧履歴だけ(お気に入り・未読は、ほとんどが読んだスレなので全部薄くなって読みにくかった)
                val dim = tab == "history"
                val meta = listOfNotNull(
                    boardName(vm, h.thread.boardUrl),
                    if (h.readAt > 0) "${relativeTime(h.readAt)}に見た" else null,
                    if (remote == -1) ARCHIVED_LABEL else null,
                ).joinToString(" ・ ")
                val id = h.thread.id
                fun toggle() { selected = if (id in selected) selected - id else selected + id }
                val fav = tab == "fav" || id in favIds
                if (selecting) PastRow(vm, h.thread, meta, total, unread, archived = remote == -1, checked = id in selected, dimRead = dim, favorite = fav, onLongClick = { toggle() }, onClick = { toggle() })
                // のぞく窓が掲示板で分かったレス数を使えるように(新着を取りに行くかの目安)
                else PastRow(vm, h.thread, meta, total, unread, archived = remote == -1, dimRead = dim, favorite = fav, onLongClick = { from -> Haptics.longPress(hv); menuFor = PeekTarget(h.thread, from, knownCount = total) })
            }
            item { Spacer(Modifier.navigationBarsPadding()) }
        }}
    }
    SwipeLabel(swipe)
    }
}

/** 履歴の「書き込み」のタブ(新しい順)。行の形はほかのタブと同じで、書いた本文を足す。押すとスレを開いてそのレスへ、長押しでメニュー */
@Composable
fun PostHistoryScreen(vm: AppViewModel, panel: Boolean = false) {
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()
    val swipe = rememberSwipeState()
    val context = androidx.compose.ui.platform.LocalContext.current
    val hv = androidx.compose.ui.platform.LocalView.current
    var menuFor by remember { mutableStateOf<io.github.contentsview08.obb.data.PostHistoryEntry?>(null) }
    menuFor?.let { e ->
        MenuSheet(
            listOf(
                listOf(
                    MenuItem("スレを開いて、このレスへ", Icons.AutoMirrored.Filled.OpenInNew) { vm.openThread(e.thread, e.no) },
                    MenuItem("本文をコピー", Icons.Filled.ContentCopy) { copyText(context, e.body); vm.toast = "コピーしました" },
                ),
                listOf(MenuItem("履歴から消す(掲示板の書き込みは消えません)", Icons.Filled.Delete, danger = true) { vm.deletePostHistory(e) }),
            ),
            MenuAt.Center,
        ) { menuFor = null }
    }
    // 書いた本文・スレタイで探す
    var searching by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    val shownPosts = remember(vm.postHistory, searching, query) {
        val terms = io.github.contentsview08.obb.data.searchTerms(query)
        if (!searching || terms.isEmpty()) vm.postHistory else vm.postHistory.filter { io.github.contentsview08.obb.data.matchesTerms("${it.thread.title} ${it.body}", terms) }
    }
    androidx.activity.compose.BackHandler(enabled = searching) { searching = false; query = "" }
    Box(Modifier.fillMaxSize().then(pastGestures(vm, listState, null, swipe))) {
    PastFrame(
        vm, "posts", null,
        panel = panel,
        actions = { BarIcon(Icons.Filled.Search, "書き込みを探す") { searching = true } },
        belowHeader = { if (searching) SearchBar(query, { query = it }, "書き込みを探す(本文・スレタイ)") { searching = false; query = "" } },
    ) {
        if (vm.postHistory.isEmpty()) Hint("まだ書き込んでいません")
        else if (shownPosts.isEmpty()) Hint("見つかりませんでした")
        else LazyColumn(Modifier.fillMaxSize(), state = listState) {
            items(shownPosts) { e ->
                PastRow(
                    vm, e.thread, "${boardName(vm, e.thread.boardUrl)} ・ ${relativeTime(e.postedAt)}に書いた", null, 0,
                    own = postedHeadLine(e.body) ?: e.body.trim(), ownNo = e.no,
                    onLongClick = { Haptics.longPress(hv); menuFor = e },
                    onClick = { vm.openThread(e.thread, e.no) },
                )
            }
            item { Spacer(Modifier.navigationBarsPadding()) }
        }
    }
    SwipeLabel(swipe)
    }
}

/** 履歴の「画像」のタブ: 上げた画像を 3 列で(新しい順)。押すと見る、長押しで URL のコピー・貼ったレスへ・置き場の削除ページ(imgbb)・履歴から消す */
@Composable
fun UploadsScreen(vm: AppViewModel, panel: Boolean = false) {
    val gridState = androidx.compose.foundation.lazy.grid.rememberLazyGridState()
    val swipe = rememberSwipeState()
    val context = androidx.compose.ui.platform.LocalContext.current
    val hv = androidx.compose.ui.platform.LocalView.current
    val ups = vm.uploads
    // セルごとに書き込み履歴をなめないよう、先にまとめて引いておく
    val postedOf = remember(ups, vm.postHistory) { ups.associate { it.url to vm.postedIn(it.url) } }
    var viewerUrl by remember { mutableStateOf<String?>(null) }
    var menuFor by remember { mutableStateOf<String?>(null) }
    var confirmDelete by remember { mutableStateOf<String?>(null) }
    confirmDelete?.let { u -> DeleteUploadDialog(u) { confirmDelete = null } }
    viewerUrl?.let { u -> ImageViewer(ups.map { it.url }, u, onClose = { viewerUrl = null }) }
    menuFor?.let { url ->
        val posted = vm.postedIn(url)
        MenuSheet(
            listOf(
                listOfNotNull(
                    MenuItem("見る", Icons.AutoMirrored.Filled.OpenInNew) { viewerUrl = url },
                    MenuItem("URL をコピー", Icons.Filled.ContentCopy) { copyText(context, url); vm.toast = "URL をコピーしました" },
                    posted?.let { e -> MenuItem("貼ったレスへ(${e.thread.title.ifEmpty { "スレタイ不明" }}${e.no?.let { " >>$it" } ?: ""})", Icons.Filled.Reply) { vm.openThread(e.thread, e.no) } },
                    // 置き場から消す手立て(Uploader.deletionOf): Pixhost・imgur は API で消す、imgbb・ただのうｐろだ は削除ページを開く(削除パスはコピーして渡す)
                    when (val d = vm.uploadDeletionOf(url)) {
                        is io.github.contentsview08.obb.data.Uploader.Deletion.Api -> MenuItem("${d.host} から消す", Icons.Filled.Delete, danger = true) { confirmDelete = url }
                        is io.github.contentsview08.obb.data.Uploader.Deletion.Page -> MenuItem("置き場の削除ページを開く(${d.host})", Icons.AutoMirrored.Filled.OpenInNew) { ImageActions.openDeletePage(d) }
                        null -> null
                    },
                ),
                listOf(MenuItem("履歴から消す(置き場のファイルは消えません)", Icons.Filled.Delete, danger = true) { vm.forgetUpload(url) }),
            ),
            MenuAt.Center,
        ) { menuFor = null }
    }
    val toBottom: suspend () -> Unit = { gridState.scrollToItem(maxOf(0, gridState.layoutInfo.totalItemsCount - 1)) }
    Box(Modifier.fillMaxSize().then(pastGestures(vm, toBottom, { gridState.scrollToItem(0) }, null, swipe))) {
    PastFrame(vm, "uploads", null, panel = panel) {
        if (ups.isEmpty()) Hint("まだありません(書き込み欄の ＋ の「画像」から上げた画像が並びます)")
        else {
            androidx.compose.foundation.lazy.grid.LazyVerticalGrid(
                androidx.compose.foundation.lazy.grid.GridCells.Fixed(3), Modifier.fillMaxSize(), state = gridState,
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 6.dp),
            ) {
                items(ups.size) { i ->
                    val url = ups[i].url
                    val posted = postedOf[url]
                    Column(Modifier.padding(3.dp)) {
                        @OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
                        StoredImage(
                            url,
                            Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(8.dp)).background(Palette.surface2)
                                .combinedClickable(onLongClick = { Haptics.longPress(hv); menuFor = url }) { viewerUrl = url },
                        )
                        // 貼ったレスがあれば、その印(押すとそのレスへ)
                        Text(
                            if (posted != null) "→ ${posted.thread.title.ifEmpty { "スレ" }}" else relativeTime(ups[i].uploadedAt),
                            Modifier.fillMaxWidth().padding(top = 2.dp).then(if (posted != null) Modifier.clickable { vm.openThread(posted.thread, posted.no) } else Modifier),
                            color = if (posted != null) Palette.accent else Palette.textMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(3) }) { Spacer(Modifier.navigationBarsPadding()) }
            }
        }
    }
    SwipeLabel(swipe)
    }
}

/** 過去のスレの一覧でも、スレ一覧と同じなぞる操作(一番上へ・一番下へ・更新・メニューなど)を使う */
@Composable
private fun pastGestures(vm: AppViewModel, listState: androidx.compose.foundation.lazy.LazyListState, refresh: (() -> Unit)?, swipe: SwipeState): Modifier =
    pastGestures(vm, { listState.scrollToItem(maxOf(0, listState.layoutInfo.totalItemsCount - 1)) }, { listState.scrollToItem(0) }, refresh, swipe)

@Composable
private fun pastGestures(vm: AppViewModel, toBottom: suspend () -> Unit, toTop: suspend () -> Unit, refresh: (() -> Unit)?, swipe: SwipeState): Modifier {
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val prefs = vm.prefs
    val g = if (!prefs.gesturesEnabled) emptyMap() else buildGestures(
        prefs.gestures("list"), "list",
        buildMap {
            put("drawer") { vm.drawerOpen = true }
            put("forward") { vm.forward() }
            put("bottom") { scope.launch { toBottom() }; Unit }
            put("top") { scope.launch { toTop() }; Unit }
            if (refresh != null) put("refresh", refresh)
            put("quick") { vm.openQuick() }
            putAll(navGestureActions(vm))
        },
    )
    return Modifier.swipeGestures(swipe, g, sensitivity = prefs.gestureSensitivity)
}


/**
 * 未読(履歴)のパネル: 設定と同じく今の画面の上に重ねる(閉じると見ていたスレ・板がそのまま出てくる)。
 * 下のタブで未読・閲覧・お気に入り・書き込み・画像を切り替える(中身は履歴の画面と同じ)
 */
@Composable
fun UnreadPanel(vm: AppViewModel) {
    OverlayPanel(visible = vm.unreadOpen, onClose = { vm.closeUnread() }) {
        androidx.compose.runtime.CompositionLocalProvider(LocalNavLong provides null) {
            when (vm.panelTab) {
                "history" -> ThreadEntryList(vm, "history", vm.history, "閲覧履歴はありません", panel = true)
                "fav" -> ThreadEntryList(vm, "fav", vm.favThreads, "お気に入りのスレはありません(スレの ︙ から足せます)", panel = true)
                "posts" -> PostHistoryScreen(vm, panel = true)
                "uploads" -> UploadsScreen(vm, panel = true)
                else -> ThreadEntryList(vm, "unread", vm.allUnread, "新着のある読んだスレはありません(更新で確かめます)", onRefresh = { vm.loadAllUnread(force = true) }, panel = true)
            }
        }
    }
}
