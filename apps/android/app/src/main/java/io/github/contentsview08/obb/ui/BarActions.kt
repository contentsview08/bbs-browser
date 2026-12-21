package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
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
 * 保存は Prefs.barLayout(JSON v2: {"v": 2, "thread": {"header": [id...], "footer": [id...], "fabEnd": [id...], ..., "known": [id...]}, "list": {...}})
 * known は保存したときにあった部品(と、一度だけ行う置き直しの印)。後の版で足した部品(known にないもの)は、既定の置き場に入れて見せる(NEW_PART_DEFAULTS)
 */
enum class ToolbarBar(val key: String, val label: String) {
    HEADER("header", "ヘッダー"), FOOTER("footer", "フッター"),
    /**
     * 画面の隅に浮かぶボタン(いくつでも入る。隅から画面の中ほどへ縦に積む。下の隅は 1 つ目がいちばん下、上の隅は 1 つ目がいちばん上)。
     * 上はヘッダーの下、下はフッターの上。鍵は前の版のまま(fabStart・fabEnd)。既定はスレ一覧の右下に「スレを立てる」、スレ表示の右下に「一番下へ」。
     * スレ表示の「先頭へ」「一番下へ」は、浮かぶボタンに置くと先頭・一番下にいないときだけ出る(帯ではいつも出る)
     */
    FAB_TOP_START("fabTopStart", "左上"), FAB_TOP_END("fabTopEnd", "右上"),
    FAB_START("fabStart", "左下"), FAB_END("fabEnd", "右下");

    /** 浮かぶボタンの置き場 */
    val fab: Boolean get() = this != HEADER && this != FOOTER
}

/** 浮かぶボタンの置き場 */
val FAB_BARS = ToolbarBar.entries.filter { it.fab }

class ToolbarPartDef(
    val id: String, val name: String, val icon: ImageVector,
    /** 残りの幅を埋める(チャット欄・空き) */ val fills: Boolean = false,
    /** スレ一覧のタブ(並べ方・絞り込み)。フッターにだけ置ける */ val tab: Boolean = false,
)

/**
 * どの画面のヘッダー・フッターにも置ける「開く」部品(左のメニューの項目と同じ行き先)。ジェスチャーにも同じ鍵で割り当てられる(NAV_GESTURES)
 */
val NAV_PARTS = listOf(
    ToolbarPartDef("unread", "未読", Icons.Filled.MarkEmailUnread),
    ToolbarPartDef("history", "閲覧履歴", Icons.Filled.History),
    ToolbarPartDef("favThreads", "お気に入りのスレ", Icons.Filled.CollectionsBookmark),
    ToolbarPartDef("postHistory", "書き込み履歴", Icons.Filled.RateReview),
    ToolbarPartDef("uploads", "上げた画像", Icons.Filled.CloudUpload),
    ToolbarPartDef("favSearch", "スレ検索", Icons.Filled.ManageSearch),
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
        "favSearch" -> if (vm.stack.lastOrNull() !is io.github.contentsview08.obb.Page.FavSearch) vm.openPage(vm.threadSearchPage())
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
    // 浮かぶボタンに置くと、一番下にいないときだけ出る(先頭へは先頭にいないときだけ)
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
    if (area == "thread") ToolbarLayout(listOf("search"), listOf("replyField", "refresh"), fabEnd = defaultFabEnd(area)) else ToolbarLayout(listOf("search"), listOf("refresh"), fabEnd = defaultFabEnd(area))

/** 右下の既定(スレ一覧は「スレを立てる」、スレ表示は「一番下へ」。前の版の見え方のまま) */
private fun defaultFabEnd(area: String) = if (area == "list") listOf("newThread") else listOf("bottom")

/**
 * 後の版で既定の置き場に入れるようにした部品。保存した並びの known に mark がなければ(=その版より前に保存した並び)、どこにもなければ at に入れる。
 * mark は部品の鍵とは別の印(部品そのものは前からあることがある)。oldMarks のどれかが known にあれば、もう入れたものとみなす
 */
private class NewPart(val id: String, val at: ToolbarBar, val mark: String, val oldMarks: Set<String> = emptySet())

/** スレ表示の「一番下へ」を右下に(前の版の決め打ちの「一番下へ」の代わり)。jumpBottom は少しの間あった専用の部品で、それを見た並びには足さない */
private val NEW_PART_DEFAULTS = mapOf("thread" to listOf(NewPart("bottom", ToolbarBar.FAB_END, mark = "+fabBottom", oldMarks = setOf("jumpBottom"))))

/** 前にあった部品の鍵 → いまの鍵(少しの間あった「いちばん下へ」は「一番下へ」に) */
private val RENAMED_PARTS = mapOf("thread" to mapOf("jumpBottom" to "bottom"))

/** 少しの間あった「1 つ上」の置き場 → 下の隅。読むときに下の隅の後ろ(積みの上)に足す。保存はもうしない */
private val OLD_FAB_KEYS = mapOf("fabStartUp" to ToolbarBar.FAB_START, "fabEndUp" to ToolbarBar.FAB_END)

class ToolbarLayout(
    val header: List<String>, val footer: List<String>,
    val fabStart: List<String> = emptyList(), val fabEnd: List<String> = emptyList(),
    val fabTopStart: List<String> = emptyList(), val fabTopEnd: List<String> = emptyList(),
) {
    fun of(bar: ToolbarBar) = when (bar) {
        ToolbarBar.HEADER -> header; ToolbarBar.FOOTER -> footer
        ToolbarBar.FAB_START -> fabStart; ToolbarBar.FAB_END -> fabEnd
        ToolbarBar.FAB_TOP_START -> fabTopStart; ToolbarBar.FAB_TOP_END -> fabTopEnd
    }
    fun with(bar: ToolbarBar, ids: List<String>) = map { b, l -> if (b == bar) ids else l }
    /** 置き場ごとに並びを変えた新しい並び */
    fun map(f: (ToolbarBar, List<String>) -> List<String>) = ToolbarLayout(
        f(ToolbarBar.HEADER, header), f(ToolbarBar.FOOTER, footer), f(ToolbarBar.FAB_START, fabStart), f(ToolbarBar.FAB_END, fabEnd),
        f(ToolbarBar.FAB_TOP_START, fabTopStart), f(ToolbarBar.FAB_TOP_END, fabTopEnd),
    )
    /** どこかの置き場に入っている */
    fun placed(id: String) = ToolbarBar.entries.any { id in of(it) }
    /** 部品をどこからも外した並び */
    fun without(id: String) = map { _, l -> l.filter { it != id } }
    /** どの箱にも入っていない部品(︙ にだけ出る)。空きは何度でも入れられるので、いつも出す */
    /** 境目(spacer)はフッターにいつも 1 つあるので、使える部品には出さない */
    fun unplaced(area: String): List<ToolbarPartDef> = toolbarPartsOf(area).filter { it.id != "spacer" && !placed(it.id) }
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
    if (area != "list") return l.map { b, ids -> when (b) { ToolbarBar.HEADER -> ids.filter { it != "spacer" }; ToolbarBar.FOOTER -> withGap(area, ids); else -> ids } }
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
    return l.map { b, ids -> when (b) { ToolbarBar.HEADER -> ids.filter { !it.startsWith("tab:") && it != "spacer" }; ToolbarBar.FOOTER -> withGap(area, out); else -> ids } }
}

private fun toolbarLayoutRaw(prefs: Prefs, area: String): ToolbarLayout = parseToolbarLayout(prefs.barLayout, area, prefs.showRefreshFab, prefs.replyChat)

/** 保存してある並び(Prefs.barLayout の JSON)を読む。後の版で足した部品も入れる(NEW_PART_DEFAULTS)。テストから呼ぶので Prefs を通さない */
internal fun parseToolbarLayout(json: String, area: String, showRefreshFab: Boolean = true, replyChat: Boolean = true): ToolbarLayout {
    val all = runCatching { JSONObject(json) }.getOrNull() ?: return defaultLayout(area)
    val parts = toolbarPartsOf(area).associateBy { it.id }
    // 前の鍵はいまの鍵に読み替える。いまの鍵がもうどこかにあれば、前の鍵の方は捨てる(そちらの置き場を残す)
    val o2 = all.optJSONObject(area)
    fun has(id: String) = o2 != null && (ToolbarBar.entries.map { it.key } + OLD_FAB_KEYS.keys).any { k -> o2.optJSONArray(k)?.let { arr -> (0 until arr.length()).any { arr.optString(it) == id } } == true }
    val renamed = RENAMED_PARTS[area].orEmpty().mapValues { (_, to) -> if (has(to)) null else to }
    fun ids(a: JSONArray?): List<String>? = a?.let { arr -> List(arr.length()) { arr.optString(it).let { id -> if (id in renamed) renamed[id].orEmpty() else id } }.filter { it in parts } }
    if (all.optInt("v") == 2) {
        val o = o2 ?: return defaultLayout(area)
        // 浮かぶボタンにはボタンだけ。まだ決めていなければ既定(前の版から上げた人も、右下に「スレを立てる」)
        fun fab(k: String) = (ids(o.optJSONArray(k)) ?: emptyList()).filter { !it.startsWith("tab:") && parts[it]?.fills != true }.distinct()
        val header = ids(o.optJSONArray("header")) ?: emptyList()
        val footer = ids(o.optJSONArray("footer")) ?: emptyList()
        var l = ToolbarLayout(header, footer, fab("fabStart"), fab("fabEnd"), fab("fabTopStart"), fab("fabTopEnd"))
        // 前の「1 つ上」は、その下の隅の後ろ(積みの上)へ
        for ((k, bar) in OLD_FAB_KEYS) l = l.with(bar, (l.of(bar) + fab(k)).distinct())
        // 同じ部品は 1 か所だけ(前にある置き場を残す)
        val seen = HashSet<String>()
        l = l.map { _, ids -> ids.filter { it == "spacer" || seen.add(it) } }
        // 前の版から上げた人: 右下をまだ決めていなければ既定。もうほかに置いていれば足さない(同じ部品が 2 つの箱に入らないように)
        // (前の「1 つ上」から移したものがあれば、その後ろに)
        if (!o.has("fabEnd")) l = l.with(ToolbarBar.FAB_END, l.fabEnd + defaultFabEnd(area).filter { !l.placed(it) })
        // 後の版で既定の置き場に入れるようにした部品: 保存したときに印がなく(known にない)、どこにもなければ既定の置き場へ。
        // 外したあとは保存で印が known に入るので戻さない
        val known = o.optJSONArray("known")?.let { arr -> List(arr.length()) { arr.optString(it) }.toSet() } ?: emptySet()
        for (n in NEW_PART_DEFAULTS[area].orEmpty()) {
            if (n.mark !in known && n.oldMarks.none { it in known } && !l.placed(n.id)) l = l.with(n.at, l.of(n.at) + n.id)
        }
        return l
    }
    // v1 からの読み替え(0.1.14 のあとの試しの版だけ。置き場 header/footer と並び <area>_order)
    val places = all.optJSONObject(area) ?: return defaultLayout(area).let { d ->
        if (area == "thread" && !showRefreshFab) d.with(ToolbarBar.FOOTER, d.footer - "refresh") else d
    }
    val order = ids(all.optJSONArray("${area}_order")) ?: emptyList()
    val ordered = order + toolbarPartsOf(area).map { it.id }.filter { it !in order }
    fun placeOf(id: String): String = places.optString(id, "").ifEmpty { if (id == "search") "header" else if (id == "refresh") (if (area == "thread" && !showRefreshFab) "menu" else "footer") else "menu" }
    val header = ordered.filter { it != "replyField" && it != "spacer" && placeOf(it) == "header" }
    val footer = ordered.filter { it != "replyField" && it != "spacer" && placeOf(it) == "footer" }
    // 右下の丸いボタンは、ヘッダー・フッターに置いていないものだけ(新しい形の読み方と同じ。2 か所に出ないように)
    return ToolbarLayout(header, if (area == "thread" && replyChat) listOf("replyField") + footer else footer, fabEnd = defaultFabEnd(area).filter { it !in header && it !in footer })
}

fun saveToolbarLayout(prefs: Prefs, area: String, layout: ToolbarLayout) {
    // スレ一覧のタブの並びは listTabs に(PC 版・スキン・同期と共通)
    if (area == "list") prefs.listTabs = layout.footer.filter { it.startsWith("tab:") }.joinToString(",") { it.removePrefix("tab:") }
    prefs.barLayout = toolbarLayoutJson(prefs.barLayout, area, layout, prefs.showRefreshFab, prefs.replyChat)
}

/** 保存する JSON(area の並びを入れ替えたもの)。テストから呼ぶので Prefs を通さない */
internal fun toolbarLayoutJson(json: String, area: String, layout: ToolbarLayout, showRefreshFab: Boolean = true, replyChat: Boolean = true): String {
    val all = runCatching { JSONObject(json).takeIf { it.optInt("v") == 2 } }.getOrNull() ?: JSONObject().put("v", 2)
    // 両方の画面を v2 の形で持つ(片方だけ新しい形にならないように)
    for (a in listOf("thread", "list")) if (!all.has(a) || a == area) {
        val l = if (a == area) layout else parseToolbarLayout(json, a, showRefreshFab, replyChat)
        val o = JSONObject()
        for (b in ToolbarBar.entries) o.put(b.key, JSONArray(l.of(b)))
        // いまある部品を覚える(後の版で部品が増えたとき、外したものか新しいものかを見分ける)
        o.put("known", JSONArray(toolbarPartsOf(a).map { it.id } + NEW_PART_DEFAULTS[a].orEmpty().map { it.mark }))
        all.put(a, o)
    }
    return all.toString()
}

/** 両方の画面の並びをまとめて保存(はじめの設定の「ボタンの配置」の候補) */
fun saveToolbarLayouts(prefs: Prefs, thread: ToolbarLayout, list: ToolbarLayout) {
    saveToolbarLayout(prefs, "thread", thread)
    saveToolbarLayout(prefs, "list", list)
}

/** 部品を箱に入れる(index の所。ほかの箱にあれば外してから)。空き以外は 1 つだけ */
fun placeToolbarPart(prefs: Prefs, area: String, id: String, bar: ToolbarBar, index: Int) {
    if (id == "spacer") return
    val l = toolbarLayout(prefs, area).without(id)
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

/** 浮かぶボタンの大きさと、積んだときの間 */
val FAB_SIZE = 48.dp
private val FAB_GAP = 8.dp
/** スレ一覧の丸いボタンの大きさ(Android の FloatingActionButton と同じ) */
private val FAB_ROUND_SIZE = 56.dp

/** 浮かぶボタン 1 つ(角の丸い四角。前の版のスレ表示の「一番下へ」と同じ見た目)。書き込む・スレを立てるは差し色 */
@Composable
fun FabButton(def: ToolbarPartDef, round: Boolean = false, onClick: () -> Unit) {
    // スレ一覧の浮いたボタンは、前の版と同じく、どれも差し色の丸(Android のいつもの大きさ 56dp・影付き)
    if (round) {
        val circle = androidx.compose.foundation.shape.CircleShape
        Box(
            Modifier.size(FAB_ROUND_SIZE).shadow(6.dp, circle).clip(circle).background(Palette.accent).clickable(onClick = onClick),
            contentAlignment = Alignment.Center,
        ) { Icon(def.icon, def.name.substringBefore("("), tint = Palette.accentText) }
        return
    }
    val accent = def.id == "reply" || def.id == "newThread"
    // 書き込む・スレを立てるは、前と同じ差し色の丸(影付き。Android のいつもの丸いボタン)。ほかは四角。大きさはそろえて積みの並びをずらさない
    val shape = if (accent) androidx.compose.foundation.shape.CircleShape else RoundedCornerShape(6.dp)
    Box(
        Modifier.size(FAB_SIZE).then(if (accent) Modifier.shadow(6.dp, shape) else Modifier).clip(shape).background(if (accent) Palette.accent else Palette.surface2)
            .then(if (accent) Modifier else Modifier.border(1.dp, Palette.borderStrong, shape)).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(def.icon, def.name.substringBefore("("), tint = if (accent) Palette.accentText else Palette.textBody) }
}

/**
 * 画面の隅に浮かぶボタン(設定 → ボタンの配置 の左上・右上・左下・右下)。親の Box の中に置く。
 * 上の隅はヘッダーの下(top)、下の隅はフッターの上(bottom)。どちらも帯が隠れれば一緒に動く。
 * 1 つの置き場に入れた部品は、隅から画面の中ほどへ縦に積む
 */
@Composable
fun BoxScope.FabSlots(
    layout: ToolbarLayout,
    area: String,
    top: Density.() -> Float,
    bottom: Density.() -> Float,
    startPad: Dp,
    /** 右の端の空き(縮図があればその幅も) */
    endPad: Dp,
    /** 0〜1。下の隅のボタンを画面の下へ沈めて消す割合(スレ一覧: フッターと一緒に隠す)。0 ならフッターの上に付いて動くだけ */
    bottomSink: () -> Float = { 0f },
    /** その部品をいま出すか(スレ表示の一番下へは一番下にいないときだけ、先頭へは先頭にいないときだけ) */
    shown: (String) -> Boolean = { true },
    /** どれも差し色の丸にする(スレ一覧。前の版と同じ見た目) */
    round: Boolean = false,
    run: (String) -> Unit,
) {
    @Composable
    fun stack(bar: ToolbarBar, start: Boolean, atTop: Boolean) {
        val defs = layout.of(bar).mapNotNull { toolbarPart(area, it) }.filter { !it.fills && !it.tab }
        if (defs.isEmpty()) return
        val side = Modifier.padding(start = if (start) startPad else 0.dp, end = if (start) 0.dp else endPad)
        val place = if (atTop) Modifier.align(if (start) Alignment.TopStart else Alignment.TopEnd).barPadding(top = { top() + FAB_GAP.toPx() }).then(side)
        else Modifier.align(if (start) Alignment.BottomStart else Alignment.BottomEnd).barPadding(bottom = { bottom() }).then(side)
            .graphicsLayer {
                val f = bottomSink()
                if (f > 0f) { translationY = f * (bottom() + size.height + 40.dp.toPx()); alpha = 1f - f }
            }
        Column(place, verticalArrangement = Arrangement.spacedBy(FAB_GAP)) {
            // 隅の側から中ほどへ積む(下の隅は下から上へ)。出ていない部品の所は空けておく(ほかのボタンが動かないように)
            for (d in if (atTop) defs else defs.asReversed()) {
                if (shown(d.id)) FabButton(d, round) { run(d.id) } else Spacer(Modifier.size(if (round) FAB_ROUND_SIZE else FAB_SIZE))
            }
        }
    }
    stack(ToolbarBar.FAB_TOP_START, start = true, atTop = true)
    stack(ToolbarBar.FAB_TOP_END, start = false, atTop = true)
    stack(ToolbarBar.FAB_START, start = true, atTop = false)
    stack(ToolbarBar.FAB_END, start = false, atTop = false)
}
