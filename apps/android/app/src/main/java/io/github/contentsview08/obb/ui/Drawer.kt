package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CreateNewFolder
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.MarkEmailUnread
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.ManageSearch
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.Page
import androidx.compose.foundation.lazy.itemsIndexed

private const val BAD_URL_NOTICE = "開けない URL です(2ch 互換・したらば・まちBBS・hono-bbs のスレ・板の URL を入れてください)"

/**
 * 左から出るメニュー。履歴の仲間(未読・閲覧履歴・お気に入りのスレ・書き込み履歴・上げた画像)は、小項目を広げずに 1 行ずつすぐ押せるように並べる
 * (前は「履歴」の下に最近見たスレを広げていたが、閲覧履歴やお気に入りのスレにすぐ行けない方が困る、という声があった)。
 * 顔ぶれと並びは、設定「履歴のタブ」で出しているものと同じ
 */
@Composable
fun DrawerContent(vm: AppViewModel) {
    var favOpen by rememberSaveable { mutableStateOf(true) }
    var urlDialog by rememberSaveable { mutableStateOf(false) }
    // 長押しのメニューを出しているフォルダ・名前の窓(元の名前と、変えるフォルダの id。作るときは null)・消す確かめのフォルダ
    var folderMenu by rememberSaveable { mutableStateOf<String?>(null) }
    var folderName by androidx.compose.runtime.remember { mutableStateOf<Pair<String, String?>?>(null) }
    var folderDelete by rememberSaveable { mutableStateOf<String?>(null) }
    // 設定を重ねている間は、下の画面の行を「今いる所」にしない
    val current = if (vm.settingsOpen) null else vm.stack.lastOrNull()
    val p = vm.prefs
    // 項目の並びと、隠すもの・下に固定するもの(設定 → ボタンの配置 → 左のメニュー)
    val hidden = p.drawerHidden.split(',').toSet()
    val pinned = p.drawerPinned.split(',').toSet()
    val keys = io.github.contentsview08.obb.data.drawerKeys(p.drawerOrder, vm.folders.map { it.id }).filter { it !in hidden }
    val scrolled = keys.filter { it !in pinned }
    val fixed = keys.filter { it in pinned }

    /** 1 つの項目。お気に入り板だけは開閉する段 */
    @Composable
    fun item(k: String) {
        // 自分で作ったフォルダ(項目の 1 つ。並び・固定・隠すは設定 → ボタンの配置 → 左のメニュー)。押すと開け閉め、長押しで名前を変える・消す
        if (k.startsWith(io.github.contentsview08.obb.data.FOLDER_KEY_PREFIX)) {
            val f = vm.folders.firstOrNull { it.id == k.removePrefix(io.github.contentsview08.obb.data.FOLDER_KEY_PREFIX) } ?: return
            val closed = p.closedFolders.split(',').toSet()
            val open = f.id !in closed
            DrawerRow(
                Icons.Filled.Folder, f.name, Palette.textMuted, trailing = if (open) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                onLongClick = { folderMenu = f.id },
            ) { p.closedFolders = (if (open) closed + f.id else closed - f.id).filter { it.isNotEmpty() }.joinToString(",") }
            if (open) {
                ReorderableColumn(f.boards, { it.url }, { from, to -> vm.moveInFolder(f.id, from, to) }, longPress = true) { b, handle, _ ->
                    val active = current is Page.Threads && current.board.url == b.url
                    Box(handle) { DrawerRow(Icons.Filled.Forum, boardUrl = b.url, label = vm.prefs.boardMeta[b.url]?.alias ?: b.name, tint = Palette.textMuted, sub = true, active = active) { vm.openBoard(b) } }
                }
                if (f.boards.isEmpty()) Text("板のメニューの「フォルダに入れる」から足せます", Modifier.padding(start = 28.dp, top = 2.dp, bottom = 6.dp), color = Palette.textMuted, fontSize = 12.sp)
            }
            return
        }
        when (k) {
            "favboards" -> {
                // 長押しで「フォルダを作る」
                DrawerRow(Icons.Filled.Star, "お気に入り板", Palette.markFav, trailing = if (favOpen) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore, onLongClick = { folderName = "" to null }) { favOpen = !favOpen }
                if (favOpen) {
                    // 長押しして掴むと、上下に動かして並べ替えられる
                    ReorderableColumn(vm.favorites, { it.url }, { from, to -> vm.moveFavorite(from, to) }, longPress = true) { b, handle, _ ->
                        val active = current is Page.Threads && current.board.url == b.url
                        Box(handle) { DrawerRow(Icons.Filled.Forum, boardUrl = b.url, label = vm.prefs.boardMeta[b.url]?.alias ?: b.name, tint = Palette.textMuted, sub = true, active = active) { vm.openBoard(b) } }
                    }
                    DrawerRow(Icons.Filled.Add, "板を追加", Palette.textMuted, sub = true, muted = true) { vm.openRoot(Page.Boards()) }
                }
            }
            "fav", "history", "posts", "unread", "uploads" -> {
                val (icon, label) = when (k) {
                    "unread" -> Icons.Filled.MarkEmailUnread to "未読"
                    "history" -> Icons.Filled.History to "閲覧履歴"
                    "fav" -> Icons.Filled.Star to "お気に入りのスレ"
                    "posts" -> Icons.Filled.EditNote to "書き込み履歴"
                    else -> Icons.Filled.PhotoLibrary to "上げた画像"
                }
                // パネルで出しているタブなら「今いる所」
                val active = vm.unreadOpen && vm.panelTab == k
                // 未読は未読のレスの数の合計を未読の札で、お気に入りのスレはスレの数(履歴のタブと同じ)
                val badge = when (k) { "unread" -> vm.unreadTotal.takeIf { it > 0 }; "fav" -> vm.favThreads.size.takeIf { it > 0 }; else -> null }
                DrawerRow(icon, label, if (k == "fav") Palette.markFav else Palette.textMuted, active = active, badge = badge, badgeUnread = k == "unread") { vm.openPast(k) }
            }
            "search" -> DrawerRow(Icons.Filled.ManageSearch, "スレ検索", Palette.textMuted, active = current is Page.FavSearch) { vm.openRoot(vm.threadSearchPage(root = true)) }
            "url" -> DrawerRow(Icons.Filled.Link, "URL を開く", Palette.textMuted) { urlDialog = true }
        }
    }

    Column(Modifier.fillMaxHeight().width(300.dp).background(Palette.surface).safeDrawingPadding()) {
        Text("OBB", Modifier.padding(start = 24.dp, top = 20.dp, bottom = 12.dp), color = Palette.textStrong, fontSize = 18.sp, fontWeight = FontWeight.Bold)
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            for ((i, k) in scrolled.withIndex()) {
                // お気に入り板の段の前後に線(段の区切り)
                if (i > 0 && (k == "favboards" || scrolled[i - 1] == "favboards")) HorizontalDivider(color = Palette.border, modifier = Modifier.padding(vertical = 6.dp))
                item(k)
            }
        }
        // 下に固定した項目(お気に入り板が増えても隠れない)と、設定(いつもここ)
        HorizontalDivider(color = Palette.border)
        for (k in fixed) item(k)
        DrawerRow(Icons.Filled.Settings, "設定", Palette.textMuted, active = vm.settingsOpen) { vm.openSettings() }
    }

    if (urlDialog) OpenUrlDialog(vm) { urlDialog = false }
    // フォルダの長押しのメニュー・名前の窓・消す確かめ
    vm.folders.firstOrNull { it.id == folderMenu }?.let { f ->
        MenuSheet(
            listOf(listOf(
                MenuItem("名前を変える", Icons.Filled.Edit) { folderName = f.name to f.id },
                MenuItem("フォルダを作る", Icons.Filled.CreateNewFolder) { folderName = "" to null },
                MenuItem("フォルダを消す", Icons.Filled.Delete, danger = true) { folderDelete = f.id },
            )),
            at = MenuAt.Center, header = { Text(f.name, Modifier.padding(16.dp), color = Palette.textStrong, fontWeight = FontWeight.Bold) },
        ) { folderMenu = null }
    }
    folderName?.let { (initial, id) ->
        FolderNameDialog(if (id == null) "フォルダを作る" else "フォルダの名前を変える", initial, if (id == null) "作る" else "変える", { name ->
            if (id == null) vm.createFolder(name) else vm.renameFolder(id, name)
        }) { folderName = null }
    }
    vm.folders.firstOrNull { it.id == folderDelete }?.let { f -> FolderDeleteDialog(f.name, { vm.deleteFolder(f.id) }) { folderDelete = null } }
}

/** URL を開く(左のメニュー・板を探す)。クリップボードは、開いただけでは読まず、貼り付けのボタンを押したときだけ読む(SyncPage の「コードを貼る」と同じ) */
@Composable
fun OpenUrlDialog(vm: AppViewModel, onDismiss: () -> Unit) {
        val context = androidx.compose.ui.platform.LocalContext.current
        var url by rememberSaveable { mutableStateOf("") }
        fun paste() {
            val clip = context.getSystemService(android.content.ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()?.trim()
            if (clip != null && Regex("^(h?ttps?://|//)?[A-Za-z0-9.-]+\\.[A-Za-z]{2,}/\\S*$").matches(clip)) url = clip else vm.toast = "クリップボードに URL がありません"
        }
        AlertDialog(
            onDismissRequest = onDismiss,
            title = { Text("URL を開く") },
            text = {
                OutlinedTextField(
                    url, { url = it }, singleLine = true, placeholder = { Text("https://…/test/read.cgi/板/番号/") },
                    trailingIcon = { IconButton(onClick = { paste() }) { Icon(Icons.Filled.ContentPaste, "貼り付け", tint = Palette.textMuted) } },
                    keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Uri, imeAction = androidx.compose.ui.text.input.ImeAction.Go),
                    keyboardActions = androidx.compose.foundation.text.KeyboardActions(onGo = { if (vm.openUrl(url)) onDismiss() else vm.toast = BAD_URL_NOTICE }),
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    if (vm.openUrl(url)) onDismiss() else vm.toast = BAD_URL_NOTICE
                }) { Text("開く") }
            },
            dismissButton = { TextButton(onClick = onDismiss) { Text("やめる") } },
        )
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun DrawerRow(
    icon: ImageVector,
    label: String,
    tint: Color,
    sub: Boolean = false,
    active: Boolean = false,
    muted: Boolean = false,
    trailing: ImageVector? = null,
    onTrailing: (() -> Unit)? = null,
    /** 板のファビコンを出すとき、その板の URL */
    boardUrl: String? = null,
    /** 右に出す数(未読の数・お気に入りのスレの数)。badgeUnread なら未読の色の札、そうでなければ薄い数 */
    badge: Int? = null,
    badgeUnread: Boolean = false,
    /** 長押し(フォルダの名前を変える・消す など)。なければ長押しは押したのと同じ */
    onLongClick: (() -> Unit)? = null,
    onClick: () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 1.dp)
            .background(if (active) Palette.accentWash else Color.Transparent, RoundedCornerShape(6.dp))
            .then(if (onLongClick != null) Modifier.combinedClickable(onLongClick = onLongClick, onClick = onClick) else Modifier.clickable(onClick = onClick))
            .heightIn(min = if (sub) 44.dp else 54.dp)
            .padding(start = if (sub) 20.dp else 16.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        if (boardUrl != null) Box(Modifier.size(20.dp), contentAlignment = Alignment.Center) {
            BoardIcon(boardUrl, 18.dp) { Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp)) }
        } else Icon(icon, null, tint = tint, modifier = Modifier.size(if (sub) 20.dp else 26.dp))
        Text(
            label, Modifier.weight(1f), color = if (muted) Palette.textMuted else if (active) Palette.accent else Palette.textStrong,
            fontSize = if (sub) 15.sp else 17.sp, fontWeight = if (sub) FontWeight.Normal else FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
        if (badge != null) {
            if (badgeUnread) UnreadBadge(badge) else Text(badgeCount(badge), color = Palette.textMuted, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(8.dp))
        }
        if (trailing != null) {
            Box(Modifier.size(40.dp).clickable(onClick = onTrailing ?: onClick), contentAlignment = Alignment.Center) {
                Icon(trailing, null, tint = Palette.textMuted, modifier = Modifier.size(20.dp))
            }
        } else Spacer(Modifier.width(4.dp))
    }
}
