package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.foundation.shape.CircleShape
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
 * 結果は検索先ごとに分けず 1 本の一覧にし、同じスレは 1 つにまとめる。行にはスレタイと「サイト・板・レス数・立った時期」。押すとそのスレを開く。
 * 左のメニューから開き直したら、前の結果・位置の続きから(AppViewModel.threadSearchPage)
 */
@Composable
fun FavSearchScreen(vm: AppViewModel, page: Page.FavSearch) {
    val focus = remember { FocusRequester() }
    // 開いたら入力欄に入る(まだ探していないとき。続きから開いたときは一覧を見せる)
    LaunchedEffect(Unit) {
        if (!page.searched) runCatching { focus.requestFocus() }
        // 探している途中で閉じた検索を続きから開いたら、探し直す(足りない結果を全部のように見せない)
        else if (page.interrupted) { page.interrupted = false; vm.searchFavorites(page) }
    }
    // 戻るで閉じたら(積み重ねから外れたら)、走っている取得を止める。スレを開いて上に重ねただけなら続ける
    androidx.compose.runtime.DisposableEffect(page) {
        onDispose { if (vm.stack.none { it === page }) { if (page.loading) page.interrupted = true; page.job?.cancel(); page.loading = false } }
    }
    val sources = ThreadSearch.sourcesOf(vm.prefs.threadSearchSources)
    val sourceNames = ThreadSearch.SOURCES.filter { it.id in sources }.joinToString("・") { it.name }
    // 絞り込みの板の選び先は、絞る前の結果から作る(選んでいる板が結果から消えたら、すべてに戻す)
    val boards = ThreadSearch.boardsOf(page.hits)
    val board = page.boardFilter.takeIf { b -> b.isNotEmpty() && boards.any { it.key == b } } ?: ""
    val filtered = board.isNotEmpty() || page.minPosts > 0
    val shown = ThreadSearch.sort(ThreadSearch.filter(page.hits, board, page.minPosts), page.sort)
    Column(Modifier.fillMaxSize().background(Palette.base)) {
        HeaderBar("スレ検索", onNav = { vm.drawerOpen = true })
        // 検索欄(大きな丸い枠。右に範囲)
        Row(
            Modifier.padding(start = 12.dp, end = 12.dp, top = 8.dp).fillMaxWidth().height(52.dp).clip(RoundedCornerShape(26.dp)).background(Palette.surface2).padding(start = 16.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Filled.Search, null, tint = if (page.loading) Palette.accent else Palette.textMuted, modifier = Modifier.size(22.dp))
            Box(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                if (page.query.isEmpty()) Text("スレタイで探す", color = Palette.textMuted, fontSize = 16.sp)
                BasicTextField(
                    page.query, { page.query = it }, Modifier.fillMaxWidth().focusRequester(focus), singleLine = true,
                    textStyle = TextStyle(color = Palette.textStrong, fontSize = 16.sp), cursorBrush = SolidColor(Palette.accent),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { vm.searchFavorites(page) }),
                )
            }
            if (page.query.isNotEmpty()) Box(Modifier.size(36.dp).clip(CircleShape).clickable { page.query = "" }, contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.Close, "消す", tint = Palette.textMuted, modifier = Modifier.size(20.dp))
            }
            ScopeChip(vm, sources)
        }
        // 進み具合(細い線)
        Box(Modifier.fillMaxWidth().padding(horizontal = 28.dp).height(2.dp)) {
            if (page.loading) LinearProgressIndicator(progress = { if (page.total == 0) 0.05f else maxOf(0.05f, page.done.toFloat() / page.total) }, Modifier.fillMaxWidth(), color = Palette.accent, trackColor = androidx.compose.ui.graphics.Color.Transparent)
        }
        // 絞り込みと並べ方の帯(検索欄と一覧の間)。絞り込みは横にはみ出したらなぞって動かす。並べ方は右端に固定
        if (page.searched) Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 4.dp, bottom = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                MenuChip(
                    Icons.Filled.Forum, board.isNotEmpty(), boards.firstOrNull { it.key == board }?.name ?: "板", board,
                    listOf(ChipItem("", "すべての板", hint = page.hits.size.toString())) + boards.map { ChipItem(it.key, it.name, it.site, it.count.toString()) },
                ) { page.boardFilter = it }
                MenuChip(
                    Icons.Outlined.ChatBubbleOutline, page.minPosts > 0, if (page.minPosts > 0) "${page.minPosts} レス以上" else "レス数", page.minPosts.toString(),
                    ThreadSearch.MIN_POSTS_CHOICES.map { ChipItem(it.toString(), if (it == 0) "下限なし" else "$it レス以上") },
                ) { page.minPosts = it.toInt() }
                if (filtered) Box(Modifier.size(34.dp).clip(CircleShape).clickable { page.boardFilter = ""; page.minPosts = 0 }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.FilterAltOff, "絞り込みを外す", tint = Palette.textMuted, modifier = Modifier.size(18.dp))
                }
            }
            MenuChip(Icons.Filled.SwapVert, false, SORTS.firstOrNull { it.first == page.sort }?.second ?: "", page.sort, SORTS.map { ChipItem(it.first, it.second) }, alignEnd = true) { page.sort = it }
        }
        when {
            !page.searched -> Empty(Icons.Filled.ManageSearch, "${sourceNames}から、スレタイで探します", "空白で区切ると、全部を含むものだけ")
            !page.loading && shown.isEmpty() && filtered -> Empty(Icons.Filled.FilterAltOff, "絞り込みに合うものがありません", "全部で ${page.hits.size} 件")
            !page.loading && shown.isEmpty() -> Empty(Icons.Filled.SearchOff, "見つかりませんでした", page.failed.takeIf { it.isNotEmpty() }?.let { "取れなかったもの: ${it.joinToString("・")}" })
            else -> LazyColumn(Modifier.fillMaxSize(), state = page.listState) {
                item {
                    Text(
                        (if (page.loading) "探しています… " else "") + (if (filtered) "${shown.size} / ${page.hits.size} 件" else "${shown.size} 件"),
                        Modifier.padding(horizontal = 18.dp, vertical = 4.dp), color = Palette.textMuted, fontSize = 12.sp,
                    )
                }
                items(shown, key = { it.key }) { h ->
                    Column(
                        Modifier.fillMaxWidth().clickable { val t = h.thread; if (t != null) vm.openThread(t) else h.url?.let { vm.openUrl(it) } }
                            .padding(horizontal = 18.dp, vertical = 12.dp),
                    ) {
                        Text(highlight(h.title, page.terms), color = Palette.textStrong, fontSize = 15.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Row(Modifier.padding(top = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(h.site, Modifier.clip(RoundedCornerShape(4.dp)).background(Palette.surface2).padding(horizontal = 6.dp, vertical = 1.dp), color = Palette.textBody, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                            Text(h.boardName ?: "", Modifier.weight(1f).padding(start = 8.dp), color = Palette.textMuted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            h.postCount?.let {
                                Icon(Icons.Outlined.ChatBubbleOutline, null, tint = Palette.textMuted, modifier = Modifier.padding(start = 8.dp).size(12.dp))
                                Text("$it", Modifier.padding(start = 3.dp), color = Palette.textMuted, fontSize = 12.sp)
                            }
                            h.createdAt?.let { Text(relativeTime(it), Modifier.padding(start = 10.dp), color = Palette.textMuted, fontSize = 12.sp) }
                        }
                    }
                    HorizontalDivider(color = Palette.border.copy(alpha = 0.5f), modifier = Modifier.padding(horizontal = 18.dp))
                }
                if (page.failed.isNotEmpty() && !page.loading) item { Text("取れなかったもの: ${page.failed.joinToString("・")}", Modifier.padding(18.dp), color = Palette.textMuted, fontSize = 12.sp) }
                item { Spacer(Modifier.navigationBarsPadding()) }
            }
        }
    }
}

private val SORTS = listOf("new" to "新しい順", "old" to "古い順", "posts" to "レス数の多い順", "speed" to "勢い順")

/** 範囲のボタン(検索欄の右端)。押すとチェックボックスで検索先を選ぶ(1 つは残す) */
@Composable
private fun ScopeChip(vm: AppViewModel, sources: List<String>) {
    var open by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier.height(38.dp).clip(RoundedCornerShape(19.dp)).background(if (open) Palette.accent.copy(alpha = 0.15f) else Palette.surface).clickable { open = true }.padding(start = 10.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Filled.TravelExplore, "検索範囲", tint = if (open) Palette.accent else Palette.textBody, modifier = Modifier.size(18.dp))
            Text(if (sources.size == 1) ThreadSearch.SOURCES.firstOrNull { it.id == sources[0] }?.name ?: "" else "${sources.size} か所", Modifier.padding(start = 4.dp), color = if (open) Palette.accent else Palette.textBody, fontSize = 12.sp, maxLines = 1)
            Icon(Icons.Filled.ExpandMore, null, tint = Palette.textMuted, modifier = Modifier.size(16.dp))
        }
        DropdownMenu(open, { open = false }, Modifier.background(Palette.surface)) {
            Text("検索範囲(いくつでも)", Modifier.padding(horizontal = 16.dp, vertical = 6.dp), color = Palette.textMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            for (s in ThreadSearch.SOURCES) {
                val on = s.id in sources
                Row(
                    Modifier.width(300.dp).clickable {
                        val next = if (on) sources - s.id else sources + s.id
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

private data class ChipItem(val value: String, val label: String, val sub: String? = null, val hint: String? = null)

/** 1 つ選ぶ丸いボタン(絞り込み・並べ方)。選んでいるものに印。絞っているときは差し色 */
@Composable
private fun MenuChip(icon: androidx.compose.ui.graphics.vector.ImageVector, active: Boolean, label: String, value: String, items: List<ChipItem>, alignEnd: Boolean = false, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        val c = if (active) Palette.accent else Palette.textBody
        Row(
            Modifier.height(34.dp).clip(RoundedCornerShape(17.dp))
                .background(if (active) Palette.accent.copy(alpha = 0.15f) else if (open) Palette.surface2 else androidx.compose.ui.graphics.Color.Transparent)
                .clickable { open = true }.padding(start = 10.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, null, tint = c, modifier = Modifier.size(16.dp))
            Text(label, Modifier.padding(start = 5.dp).widthIn(max = 160.dp), color = c, fontSize = 13.sp, fontWeight = if (active) FontWeight.Medium else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Icon(Icons.Filled.ExpandMore, null, tint = Palette.textMuted, modifier = Modifier.size(16.dp))
        }
        DropdownMenu(open, { open = false }, Modifier.background(Palette.surface).heightIn(max = 420.dp)) {
            for (it in items) {
                val on = it.value == value
                DropdownMenuItem(
                    leadingIcon = { Icon(Icons.Filled.Check, null, tint = if (on) Palette.accent else androidx.compose.ui.graphics.Color.Transparent, modifier = Modifier.size(18.dp)) },
                    text = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(it.label, Modifier.weight(1f, fill = false), color = if (on) Palette.accent else Palette.textStrong, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            it.sub?.let { s -> Text(s, Modifier.padding(start = 6.dp), color = Palette.textMuted, fontSize = 11.sp) }
                        }
                    },
                    trailingIcon = it.hint?.let { h -> { Text(h, color = Palette.textMuted, fontSize = 12.sp) } },
                    onClick = { onPick(it.value); open = false },
                )
            }
        }
    }
}

/** 何もないときの真ん中の絵と文 */
@Composable
private fun Empty(icon: androidx.compose.ui.graphics.vector.ImageVector, text: String, sub: String? = null) {
    Column(Modifier.fillMaxWidth().padding(top = 72.dp, start = 32.dp, end = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, null, tint = Palette.textMuted.copy(alpha = 0.4f), modifier = Modifier.size(56.dp))
        Text(text, Modifier.padding(top = 12.dp), color = Palette.textMuted, fontSize = 14.sp)
        sub?.let { Text(it, Modifier.padding(top = 4.dp), color = Palette.textMuted.copy(alpha = 0.8f), fontSize = 12.sp) }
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
