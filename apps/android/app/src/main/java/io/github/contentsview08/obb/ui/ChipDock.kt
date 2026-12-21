package io.github.contentsview08.obb.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DragIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

/**
 * 「箱に部品を掴んで入れる」設定の部品(ツールバー設定・スレ一覧のタブ・履歴のタブで共通。PC 版の ChipDock と同じ考え方)。
 * 上に箱(1 つか 2 つ)、下に「使えるもの」。部品を長押しして掴み、箱に落とすと入る(箱の中で動かす・別の箱へ・箱の外へ出すと外す)。
 * 押すとメニュー(左へ・右へ・別の箱へ・外す / 箱に入れる)でも動かせる。部品には ⋮⋮ の印を付けて、掴めることが見て分かるように
 */
/** 隅の箱の 1 つ分の大きさ */
private val CORNER_CELL = 64.dp

class DockItem(val id: String, val name: String, val icon: ImageVector?, /** 残りの幅を埋める(チャット欄・空き) */ val fills: Boolean = false)

class DockSpec(
    val key: String,
    val label: String,
    val items: List<DockItem>,
    /** 箱の左に固定で出るもの(題名・タブなど)。あれば幅を取るので、部品は右に寄る */
    val fixedLeading: String? = null,
    /** 空のときの案内 */
    val emptyHint: String? = null,
    /** これより少なくは外せない(履歴のタブは 1 つ残す) */
    val minItems: Int = 0,
    /** 部品を右に寄せる(ツールバー: 題名の右に並ぶ)。タブは左から */
    val alignEnd: Boolean = true,
    /** 残りの幅を取って左から並ぶまとまり(スレ一覧のフッターのタブ)。ほかの部品はその左右に(実際のフッターと同じ) */
    val flexGroup: ((DockItem) -> Boolean)? = null,
    /** 画面の見本の中で、下の帯(フッター)に置く */
    val atBottom: Boolean = false,
    /**
     * 画面の見本の中身の隅に置く箱(浮かぶボタン。いくつでも入り、隅から中ほどへ縦に積む)。
     * "topStart"・"topEnd" は左上・右上、"start"・"end" は左下・右下。並びの 1 つ目が隅にいちばん近い(下の隅は 1 つ目がいちばん下)
     */
    val corner: String? = null,
    /** 隅の箱の部品を、どれも差し色の丸で描く(スレ一覧。実際の浮いたボタンと同じ) */
    val round: Boolean = false,
)

private class DockDrag(val id: String, val from: String?, val fromIndex: Int, val size: IntSize) {
    var pos by mutableStateOf(Offset.Zero)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChipDock(
    docks: List<DockSpec>,
    palette: List<DockItem>,
    /** 箱 key に item を index の所へ入れる(ほかの箱にあれば呼ぶ側で外す) */
    onPlace: (dock: String, id: String, index: Int) -> Unit,
    onMove: (dock: String, from: Int, to: Int) -> Unit,
    onRemove: (dock: String, index: Int) -> Unit,
    /** item をその箱に入れてよいか(チャット欄はフッターだけ、など) */
    allowIn: (item: DockItem, dock: String) -> Boolean = { _, _ -> true },
    paletteTitle: String = "使えるもの",
    /** 部品の見た目(アイコンの大きさ・字)。null なら既定 */
    look: @Composable ((item: DockItem, placed: Boolean) -> Unit)? = null,
    /** 箱の中の部品は枠を付けず、実際の帯と同じ見た目で出す(スレ一覧のタブ) */
    plainPlaced: Boolean = false,
    /** 箱を、実際の画面の見本(上の帯・中身・下の帯)の形で描く。中身の所に出す字 */
    screenMock: String? = null,
) {
    val view = LocalView.current
    // 掴む操作(pointerInput)は部品ごとに 1 度だけ作られるので、離したときに読む箱の中身と呼び先は、いまのものを読む
    // (前は掴み始めたときの古い並びで計算し、直前の変更を消していた)
    val docksNow by rememberUpdatedState(docks)
    val paletteNow by rememberUpdatedState(palette)
    val onPlaceNow by rememberUpdatedState(onPlace)
    val onMoveNow by rememberUpdatedState(onMove)
    val onRemoveNow by rememberUpdatedState(onRemove)
    val allowInNow by rememberUpdatedState(allowIn)
    val dockBounds = remember { mutableStateMapOf<String, Rect>() }
    val chipBounds = remember { mutableStateMapOf<String, Rect>() } // "dock:index"
    var rootBounds by remember { mutableStateOf(Rect.Zero) }
    var dragging by remember { mutableStateOf<DockDrag?>(null) }
    fun itemOf(id: String) = (paletteNow + docksNow.flatMap { it.items }).firstOrNull { it.id == id }

    /** 指の位置で、その箱の何番目に入るか(掴んでいる部品は数えない) */
    fun insertIndex(target: DockSpec, d: DockDrag): Int {
        var index = 0
        // 隅の箱は縦に積む(上の隅は上から下へ、下の隅は下から上へ)
        val corner = target.corner
        for (i in target.items.indices) {
            if (target.key == d.from && i == d.fromIndex) continue
            val b = chipBounds["${target.key}:$i"] ?: continue
            val past = when {
                corner == null -> d.pos.x > b.center.x
                corner.startsWith("top") -> d.pos.y > b.center.y
                else -> d.pos.y < b.center.y
            }
            if (past) index++
        }
        return index
    }

    fun drop(d: DockDrag) {
        val item = itemOf(d.id) ?: return
        val target = docksNow.firstOrNull { dk -> dockBounds[dk.key]?.inflate(16f)?.contains(d.pos) == true && allowInNow(item, dk.key) }
        if (target == null) {
            val from = docksNow.firstOrNull { it.key == d.from }
            if (from != null && from.items.size > from.minItems) onRemoveNow(from.key, d.fromIndex)
            return
        }
        val index = insertIndex(target, d)
        if (target.key == d.from) {
            if (index != d.fromIndex) onMoveNow(target.key, d.fromIndex, index)
        } else {
            val from = docksNow.firstOrNull { it.key == d.from }
            if (from != null) {
                if (from.items.size <= from.minItems) return
                onRemoveNow(from.key, d.fromIndex)
            }
            onPlaceNow(target.key, d.id, index)
        }
        Haptics.tick(view)
    }

    // 見本を縮めて出しているときの縮み(ドラッグの動きを指に合わせる)
    val mockScale = remember { floatArrayOf(1f) }

    @Composable
    fun Chip(item: DockItem, dock: DockSpec?, index: Int) {
        // 左右の境目は、つかめない・メニューもない(部品の方を左右へ動かす)
        if (item.id == "spacer") {
            // 位置は覚える(落とした所が境目の左か右かを決めるのに使う)
            Box(Modifier.onGloballyPositioned { c -> if (dock != null) chipBounds["${dock.key}:$index"] = c.boundsInRoot() }) { GapLook() }
            return
        }
        var menu by remember { mutableStateOf(false) }
        var bounds by remember { mutableStateOf(Rect.Zero) }
        val hidden = dragging?.let { it.from == dock?.key && it.fromIndex == index && it.id == item.id } == true
        val placedKey = dock?.let { "${it.key}:$index" }
        Box(
            Modifier
                .onGloballyPositioned { c -> bounds = c.boundsInRoot(); if (placedKey != null) chipBounds[placedKey] = bounds }
                .graphicsLayer { alpha = if (hidden) 0.25f else 1f }
                .pointerInput(item.id, dock?.key, index) {
                    detectDragGesturesAfterLongPress(
                        onDragStart = { o ->
                            Haptics.longPress(view)
                            dragging = DockDrag(item.id, dock?.key, index, IntSize(bounds.width.roundToInt(), bounds.height.roundToInt())).also { it.pos = bounds.topLeft + o }
                        },
                        onDragEnd = { dragging?.let { drop(it) }; dragging = null },
                        onDragCancel = { dragging = null },
                    // 縮めた見本の中の部品は、指の動き(画面の px)が縮みの分だけ小さく届くので戻す。使える部品(見本の外)はそのまま
                    ) { change, delta -> change.consume(); dragging?.let { it.pos += delta * (if (dock != null && screenMock != null) mockScale[0] else 1f) } }
                },
        ) {
            // 隅の箱の中は、実際の浮いたボタンと同じ見た目(スレ一覧は差し色の丸、スレ表示は四角で書き込む・スレを立てるは差し色の丸)
            if (dock?.corner != null) FabChipLook(item, dock.round) { menu = true }
            else ChipFrame(item, placed = dock != null, plain = plainPlaced && dock != null, onClick = { menu = true }) { if (look != null) look(item, dock != null) else DefaultChipLook(item, placed = dock != null) }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                if (dock != null) {
                    // 隅の箱は縦に積む。前(隅の側)は、上の隅なら上、下の隅なら下
                    val topCorner = dock.corner?.startsWith("top") == true
                    val toPrev = if (dock.corner == null) "左へ" else if (topCorner) "上へ" else "下へ"
                    val toNext = if (dock.corner == null) "右へ" else if (topCorner) "下へ" else "上へ"
                    if (index > 0) DropdownMenuItem(text = { Text(toPrev, fontSize = 14.sp) }, onClick = { menu = false; onMove(dock.key, index, index - 1) })
                    if (index < dock.items.lastIndex) DropdownMenuItem(text = { Text(toNext, fontSize = 14.sp) }, onClick = { menu = false; onMove(dock.key, index, index + 1) })
                    for (other in docks) if (other.key != dock.key && allowIn(item, other.key)) {
                        DropdownMenuItem(text = { Text("${other.label}へ", fontSize = 14.sp) }, onClick = { menu = false; if (dock.items.size > dock.minItems) { onRemove(dock.key, index); onPlace(other.key, item.id, Int.MAX_VALUE) } })
                    }
                    if (dock.items.size > dock.minItems) DropdownMenuItem(text = { Text("外す", color = Palette.heatVeryHot, fontSize = 14.sp) }, onClick = { menu = false; onRemove(dock.key, index) })
                } else {
                    for (dk in docks) if (allowIn(item, dk.key)) DropdownMenuItem(text = { Text(if (docks.size == 1) "入れる" else "${dk.label}に入れる", fontSize = 14.sp) }, onClick = { menu = false; onPlace(dk.key, item.id, Int.MAX_VALUE) })
                }
            }
        }
    }

    /**
     * 隅の箱(浮かぶボタン)。実際のボタンと同じ角の丸い四角。入っている部品を隅から中ほどへ縦に積む(上の隅は下へ、下の隅は上へ)。
     * 空なら置き場の名前だけ
     */
    @Composable
    fun CornerBox(dock: DockSpec) {
        val d = dragging
        val over = d != null && dockBounds[dock.key]?.inflate(16f)?.contains(d.pos) == true && itemOf(d.id)?.let { allowIn(it, dock.key) } == true
        val top = dock.corner?.startsWith("top") == true
        val shape = RoundedCornerShape(12.dp)
        Column(
            Modifier.width(CORNER_CELL).heightIn(min = CORNER_CELL).onGloballyPositioned { dockBounds[dock.key] = it.boundsInRoot() }
                .clip(shape)
                // 部品が入っていれば地は出さない(置いたボタンだけが見える。実際の画面と同じ)
                .background(if (over) Palette.accentWash else if (dock.items.isEmpty()) Palette.bar.copy(alpha = 0.6f) else androidx.compose.ui.graphics.Color.Transparent)
                .border(BorderStroke(if (over) 2.dp else 1.dp, if (over) Palette.accent else Palette.borderStrong), shape),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            if (dock.items.isEmpty()) Box(Modifier.size(CORNER_CELL).padding(4.dp), contentAlignment = Alignment.Center) {
                Text(dock.label, color = Palette.textMuted, fontSize = 10.sp, lineHeight = 12.sp, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            }
            else androidx.compose.runtime.CompositionLocalProvider(LocalChipCompact provides true) {
                for (i in if (top) dock.items.indices else dock.items.indices.reversed()) Box(Modifier.size(CORNER_CELL), contentAlignment = Alignment.Center) { Chip(dock.items[i], dock, i) }
            }
        }
    }

    @Composable
    fun DockBox(dock: DockSpec) {
        val d = dragging
        val over = d != null && dockBounds[dock.key]?.inflate(16f)?.contains(d.pos) == true && itemOf(d.id)?.let { allowIn(it, dock.key) } == true
        // 離したら入る所(掴んだ部品を除いた並びの何番目か)。その所に差し色の縦の線を引く
        val dropAt = if (over && d != null) insertIndex(dock, d) else -1
        val mock = screenMock != null
        if (!mock) Text(dock.label, Modifier.padding(start = 16.dp, top = 8.dp, bottom = 4.dp), color = Palette.textMuted, fontSize = 12.sp)
        val shape = RoundedCornerShape(if (mock) 0.dp else 8.dp)
        val boxMod = Modifier.fillMaxWidth().then(if (mock) Modifier else Modifier.padding(horizontal = 12.dp)).heightIn(min = if (mock) 52.dp else 60.dp)
            .onGloballyPositioned { dockBounds[dock.key] = it.boundsInRoot() }
            .clip(shape).background(if (over) Palette.accentWash else Palette.bar)
            .border(BorderStroke(if (over) 2.dp else if (mock) 0.dp else 1.dp, if (over) Palette.accent else Palette.border), shape)
            .padding(horizontal = 6.dp, vertical = 4.dp)
        // 掴んでいる部品の元の所を飛ばして、並びの中の「何番目の前」に線を引くかを、元の並びの番号に直す
        val skip = if (d != null && d.from == dock.key) d.fromIndex else -1
        fun lineBefore(i: Int): Boolean {
            if (dropAt < 0) return false
            var n = 0
            for (j in 0 until i) if (j != skip) n++
            return n == dropAt && i != skip
        }
        val lineAtEnd = dropAt >= 0 && dropAt == dock.items.indices.count { it != skip }
        @Composable fun DropLine() = Box(Modifier.width(3.dp).height(36.dp).background(Palette.accent, RoundedCornerShape(2.dp)))
        androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
            // 1 行に収める(折り返さない)。部品 1 つあたりの幅が狭ければ、名前を消してアイコンだけにする(実際の帯と同じ)
            // 名前を出したときの幅の目安: タブ 96dp・ボタン 48dp・題名 110dp・幅を埋める部品 120dp。入りきらなければアイコンだけ
            val fontScale = androidx.compose.ui.platform.LocalDensity.current.fontScale
            val tabsIn = dock.items.filter { it.id.startsWith("tab:") }
            val named = tabsIn.size
            val buttons = dock.items.count { !it.fills && !it.id.startsWith("tab:") }
            // 空き(spacer)は残りの幅を取るだけ(実際のフッターと同じ)。落とせるよう少しだけ残す。チャット欄などの幅を埋める部品は 52dp
            val fillsW = dock.items.filter { it.fills }.sumOf { if (it.id == "spacer") 16 else 52 }
            val rest = maxWidth.value - buttons * 44 - fillsW - (if (dock.fixedLeading != null) 110 else 0)
            val compact = if (named > 0) rest / named < 60 else rest < 0
            // タブの名前を全部出す幅(枠の余白・アイコン・名前)。足りなければその割合で分け、名前を「…」で省く
            fun want(it: DockItem) = 10 + 17 + 4 + it.name.length * 14 * fontScale + 2
            val caps = fitWidths(tabsIn.map { 33f }, tabsIn.map { it.name.length * 14 * fontScale }, rest)
            fun tabCap(it: DockItem) = tabsIn.indexOf(it).let { k -> if (k >= 0) caps[k] else want(it) }
            androidx.compose.runtime.CompositionLocalProvider(LocalChipCompact provides compact) {
                Row(boxMod, verticalAlignment = Alignment.CenterVertically) {
                    if (dock.fixedLeading != null) Text(dock.fixedLeading, Modifier.padding(start = 6.dp, end = 6.dp).weight(1f), color = Palette.textStrong, fontSize = 13.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold, maxLines = 1)
                    else if (dock.alignEnd && dock.items.none { it.fills } && dock.flexGroup == null) Spacer(Modifier.weight(1f))
                    if (dock.items.isEmpty() && dock.emptyHint != null) Text(dock.emptyHint, Modifier.padding(horizontal = 8.dp), color = Palette.textMuted, fontSize = 12.sp)
                    val group = dock.flexGroup
                    val firstG = if (group == null) -1 else dock.items.indexOfFirst(group)
                    var i = 0
                    while (i < dock.items.size) {
                        val item = dock.items[i]
                        if (lineBefore(i)) DropLine()
                        if (group != null && i == firstG) {
                            // タブのまとまり: 残りの幅を取り、左から(実際のスレ一覧のフッター)
                            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically) {
                                var j = i
                                while (j < dock.items.size && group(dock.items[j])) {
                                    if (j != i && lineBefore(j)) DropLine()
                                    val jj = j
                                    // 幅は名前の長さに合わせて分ける(実際のフッターと同じ)
                                    Box(Modifier.weight(dock.items[jj].name.length + 3.5f, fill = false)) { Chip(dock.items[jj], dock, jj) }
                                    j++
                                }
                                i = j
                            }
                            continue
                        }
                        if (item.fills) Box(Modifier.weight(1f).padding(horizontal = 2.dp), contentAlignment = Alignment.Center) { Chip(item, dock, i) }
                        // タブは名前の長さに合わせて幅を分け合う(実際のフッターと同じ。狭ければ … で省く)
                        else if (item.id.startsWith("tab:")) Box(Modifier.widthIn(max = tabCap(item).dp)) { Chip(item, dock, i) }
                        else Chip(item, dock, i)
                        i++
                    }
                    if (lineAtEnd) DropLine()
                }
            }
        }
    }

    Box(Modifier.fillMaxWidth().onGloballyPositioned { rootBounds = it.boundsInRoot() }) {
        Column(Modifier.fillMaxWidth()) {
            if (screenMock != null) {
                // 実際の画面の見本: 上の帯(ヘッダー)・中身・下の帯(フッター)を 1 枚の枠に
                val screenW = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp.dp
                Column(Modifier.fillMaxWidth().padding(vertical = 8.dp).layout { m, c ->
                    // 実際の画面の幅で測り、枠の幅に縮める
                    val realW = screenW.roundToPx().coerceAtLeast(1)
                    val pl = m.measure(androidx.compose.ui.unit.Constraints.fixedWidth(realW))
                    val sc = minOf(1f, c.maxWidth.toFloat() / realW)
                    mockScale[0] = sc
                    layout((realW * sc).roundToInt(), (pl.height * sc).roundToInt()) {
                        pl.placeWithLayer(0, 0) { scaleX = sc; scaleY = sc; transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0f, 0f) }
                    }
                }.clip(RoundedCornerShape(18.dp)).border(2.dp, Palette.borderStrong, RoundedCornerShape(18.dp)).background(Palette.base)) {
                    for (dk in docks.filter { !it.atBottom && it.corner == null }) DockBox(dk)
                    val corners = docks.filter { it.corner != null }
                    fun cornerOf(k: String) = corners.firstOrNull { it.corner == k }
                    // 隅の箱の高さ(入っている数だけ伸びる)。左右で高い方に中身の高さを合わせる
                    fun cells(k: String) = cornerOf(k)?.let { maxOf(1, it.items.size) } ?: 0
                    fun sideHeight(side: String): androidx.compose.ui.unit.Dp {
                        val keys = listOf("top" + side.replaceFirstChar { it.uppercase() }, side)
                        val n = keys.count { cornerOf(it) != null }
                        return CORNER_CELL * keys.sumOf { cells(it) } + 8.dp * maxOf(0, n - 1) + 24.dp
                    }
                    val minH = if (corners.isEmpty()) 0.dp else maxOf(sideHeight("start"), sideHeight("end")) + 16.dp
                    Box(Modifier.fillMaxWidth().heightIn(min = minH)) {
                        // 隅の箱にかからないように、左右を空ける
                        val side = if (corners.isEmpty()) 14.dp else CORNER_CELL + 24.dp
                        Column(Modifier.fillMaxWidth().padding(horizontal = side, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (w in listOf(0.9f, 0.6f, 0.8f)) Box(Modifier.fillMaxWidth(w).height(10.dp).clip(RoundedCornerShape(5.dp)).background(Palette.surface2))
                            Text(screenMock, color = Palette.textMuted, fontSize = 11.sp)
                        }
                        for (start in listOf(true, false)) {
                            val s = if (start) "start" else "end"
                            // 上の隅(ヘッダーの下)
                            cornerOf(if (start) "topStart" else "topEnd")?.let { dk -> Box(Modifier.align(if (start) Alignment.TopStart else Alignment.TopEnd).padding(12.dp)) { CornerBox(dk) } }
                            // 下の隅(フッターの上)
                            cornerOf(s)?.let { dk -> Box(Modifier.align(if (start) Alignment.BottomStart else Alignment.BottomEnd).padding(12.dp)) { CornerBox(dk) } }
                        }
                    }
                    for (dk in docks.filter { it.atBottom && it.corner == null }) DockBox(dk)
                }
            } else for (dk in docks) if (dk.corner == null) DockBox(dk) else Row(Modifier.padding(start = 16.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) { CornerBox(dk); Text(dk.label, Modifier.padding(start = 8.dp), color = Palette.textMuted, fontSize = 12.sp) }
            Row(Modifier.padding(start = 16.dp, top = 12.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.DragIndicator, null, tint = Palette.textMuted, modifier = Modifier.size(16.dp))
                Text("$paletteTitle ── 長押しして掴み、上の箱へ動かします(押すとメニューでも入れられます)", Modifier.padding(start = 4.dp), color = Palette.textMuted, fontSize = 12.sp)
            }
            FlowRow(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (item in palette) Chip(item, null, -1)
            }
            Spacer(Modifier.size(8.dp))
        }
        dragging?.let { d ->
            val item = itemOf(d.id) ?: return@let
            Box(
                Modifier.offset { IntOffset((d.pos.x - rootBounds.left - d.size.width / 2).roundToInt(), (d.pos.y - rootBounds.top - d.size.height / 2).roundToInt()) }
                    .graphicsLayer { shadowElevation = 16f; alpha = 0.92f },
            ) { ChipFrame(item, placed = true, onClick = {}) { if (look != null) look(item, true) else DefaultChipLook(item, placed = true) } }
        }
    }
}

/**
 * 幅を分ける: みんなが欲しい幅を合わせて avail に収まらなければ、長いものから同じ幅まで削る
 * (短い名前は削らず、長い名前を「…」で省く)。返すのは各部品の幅の上限
 */
fun fitWidths(want: List<Float>, avail: Float): List<Float> = fitWidths(want.map { 0f }, want, avail)

/** 決まった分(余白・アイコン・矢印)は削らず、名前の分だけを、長いものから同じ幅まで削る */
fun fitWidths(fixed: List<Float>, text: List<Float>, avail: Float): List<Float> {
    val want = fixed.zip(text) { f, t -> f + t }
    if (want.sum() <= avail) return want
    var rest = (avail - fixed.sum()).coerceAtLeast(0f)
    val sorted = text.sorted()
    for ((i, w) in sorted.withIndex()) {
        val n = sorted.size - i
        if (w * n <= rest) rest -= w
        else { val level = rest / n; return fixed.zip(text) { f, t -> f + minOf(t, level) } }
    }
    return want
}

/** 隅の箱の部品: 実際の浮いたボタン(BarActions.kt の FabButton)と同じ形と色。round ならどれも差し色の丸 */
@Composable
private fun FabChipLook(item: DockItem, round: Boolean, onClick: () -> Unit) {
    val accent = round || item.id == "reply" || item.id == "newThread"
    val shape = if (accent) androidx.compose.foundation.shape.CircleShape else RoundedCornerShape(6.dp)
    Box(
        Modifier.size(if (round) 52.dp else 46.dp).clip(shape).background(if (accent) Palette.accent else Palette.surface2)
            .then(if (accent) Modifier else Modifier.border(1.dp, Palette.borderStrong, shape)).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { item.icon?.let { Icon(it, item.name, tint = if (accent) Palette.accentText else Palette.textBody) } }
}

/** 部品の枠。掴めることが分かるよう、左に ⋮⋮ の印。幅を埋めるものは横長の枠 */
@Composable
private fun ChipFrame(item: DockItem, placed: Boolean, plain: Boolean = false, onClick: () -> Unit, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(if (item.fills && placed) 10.dp else 8.dp)
    Row(
        Modifier.then(if (item.fills && placed) Modifier.fillMaxWidth().heightIn(min = 40.dp) else Modifier)
            .clip(shape).then(if (plain) Modifier else Modifier.background(Palette.surface).border(1.dp, if (placed) Palette.border else Palette.accent.copy(alpha = 0.5f), shape))
            .clickable(onClick = onClick).padding(start = 2.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // 帯の中(実際の見た目で出すとき)は ⋮⋮ を出さない(実際の帯と同じ幅に)。使える部品の方には出す
        if (!(placed && (plain || LocalChipCompact.current))) Icon(Icons.Filled.DragIndicator, "掴む", tint = if (placed) Palette.textMuted.copy(alpha = 0.6f) else Palette.accent, modifier = Modifier.size(16.dp))
        content()
    }
}

/** 既定の見た目: アイコンと名前 */
@Composable
private fun DefaultChipLook(item: DockItem, placed: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (item.icon != null) {
            Icon(item.icon, null, tint = Palette.textMuted, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(item.name, color = if (placed) Palette.textStrong else Palette.textBody, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** フッターの左右の境目(空いている所)。左右に落とすと、その側に付く */
@Composable
private fun GapLook() {
    Row(
        Modifier.fillMaxWidth().widthIn(min = 16.dp).heightIn(min = 40.dp).clip(RoundedCornerShape(8.dp))
            .border(1.dp, Palette.border.copy(alpha = 0.6f), RoundedCornerShape(8.dp)).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        // 狭くても 1 行で(空きの印)
        Text("←", color = Palette.textMuted, fontSize = 11.sp, maxLines = 1)
        Text("空き", color = Palette.textMuted, fontSize = 11.sp, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Clip)
        Text("→", color = Palette.textMuted, fontSize = 11.sp, maxLines = 1)
    }
}

/** 箱が混んでいて、部品の名前を消してアイコンだけにするか(部品の見た目が読む) */
val LocalChipCompact = androidx.compose.runtime.compositionLocalOf { false }
