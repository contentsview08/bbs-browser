package io.github.contentsview08.obb.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.CollectionsBookmark
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.ManageSearch
import androidx.compose.material.icons.filled.MarkEmailUnread
import androidx.compose.material.icons.filled.RateReview
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.ChatBubbleOutline
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.SpaceBar
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.VerticalAlignBottom
import androidx.compose.material.icons.filled.VerticalAlignTop
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.data.Prefs
import org.json.JSONArray
import org.json.JSONObject

/**
 * ツールバー(ヘッダー・フッター)に並べる部品(PC 版の utils/toolbar.ts の操作にあたる)。
 * 設定「ツールバー設定」で、部品を掴んでヘッダー・フッターの箱に入れて並べる。箱にない部品は ︙ のメニューにだけ出る(︙ にはいつも全部出る)。
 * 「チャット欄」と「空き」は残りの幅を埋める(fills)。チャット欄をフッターに置かなければ、書き込みは「書き込む」のボタンや返信から
 * 画面いっぱいの書き込み画面(ReplyFullSheet)で行う。
 * 保存は Prefs.barLayout(JSON v2: {"v": 2, "thread": {"header": [id...], "footer": [id...]}, "list": {...}})
 */
enum class ToolbarBar(val key: String, val label: String) {
    HEADER("header", "ヘッダー"), FOOTER("footer", "フッター"),
    /** スレ一覧の左下・右下の丸いボタン(1 つずつ。既定は右下に「スレを立てる」) */
    FAB_START("fabStart", "左下の丸"), FAB_END("fabEnd", "右下の丸"),
}

class ToolbarPartDef(val id: String, val name: String, val icon: ImageVector, /** 残りの幅を埋める(チャット欄・空き) */ val fills: Boolean = false, /** スレ一覧のタブ(並べ方・絞り込み)。フッターにだけ置ける */ val tab: Boolean = false)

/**
 * どの画面のヘッダー・フッターにも置ける「開く」部品(左のメニューの項目と同じ行き先)。ジェスチャーにも同じ鍵で割り当てられる(NAV_GESTURES)
 */
val NAV_PARTS = listOf(
    ToolbarPartDef("unread", "未読", Icons.Filled.MarkEmailUnread),
    ToolbarPartDef("history", "閲覧履歴", Icons.Filled.History),
    ToolbarPartDef("favThreads", "お気に入りのスレ", Icons.Filled.CollectionsBookmark),
    ToolbarPartDef("postHistory", "書き込み履歴", Icons.Filled.RateReview),
    ToolbarPartDef("uploads", "上げた画像", Icons.Filled.CloudUpload),
    ToolbarPartDef("favSearch", "お気に入り板からスレ検索", Icons.Filled.ManageSearch),
    ToolbarPartDef("settings", "設定", Icons.Filled.Settings),
)

/** 「開く」部品・ジェスチャーを動かす。扱った鍵なら true */
fun runNavAction(vm: io.github.contentsview08.obb.AppViewModel, id: String): Boolean {
    when (id) {
        "unread" -> vm.openPast("unread")
        "history" -> vm.openPast("history")
        "favThreads" -> vm.openPast("fav")
        "postHistory" -> vm.openPast("posts")
        "uploads" -> vm.openPast("uploads")
        // ボタン・ジェスチャーからは積む(戻るで読んでいたスレへ戻れるように。左のメニューからは今までどおり最初の画面として開く)
        // いま開いているのがスレ検索なら、もう 1 枚積まない
        "favSearch" -> if (vm.stack.lastOrNull() !is io.github.contentsview08.obb.Page.FavSearch) vm.openPage(io.github.contentsview08.obb.Page.FavSearch())
        "settings" -> vm.openSettings()
        else -> return false
    }
    return true
}

/** ジェスチャーに割り当てられる「開く」操作(鍵 → 名前)。GESTURE_ACTIONS の両方の画面に足す */
val NAV_GESTURES: List<Pair<String, String>> get() = NAV_PARTS.map { it.id to it.name }

/** ジェスチャーの動きの表に足す「開く」操作 */
fun navGestureActions(vm: io.github.contentsview08.obb.AppViewModel): Map<String, () -> Unit> = NAV_PARTS.associate { d -> d.id to { runNavAction(vm, d.id); Unit } }

/** スレ表示の部品 */
val THREAD_PARTS = listOf(
    ToolbarPartDef("replyField", "チャット欄", Icons.Filled.ChatBubbleOutline, fills = true),
    ToolbarPartDef("spacer", "左右の境目", Icons.Filled.SpaceBar, fills = true),
    ToolbarPartDef("reply", "書き込む", Icons.Filled.Edit),
    ToolbarPartDef("quickAccess", "クイックアクセス", Icons.Filled.Dashboard),
    ToolbarPartDef("search", "レス検索", Icons.Filled.Search),
    ToolbarPartDef("refresh", "更新", Icons.Filled.Refresh),
    ToolbarPartDef("favorite", "お気に入り", Icons.Filled.Bookmark),
    ToolbarPartDef("gallery", "画像一覧", Icons.Filled.PhotoLibrary),
    ToolbarPartDef("findNext", "次スレ", Icons.Filled.SkipNext),
    ToolbarPartDef("autoScroll", "実況", Icons.Filled.LiveTv),
    ToolbarPartDef("top", "先頭へ", Icons.Filled.VerticalAlignTop),
    ToolbarPartDef("bottom", "一番下へ", Icons.Filled.VerticalAlignBottom),
    ToolbarPartDef("openBoard", "板に戻る", Icons.AutoMirrored.Filled.List),
    ToolbarPartDef("share", "共有", Icons.Filled.Share),
    ToolbarPartDef("openBrowser", "ブラウザ", Icons.AutoMirrored.Filled.OpenInNew),
    ToolbarPartDef("style", "表示スタイル", Icons.Filled.Palette),
    ToolbarPartDef("delete", "ログ削除", Icons.Filled.Delete),
) + NAV_PARTS

/** スレ一覧のタブ(フッターに並ぶ並べ方・絞り込み)。id は "tab:" + ListTab の key。並びと出すかどうかは Prefs.listTabs が元 */
val LIST_TAB_PARTS: List<ToolbarPartDef> get() = ListTab.entries.map { ToolbarPartDef("tab:${it.key}", it.label, it.icon, tab = true) }

/** スレ一覧の部品(タブもフッターの部品の 1 つ) */
val LIST_PARTS = LIST_TAB_PARTS + listOf(
    ToolbarPartDef("spacer", "左右の境目", Icons.Filled.SpaceBar, fills = true),
    ToolbarPartDef("search", "スレッド検索", Icons.Filled.Search),
    ToolbarPartDef("quickAccess", "クイックアクセス", Icons.Filled.Dashboard),
    ToolbarPartDef("refresh", "更新", Icons.Filled.Refresh),
    ToolbarPartDef("newThread", "スレを立てる", Icons.Filled.EditNote),
    ToolbarPartDef("favorite", "お気に入り板", Icons.Filled.Star),
    ToolbarPartDef("style", "表示スタイル", Icons.Filled.Palette),
    ToolbarPartDef("top", "先頭へ", Icons.Filled.VerticalAlignTop),
    ToolbarPartDef("bottom", "一番下へ", Icons.Filled.VerticalAlignBottom),
    ToolbarPartDef("openBrowser", "ブラウザ", Icons.AutoMirrored.Filled.OpenInNew),
) + NAV_PARTS

fun toolbarPartsOf(area: String): List<ToolbarPartDef> = if (area == "thread") THREAD_PARTS else LIST_PARTS
fun toolbarPart(area: String, id: String): ToolbarPartDef? = toolbarPartsOf(area).firstOrNull { it.id == id }

/** 既定の並び。スレ表示のフッターはチャット欄が幅を埋め、右端に更新 */
private fun defaultLayout(area: String): ToolbarLayout =
    if (area == "thread") ToolbarLayout(listOf("search"), listOf("replyField", "refresh")) else ToolbarLayout(listOf("search"), listOf("refresh"), fabEnd = defaultFabEnd(area))

/** 右下の丸の既定(スレ一覧は「スレを立てる」。前の版の見え方のまま) */
private fun defaultFabEnd(area: String) = if (area == "list") listOf("newThread") else emptyList()

class ToolbarLayout(val header: List<String>, val footer: List<String>, val fabStart: List<String> = emptyList(), val fabEnd: List<String> = emptyList()) {
    fun of(bar: ToolbarBar) = when (bar) { ToolbarBar.HEADER -> header; ToolbarBar.FOOTER -> footer; ToolbarBar.FAB_START -> fabStart; ToolbarBar.FAB_END -> fabEnd }
    fun with(bar: ToolbarBar, ids: List<String>) = when (bar) {
        ToolbarBar.HEADER -> ToolbarLayout(ids, footer, fabStart, fabEnd)
        ToolbarBar.FOOTER -> ToolbarLayout(header, ids, fabStart, fabEnd)
        ToolbarBar.FAB_START -> ToolbarLayout(header, footer, ids, fabEnd)
        ToolbarBar.FAB_END -> ToolbarLayout(header, footer, fabStart, ids)
    }
    /** 部品をどこからも外した並び */
    fun without(id: String) = ToolbarLayout(header.filter { it != id }, footer.filter { it != id }, fabStart.filter { it != id }, fabEnd.filter { it != id })
    /** どの箱にも入っていない部品(︙ にだけ出る)。空きは何度でも入れられるので、いつも出す */
    /** 境目(spacer)はフッターにいつも 1 つあるので、使える部品には出さない */
    fun unplaced(area: String): List<ToolbarPartDef> = toolbarPartsOf(area).filter { it.id != "spacer" && it.id !in header && it.id !in footer && it.id !in fabStart && it.id !in fabEnd }
}

/**
 * フッターの左右の境目をそろえる。境目はチャット欄(スレ表示)・タブのまとまり(スレ一覧)、どちらもなければ spacer。
 * 境目より左の部品は左に、右の部品は右に寄る(実際の帯)。spacer は 1 つだけで、チャット欄・タブがあればなくす
 */
private fun withGap(area: String, footer: List<String>): List<String> {
    // スレ表示はチャット欄が境目。スレ一覧はいつも spacer(タブもボタンと同じ部品なので境目にはしない)
    val hasMain = area == "thread" && "replyField" in footer
    val firstSpacer = footer.indexOf("spacer")
    val out = footer.filterIndexed { i, id -> id != "spacer" || (!hasMain && i == firstSpacer) }
    if (hasMain || "spacer" in out) return out
    // 境目がなければ足す。スレ一覧は最後のタブの後ろ(前の版の「タブ → ボタン」の見え方のまま)、ほかは左端
    val at = if (area == "list") out.indexOfLast { it.startsWith("tab:") } + 1 else 0
    return out.toMutableList().apply { add(at, "spacer") }
}

/** 保存してある並び。スレ一覧のタブは、出すかどうかとタブどうしの順を Prefs.listTabs(PC 版・スキン・同期と共通)に合わせ、ボタンとの並びはここで持つ */
fun toolbarLayout(prefs: Prefs, area: String): ToolbarLayout {
    val l = toolbarLayoutRaw(prefs, area)
    if (area != "list") return ToolbarLayout(l.header.filter { it != "spacer" }, withGap(area, l.footer), l.fabStart, l.fabEnd)
    val tabs = prefs.listTabs.split(',').filter { k -> ListTab.entries.any { it.key == k } }.map { "tab:$it" }
    // 並びの中のタブの枠に、listTabs のタブを順に入れる。余ったタブは最後のタブの後ろ(なければ左端)、足りなければ枠を減らす
    val out = ArrayList<String>()
    var ti = 0
    for (id in l.footer) {
        if (id.startsWith("tab:")) { if (ti < tabs.size) out += tabs[ti++] } else out += id
    }
    if (ti < tabs.size) {
        val at = out.indexOfLast { it.startsWith("tab:") }.let { if (it < 0) 0 else it + 1 }
        out.addAll(at, tabs.subList(ti, tabs.size))
    }
    return ToolbarLayout(l.header.filter { !it.startsWith("tab:") && it != "spacer" }, withGap(area, out), l.fabStart, l.fabEnd)
}

private fun toolbarLayoutRaw(prefs: Prefs, area: String): ToolbarLayout {
    val all = runCatching { JSONObject(prefs.barLayout) }.getOrNull() ?: return defaultLayout(area)
    val known = toolbarPartsOf(area).map { it.id }.toSet()
    fun ids(a: JSONArray?): List<String>? = a?.let { arr -> List(arr.length()) { arr.getString(it) }.filter { it in known } }
    if (all.optInt("v") == 2) {
        val o = all.optJSONObject(area) ?: return defaultLayout(area)
        // 丸いボタンは 1 つずつ。まだ決めていなければ既定(前の版から上げた人も、右下に「スレを立てる」)
        fun fab(k: String, def: List<String>) = (ids(o.optJSONArray(k)) ?: def).filter { !it.startsWith("tab:") && it != "spacer" }.take(1)
        val header = ids(o.optJSONArray("header")) ?: emptyList()
        val footer = ids(o.optJSONArray("footer")) ?: emptyList()
        // 前の版から上げた人: スレを立てるをもうヘッダー・フッターに置いていれば、右下の丸には足さない(同じ部品が 2 つの箱に入らないように)
        val fabDefault = defaultFabEnd(area).filter { it !in header && it !in footer }
        return ToolbarLayout(header, footer, fab("fabStart", emptyList()), fab("fabEnd", fabDefault))
    }
    // v1 からの読み替え(0.1.14 のあとの試しの版だけ。置き場 header/footer と並び <area>_order)
    val places = all.optJSONObject(area) ?: return defaultLayout(area).let { d ->
        if (area == "thread" && !prefs.showRefreshFab) ToolbarLayout(d.header, d.footer - "refresh") else d
    }
    val order = ids(all.optJSONArray("${area}_order")) ?: emptyList()
    val ordered = order + toolbarPartsOf(area).map { it.id }.filter { it !in order }
    fun placeOf(id: String): String = places.optString(id, "").ifEmpty { if (id == "search") "header" else if (id == "refresh") (if (area == "thread" && !prefs.showRefreshFab) "menu" else "footer") else "menu" }
    val header = ordered.filter { it != "replyField" && it != "spacer" && placeOf(it) == "header" }
    val footer = ordered.filter { it != "replyField" && it != "spacer" && placeOf(it) == "footer" }
    // 右下の丸いボタンは、ヘッダー・フッターに置いていないものだけ(新しい形の読み方と同じ。2 か所に出ないように)
    return ToolbarLayout(header, if (area == "thread" && prefs.replyChat) listOf("replyField") + footer else footer, fabEnd = defaultFabEnd(area).filter { it !in header && it !in footer })
}

fun saveToolbarLayout(prefs: Prefs, area: String, layout: ToolbarLayout) {
    // スレ一覧のタブの並びは listTabs に(PC 版・スキン・同期と共通)
    if (area == "list") prefs.listTabs = layout.footer.filter { it.startsWith("tab:") }.joinToString(",") { it.removePrefix("tab:") }
    val all = runCatching { JSONObject(prefs.barLayout).takeIf { it.optInt("v") == 2 } }.getOrNull() ?: JSONObject().put("v", 2)
    // 両方の画面を v2 の形で持つ(片方だけ新しい形にならないように)
    for (a in listOf("thread", "list")) if (!all.has(a) || a == area) {
        val l = if (a == area) layout else toolbarLayoutRaw(prefs, a)
        all.put(a, JSONObject().put("header", JSONArray(l.header)).put("footer", JSONArray(l.footer)).put("fabStart", JSONArray(l.fabStart)).put("fabEnd", JSONArray(l.fabEnd)))
    }
    prefs.barLayout = all.toString()
}

/** 両方の画面の並びをまとめて保存(はじめの設定の「ボタンの配置」の候補) */
fun saveToolbarLayouts(prefs: Prefs, thread: ToolbarLayout, list: ToolbarLayout) {
    saveToolbarLayout(prefs, "thread", thread)
    saveToolbarLayout(prefs, "list", list)
}

/** 部品を箱に入れる(index の所。ほかの箱にあれば外してから)。空き以外は 1 つだけ */
fun placeToolbarPart(prefs: Prefs, area: String, id: String, bar: ToolbarBar, index: Int) {
    if (id == "spacer") return
    var l = toolbarLayout(prefs, area).without(id)
    // 丸いボタンは 1 つだけ(入っていたものは使える部品に戻る)
    if (bar == ToolbarBar.FAB_START || bar == ToolbarBar.FAB_END) { saveToolbarLayout(prefs, area, l.with(bar, listOf(id))); return }
    val ids = l.of(bar).toMutableList()
    val gap = ids.indexOf("spacer")
    // チャット欄は境目そのものになる(境目の所に入る)
    if (bar == ToolbarBar.FOOTER && gap >= 0 && id == "replyField") ids[gap] = id
    else ids.add(index.coerceIn(0, ids.size), id)
    saveToolbarLayout(prefs, area, l.with(bar, ids))
}

/** 箱の中で動かす(from → to) */
fun moveToolbarPart(prefs: Prefs, area: String, bar: ToolbarBar, from: Int, to: Int) {
    val l = toolbarLayout(prefs, area)
    val ids = l.of(bar).toMutableList()
    if (from !in ids.indices || to !in ids.indices) return
    ids.add(to, ids.removeAt(from))
    saveToolbarLayout(prefs, area, l.with(bar, ids))
}

/** 箱から外す(index の所の 1 つ) */
fun removeToolbarPart(prefs: Prefs, area: String, bar: ToolbarBar, index: Int) {
    val l = toolbarLayout(prefs, area)
    val ids = l.of(bar).toMutableList()
    if (index !in ids.indices) return
    val id = ids[index]
    // 境目は外せない
    if (id == "spacer") return
    // チャット欄・最後のタブを外したら、その所が境目になる
    val lastMain = id == "replyField"
    if (bar == ToolbarBar.FOOTER && lastMain) ids[index] = "spacer" else ids.removeAt(index)
    saveToolbarLayout(prefs, area, l.with(bar, ids))
}

/** ボタンの大きさ(設定「ツールバー設定」)。アイコンの dp */
fun toolbarIconDp(prefs: Prefs): Int = when (prefs.toolbarIconSize) { "s" -> 20; "l" -> 28; else -> 24 }
/** ボタンの文字の大きさ(sp)。0 なら出さない */
fun toolbarLabelSp(prefs: Prefs): Int = when (prefs.toolbarLabel) { "s" -> 10; "m" -> 11; else -> 0 }

/**
 * ツールバーのボタン(アイコンと、設定で出すなら下に名前)。帯の高さは字を出すと少し増える。
 * 押せる範囲はアイコンの周りを広く取る(44dp 以上)
 */
@Composable
fun ToolbarButton(def: ToolbarPartDef, prefs: Prefs, modifier: Modifier = Modifier, tint: Color = Palette.textMuted, enabled: Boolean = true, /** 帯が混んでいるときは false(名前を消してアイコンだけ) */ showLabel: Boolean = true, onClick: () -> Unit) {
    val icon = toolbarIconDp(prefs)
    val label = if (showLabel) toolbarLabelSp(prefs) else 0
    Column(
        modifier.clip(RoundedCornerShape(8.dp)).clickable(enabled = enabled, onClick = onClick)
            .widthIn(min = (icon + 20).dp).heightIn(min = (icon + 20).dp).padding(horizontal = 6.dp, vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
    ) {
        Icon(def.icon, def.name, tint = tint, modifier = Modifier.size(icon.dp))
        if (label > 0) Text(def.name, color = tint, fontSize = label.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, lineHeight = (label + 2).sp)
    }
}
