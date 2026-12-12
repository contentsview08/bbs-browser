package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material.icons.filled.FilterAltOff
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.filled.Forum
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.CheckBoxOutlineBlank
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.ManageSearch
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SearchOff
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.Page
import io.github.contentsview08.obb.data.ThreadSearch

/**
 * スレ検索(左のメニューの項目。PC 版の ThreadSearchDialog と同じ考え方)。範囲(お気に入り板・5ch 全板…)は検索欄の横から選ぶ。
 * 結果は検索先ごとに分けず 1 本の一覧にし、同じスレは 1 つにまとめる。行にはスレタイと「サイト・板・レス数・立った時期」。押すとそのスレを開く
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
    val sources = ThreadSearch.sourcesOf(vm.prefs.threadSearchSources)
    val sourceNames = ThreadSearch.SOURCES.filter { it.id in sources }.joinToString("・") { it.name }
    var scopeOpen by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().background(Palette.base)) {
        HeaderBar("スレ検索", onNav = { vm.drawerOpen = true })
        // 検索欄(丸い枠)と範囲のボタン
        Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                Modifier.weight(1f).height(46.dp).clip(RoundedCornerShape(23.dp)).background(Palette.surface2).padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Filled.Search, null, tint = Palette.textMuted, modifier = Modifier.size(20.dp))
                Box(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                    if (page.query.isEmpty()) Text("スレタイで探す", color = Palette.textMuted, fontSize = 15.sp)
                    BasicTextField(
                        page.query, { page.query = it }, Modifier.fillMaxWidth().focusRequester(focus), singleLine = true,
                        textStyle = TextStyle(color = Palette.textStrong, fontSize = 15.sp), cursorBrush = SolidColor(Palette.accent),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { vm.searchFavorites(page) }),
                    )
                }
                if (page.query.isNotEmpty()) Icon(Icons.Filled.Close, "消す", tint = Palette.textMuted, modifier = Modifier.size(20.dp).clickable { page.query = "" })
            }
            Box {
                Row(
                    Modifier.height(46.dp).clip(RoundedCornerShape(23.dp)).border(1.dp, if (scopeOpen) Palette.accent else Palette.border, RoundedCornerShape(23.dp))
                        .clickable { scopeOpen = true }.padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Filled.Tune, "検索範囲", tint = if (scopeOpen) Palette.accent else Palette.textBody, modifier = Modifier.size(20.dp))
                    Icon(Icons.Filled.ExpandMore, null, tint = Palette.textMuted, modifier = Modifier.size(18.dp))
                }
                DropdownMenu(scopeOpen, { scopeOpen = false }, Modifier.background(Palette.surface)) {
                    Text("検索範囲", Modifier.padding(horizontal = 16.dp, vertical = 6.dp), color = Palette.textMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    for (s in ThreadSearch.SOURCES) {
                        val on = s.id in sources
                        Row(
                            Modifier.width(300.dp).clickable {
                                val next = if (on) sources - s.id else sources + s.id
                                // 1 つも選んでいない形にはしない
                                if (next.isNotEmpty()) vm.prefs.threadSearchSources = next.joinToString(",")
                            }.padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Icon(if (on) Icons.Filled.CheckBox else Icons.Filled.CheckBoxOutlineBlank, null, tint = if (on) Palette.accent else Palette.textMuted, modifier = Modifier.size(22.dp))
                            Column(Modifier.padding(start = 12.dp)) {
                                Text(s.name, color = Palette.textStrong, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                                Text(s.note, color = Palette.textMuted, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
        Text("範囲: $sourceNames", Modifier.padding(start = 26.dp, top = 6.dp), color = Palette.textMuted, fontSize = 12.sp)
        // 進み具合(細い帯)と、件数・並び
        Box(Modifier.fillMaxWidth().padding(top = 8.dp).height(2.dp)) {
            if (page.loading) LinearProgressIndicator(progress = { if (page.total == 0) 0f else page.done.toFloat() / page.total }, Modifier.fillMaxWidth(), color = Palette.accent, trackColor = Palette.surface2)
        }
        // 絞り込みの板の選び先は、絞る前の結果から作る(選んでいる板が結果から消えたら、すべてに戻す)
        val boards = ThreadSearch.boardsOf(page.hits)
        val board = page.boardFilter.takeIf { b -> b.isNotEmpty() && boards.any { it.key == b } } ?: ""
        val filtered = board.isNotEmpty() || page.minPosts > 0
        val shown = ThreadSearch.sort(ThreadSearch.filter(page.hits, board, page.minPosts), page.sort)
        // 絞り込みの帯(検索欄と一覧の間): 板・レス数の下限。横にはみ出したらなぞって動かす
        if (page.searched) Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically,
        ) {
            FilterChip(
                Icons.Filled.Forum, board.isNotEmpty(),
                boards.firstOrNull { it.key == board }?.let { "${it.name}・${it.site}" } ?: "すべての板",
                listOf("" to "すべての板(${page.hits.size})") + boards.map { it.key to "${it.name}・${it.site}(${it.count})" },
            ) { page.boardFilter = it }
            FilterChip(
                Icons.Outlined.ChatBubbleOutline, page.minPosts > 0,
                if (page.minPosts > 0) "${page.minPosts} レス以上" else "レス数: 下限なし",
                ThreadSearch.MIN_POSTS_CHOICES.map { it.toString() to (if (it == 0) "下限なし" else "$it レス以上") },
            ) { page.minPosts = it.toInt() }
            if (filtered) Text("外す", Modifier.clip(RoundedCornerShape(50)).clickable { page.boardFilter = ""; page.minPosts = 0 }.padding(horizontal = 8.dp, vertical = 6.dp), color = Palette.accent, fontSize = 13.sp)
        }
        // 件数と並べ方
        if (page.searched) Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                (if (page.loading) "探しています… " else "") + (if (filtered) "${shown.size} / ${page.hits.size} 件" else "${shown.size} 件"),
                Modifier.weight(1f), color = Palette.textMuted, fontSize = 12.sp,
            )
            Row(Modifier.clip(RoundedCornerShape(50)).background(Palette.surface2).padding(2.dp)) {
                for ((k, label) in listOf("new" to "新しい順", "old" to "古い順", "posts" to "レス数順")) {
                    val on = page.sort == k
                    Text(
                        label,
                        Modifier.clip(RoundedCornerShape(50)).background(if (on) Palette.surface else androidx.compose.ui.graphics.Color.Transparent)
                            .clickable { page.sort = k }.padding(horizontal = 10.dp, vertical = 5.dp),
                        color = if (on) Palette.textStrong else Palette.textMuted, fontSize = 12.sp, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal,
                    )
                }
            }
        }
        when {
            !page.searched -> Empty(Icons.Filled.ManageSearch, "${sourceNames}から、スレタイで探します")
            !page.loading && shown.isEmpty() && filtered -> Empty(Icons.Filled.FilterAltOff, "絞り込みに合うものがありません(全部で ${page.hits.size} 件)")
            !page.loading && shown.isEmpty() -> Empty(Icons.Filled.SearchOff, if (page.failed.isEmpty()) "見つかりませんでした" else "見つかりませんでした(取れなかったもの: ${page.failed.joinToString("・")})")
            else -> LazyColumn(Modifier.fillMaxSize()) {
                items(shown, key = { it.key }) { h ->
                    Column(
                        Modifier.fillMaxWidth().clickable { val t = h.thread; if (t != null) vm.openThread(t) else h.url?.let { vm.openUrl(it) } }
                            .padding(horizontal = 16.dp, vertical = 11.dp),
                    ) {
                        Text(highlight(h.title, page.terms), color = Palette.textStrong, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(h.site, Modifier.clip(RoundedCornerShape(5.dp)).background(Palette.surface2).padding(horizontal = 6.dp, vertical = 1.dp), color = Palette.textBody, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                            Text(
                                listOfNotNull(h.boardName, h.postCount?.let { "$it レス" }, h.createdAt?.let { relativeTime(it) }).joinToString("・"),
                                Modifier.padding(start = 8.dp), color = Palette.textMuted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    HorizontalDivider(color = Palette.border.copy(alpha = 0.6f), modifier = Modifier.padding(horizontal = 16.dp))
                }
                if (page.failed.isNotEmpty() && !page.loading) item { Text("取れなかったもの: ${page.failed.joinToString("・")}", Modifier.padding(16.dp), color = Palette.textMuted, fontSize = 12.sp) }
                item { Spacer(Modifier.navigationBarsPadding()) }
            }
        }
    }
}

/** 絞り込みの丸いボタン。押すと選び先の一覧が出る。絞っているときは差し色の枠 */
@Composable
private fun FilterChip(icon: androidx.compose.ui.graphics.vector.ImageVector, active: Boolean, label: String, options: List<Pair<String, String>>, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier.height(34.dp).clip(RoundedCornerShape(17.dp))
                .border(1.dp, if (active) Palette.accent else Palette.border, RoundedCornerShape(17.dp))
                .background(if (active) Palette.surface2 else androidx.compose.ui.graphics.Color.Transparent)
                .clickable { open = true }.padding(start = 10.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, null, tint = if (active) Palette.accent else Palette.textMuted, modifier = Modifier.size(16.dp))
            Text(label, Modifier.padding(start = 6.dp).widthIn(max = 200.dp), color = if (active) Palette.accent else Palette.textBody, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Icon(Icons.Filled.ExpandMore, null, tint = Palette.textMuted, modifier = Modifier.size(18.dp))
        }
        DropdownMenu(open, { open = false }, Modifier.background(Palette.surface).heightIn(max = 420.dp)) {
            for ((value, text) in options) {
                DropdownMenuItem(text = { Text(text, color = Palette.textStrong, fontSize = 14.sp) }, onClick = { onPick(value); open = false })
            }
        }
    }
}

/** 何もないときの真ん中の絵と文 */
@Composable
private fun Empty(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String) {
    Column(Modifier.fillMaxWidth().padding(top = 64.dp, start = 32.dp, end = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, null, tint = Palette.textMuted.copy(alpha = 0.5f), modifier = Modifier.size(56.dp))
        Text(text, Modifier.padding(top = 10.dp), color = Palette.textMuted, fontSize = 14.sp)
    }
}

/** スレタイの中の、探した言葉を差し色に(全角・半角などの違いはならして当てる。ならすと長さが変わるときは色を付けない) */
private fun highlight(title: String, terms: List<String>): AnnotatedString {
    if (terms.isEmpty()) return AnnotatedString(title)
    val norm = io.github.contentsview08.obb.data.normalizeForSearch(title)
    if (norm.length != title.length) return AnnotatedString(title)
    val marks = BooleanArray(title.length)
    for (t in terms) {
        if (t.isEmpty()) continue
        var i = norm.indexOf(t)
        while (i >= 0) { for (k in i until i + t.length) marks[k] = true; i = norm.indexOf(t, i + t.length) }
    }
    return buildAnnotatedString {
        var i = 0
        while (i < title.length) {
            var j = i
            while (j < title.length && marks[j] == marks[i]) j++
            if (marks[i]) withStyle(SpanStyle(color = Palette.accent)) { append(title.substring(i, j)) } else append(title.substring(i, j))
            i = j
        }
    }
}
