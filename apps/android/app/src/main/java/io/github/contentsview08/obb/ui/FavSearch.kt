package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.Page
import io.github.contentsview08.obb.bbs.ThreadSummary

/**
 * お気に入り板からスレ検索(左のメニューの項目)。言葉を入れて探すと、お気に入りの板のスレ一覧を全部取って、
 * スレタイに言葉を含むスレを板ごとに並べる。押すとそのスレを開く
 */
@Composable
fun FavSearchScreen(vm: AppViewModel, page: Page.FavSearch) {
    val focus = remember { FocusRequester() }
    // 開いたら入力欄に入る(まだ探していないとき)
    LaunchedEffect(Unit) { if (!page.searched) runCatching { focus.requestFocus() } }
    // 戻るで閉じたら(積み重ねから外れたら)、走っている取得を止める。スレを開いて上に重ねただけなら続ける
    androidx.compose.runtime.DisposableEffect(page) {
        onDispose { if (vm.stack.none { it === page }) { page.job?.cancel(); page.loading = false } }
    }
    Column(Modifier.fillMaxSize().background(Palette.base)) {
        HeaderBar("お気に入り板からスレ検索", onNav = { vm.drawerOpen = true })
        HorizontalDivider(color = Palette.border)
        OutlinedTextField(
            page.query, { page.query = it },
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp).focusRequester(focus),
            placeholder = { Text("スレタイの言葉(空白で区切ると全部を含む)", color = Palette.textMuted) },
            leadingIcon = { Icon(Icons.Filled.Search, null, tint = Palette.textMuted) },
            trailingIcon = { if (page.query.isNotEmpty()) IconButton({ page.query = "" }) { Icon(Icons.Filled.Close, "消す", tint = Palette.textMuted) } },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { vm.searchFavorites(page) }),
        )
        if (page.loading) {
            LinearProgressIndicator(progress = { if (page.total == 0) 0f else page.done.toFloat() / page.total }, Modifier.fillMaxWidth())
            Text("${page.done} / ${page.total} 板", Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Palette.textMuted, fontSize = 12.sp)
        }
        val hits = page.results.sumOf { it.second.size }
        when {
            vm.favorites.isEmpty() -> Hint("お気に入り板がありません。先に板をお気に入りに入れてください")
            !page.searched -> Hint("お気に入りの板(${vm.favorites.size} 板)のスレ一覧を取って、スレタイで探します")
            !page.loading && hits == 0 -> Hint(if (page.failed.isEmpty()) "見つかりませんでした" else "見つかりませんでした(取れなかった板: ${page.failed.joinToString("・")})")
            else -> LazyColumn(Modifier.fillMaxSize()) {
                for ((board, threads) in page.results) {
                    item(key = "b:" + board.url) {
                        Text(
                            "${vm.prefs.boardMeta[board.url]?.alias ?: board.name}(${threads.size})",
                            Modifier.fillMaxWidth().background(Palette.surface).padding(horizontal = 16.dp, vertical = 6.dp),
                            color = Palette.textMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold,
                        )
                    }
                    items(threads.size, key = { i -> board.url + threads[i].key }) { i -> FoundRow(threads[i]) { vm.openThread(threads[i]) } }
                }
                if (page.failed.isNotEmpty()) item { Text("取れなかった板: ${page.failed.joinToString("・")}", Modifier.padding(16.dp), color = Palette.textMuted, fontSize = 12.sp) }
                item { Spacer(Modifier.navigationBarsPadding()) }
            }
        }
    }
}

@Composable
private fun FoundRow(t: ThreadSummary, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp)) {
        Text(t.title, color = Palette.textStrong, fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("${t.postCount}レス", color = Palette.textMuted, fontSize = 12.sp)
            Spacer(Modifier.width(10.dp))
            if (t.createdAt != null) Text(relativeTime(t.createdAt), color = Palette.textMuted, fontSize = 12.sp)
        }
    }
    HorizontalDivider(color = Palette.border)
}
