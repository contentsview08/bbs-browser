package io.github.contentsview08.obb.ui

import androidx.compose.runtime.mutableStateOf
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.data.LIST_PAD_PX
import io.github.contentsview08.obb.data.POST_BODY_BASE_PX
import io.github.contentsview08.obb.data.POST_HEAD_BASE_PX
import io.github.contentsview08.obb.data.POST_LINE_HEIGHT
import io.github.contentsview08.obb.data.POST_PAD_PX
import io.github.contentsview08.obb.data.Prefs
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * 表示スタイルのシート(︙ の「表示スタイル」)。下から半分ほどの高さで出し、上に見えている画面で変えた結果を見ながら合わせられるよう、背景は暗くしない。
 * 上のタブで「配色」(テーマ・差し色)・「スタイル」(レスの見た目と、選んでいる見た目だけの設定)・「文字と余白」・「細かい表示」を切り替える。
 * 下へなぞるか、外を押すか、戻るで閉じる。
 * thread: スレ表示から開いたか(スレ一覧はレスの細かい表示に関係しないので、「細かい表示」のタブを出さない)
 */
@Composable
fun StyleSheet(p: Prefs, thread: Boolean, onOpenSkins: (() -> Unit)? = null, /** 開いている板(細かい表示の「この板の背景画像」に) */ boardUrl: String? = null, onNotice: (String) -> Unit = {}, onDismiss: () -> Unit) {
    // 出入りの動き(0 = 隠れている、1 = 出ている)と、指で下へずらした量(px)
    val show = remember { androidx.compose.animation.core.Animatable(0f) }
    var drag by remember { mutableFloatStateOf(0f) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) {
        if (Motion.reduced) show.snapTo(1f)
        else show.animateTo(1f, androidx.compose.animation.core.tween(220, easing = androidx.compose.animation.core.CubicBezierEasing(0.22f, 1f, 0.36f, 1f)))
    }
    // 閉じる動きの途中で、もう一度閉じない(外を押す・なぞる・戻るが重なることがある)
    val closing = remember { booleanArrayOf(false) }
    fun close() {
        if (closing[0]) return
        closing[0] = true
        scope.launch { if (!Motion.reduced) show.animateTo(0f, androidx.compose.animation.core.tween(160)); onDismiss() }
    }
    // Dialog は密度が変わると窓を作り直すので、外側から基本の文字を外す(基本の文字のスライダーを動かしても閉じないように)
    WithoutBaseFont { FullWindow(onDismiss = { close() }) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val density = LocalDensity.current
            // 「配色」のタブ(テーマ・差し色)が収まる高さで、上には画面が半分ほど見えるように
            val sheetHeight = (maxHeight * 0.5f).coerceIn(minOf(380.dp, maxHeight - 80.dp), maxHeight - 80.dp)
            val sheetPx = with(density) { sheetHeight.toPx() }
            // 指を離したとき: 3 割より下へずらしていたら閉じる。足りなければ戻す
            suspend fun settle(velocity: Float) {
                if (drag > sheetPx * 0.3f || velocity > 1500f) close()
                else androidx.compose.animation.core.animate(drag, 0f, animationSpec = androidx.compose.animation.core.tween(150)) { v, _ -> drag = v }
            }
            // 中身を一番上までスクロールしてから、さらに下へなぞったらシートごと下げる
            val nested = remember(sheetPx) {
                object : NestedScrollConnection {
                    override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                        if (available.y < 0 && drag > 0f) {
                            val used = maxOf(available.y, -drag)
                            drag += used
                            return Offset(0f, used)
                        }
                        return Offset.Zero
                    }
                    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                        if (available.y > 0 && source == NestedScrollSource.UserInput) {
                            drag += available.y
                            return Offset(0f, available.y)
                        }
                        return Offset.Zero
                    }
                    override suspend fun onPreFling(available: Velocity): Velocity {
                        if (drag > 0f) { settle(available.y); return available }
                        return Velocity.Zero
                    }
                }
            }
            // スライダーを動かしている間は、そのスライダーだけを残して面と他の行を透かす(後ろの画面の変化を見ながら合わせられるように)
            val sizeDrag = remember { SizeDrag() }
            val dragging = sizeDrag.active != null
            val bg by androidx.compose.animation.core.animateFloatAsState(if (dragging) 0f else 1f, androidx.compose.animation.core.tween(150), label = "sheetBg")
            // 外(上に見えている画面)を押したら閉じる。暗くはしない
            Box(Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, null) { close() })
            val shape = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(sheetHeight)
                    .graphicsLayer { translationY = (1f - show.value) * sheetPx + drag }
                    .shadow((18 * bg).dp, shape).clip(shape).background(Palette.surface.copy(alpha = bg)).border(1.dp, Palette.border.copy(alpha = bg), shape)
                    .clickable(remember { MutableInteractionSource() }, null) {}
                    .navigationBarsPadding(),
            ) {
                // つまみ。ここを下へなぞっても閉じる
                Box(
                    Modifier.fillMaxWidth().height(22.dp).draggable(
                        rememberDraggableState { d -> drag = (drag + d).coerceAtLeast(0f) },
                        Orientation.Vertical, onDragStopped = { v -> settle(v) },
                    ),
                    contentAlignment = Alignment.Center,
                ) { Box(Modifier.size(width = 36.dp, height = 4.dp).background(Palette.textMuted.copy(alpha = 0.45f * bg), CircleShape)) }
                val tabs = if (thread) STYLE_TABS else STYLE_TABS.filter { it.first != "post" }
                val tab = io.github.contentsview08.obb.data.styleTabOf(p.styleTab, tabs.map { it.first })
                SheetTabs(tabs, tab, Modifier.graphicsLayer { alpha = bg }) { p.styleTab = it }
                // 高さはシートで決めてあるので、タブを変えても変わらない。はみ出す分は中でスクロールする(タブごとに一番上から)
                androidx.compose.runtime.key(tab) {
                    Column(Modifier.fillMaxWidth().weight(1f).nestedScroll(nested).verticalScroll(rememberScrollState(), enabled = !dragging).padding(top = 4.dp, bottom = 12.dp)) {
                        when (tab) {
                            "size" -> Column {
                                // 見出しはほかのタブと同じ形。タブの帯とスライダーの間を空ける役もある
                                Box(Modifier.graphicsLayer { alpha = bg }) { SheetLabel("文字と余白") }
                                Column(Modifier.padding(horizontal = 16.dp)) { androidx.compose.runtime.CompositionLocalProvider(LocalSizeDrag provides sizeDrag) {
                                if (thread) {
                                    FontSizeSlider("本文の文字", p.bodyScale, POST_BODY_BASE_PX) { p.bodyScale = it }
                                    FontSizeSlider("レスの頭の文字", p.postHeadScale, POST_HEAD_BASE_PX) { p.postHeadScale = it }
                                    SizeSlider("行間", p.lineHeight, 1.0f..3.0f, 39, "%.2f".format(p.lineHeight), POST_LINE_HEIGHT) { p.lineHeight = if (it == POST_LINE_HEIGHT) it else snapTo(it, 20) }
                                    SizeSlider("レスの上下の余白", p.postPad.toFloat(), 0f..40f, 39, "${p.postPad}", POST_PAD_PX.toFloat()) { p.postPad = snapInt(it) }
                                } else {
                                    FontSizeSlider("スレ一覧の文字", p.listFontScale, 15) { p.listFontScale = it }
                                    SizeSlider("スレの上下の余白", p.listPad.toFloat(), 0f..40f, 39, "${p.listPad}", LIST_PAD_PX.toFloat()) { p.listPad = snapInt(it) }
                                }
                                BarSliders(p)
                            } }
                            }
                            "post" -> androidx.compose.runtime.CompositionLocalProvider(LocalSizeDrag provides sizeDrag) { PostDisplayTab(p, boardUrl, onNotice) }
                            "style" -> androidx.compose.runtime.CompositionLocalProvider(LocalSizeDrag provides sizeDrag) {
                                // スレ一覧から開いたときは、ここに板の背景画像(透け具合を動かす間はほかの行を消す)
                                val sliding = sizeDrag.active != null
                                val rowsA by androidx.compose.animation.core.animateFloatAsState(if (sliding) 0f else 1f, androidx.compose.animation.core.tween(150), label = "styleRows")
                                Column(Modifier.graphicsLayer { alpha = rowsA }) {
                                    SheetLabel("レスの見た目")
                                    PostStyleRow(p)
                                    StyleOptionsSection(p)
                                }
                                if (!thread && boardUrl != null) ListBackgroundSection(p, boardUrl, onNotice)
                            }
                            else -> {
                                SheetLabel("配色")
                                SchemeRow(p)
                                // ここには同梱の配色だけ。保存した・取り込んだスキン(見た目まで含むもの)はパネルで
                                if (onOpenSkins != null) Row(
                                    Modifier.fillMaxWidth().clickable { close(); onOpenSkins() }.padding(horizontal = 16.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("ほかのスキンも見る…", Modifier.weight(1f), color = Palette.accent, fontSize = 14.sp)
                                    Text("›", color = Palette.textMuted, fontSize = 18.sp)
                                }
                                SheetLabel("差し色")
                                AccentRow(p)
                            }
                        }
                    }
                }
            }
        }
    } }
}

/** シートのタブ(保存の名前と見出し) */
private val STYLE_TABS = listOf("color" to "配色", "style" to "スタイル", "size" to "文字と余白", "post" to "細かい表示")

/** タブの帯。スレ表示の絞り込みのタブと同じく、選んでいるタブは差し色の字と下線と淡い面 */
@Composable
private fun SheetTabs(tabs: List<Pair<String, String>>, current: String, modifier: Modifier, onSelect: (String) -> Unit) {
    Column(modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth()) {
            for ((k, name) in tabs) {
                val on = k == current
                Box(
                    Modifier.weight(1f).background(if (on) Palette.accentWash else Color.Transparent).clickable { onSelect(k) }.heightIn(min = 40.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(name, color = if (on) Palette.accent else Palette.textMuted, fontSize = 14.sp, fontWeight = if (on) FontWeight.Bold else null, maxLines = 1)
                    if (on) Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(2.dp).background(Palette.accent))
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Palette.border))
    }
}

/**
 * 「細かい表示」: どの見た目にも効く、レスの出し方の項目。設定の「スレ表示」の「細かい表示」と同じ言葉・同じ並び。
 * 後ろの画面ですぐ確かめられるので、説明は省いて 1 行ずつに詰める
 */
@Composable
internal fun PostDisplayTab(p: Prefs, boardUrl: String? = null, onNotice: (String) -> Unit = {}) {
    // 背景画像の透け具合を動かしている間は、このタブのほかの行も消す(後ろのスレを見ながら合わせられるように)
    val dragging = LocalSizeDrag.current?.active != null
    val rowsAlpha by androidx.compose.animation.core.animateFloatAsState(if (dragging) 0f else 1f, androidx.compose.animation.core.tween(150), label = "postRows")
    Column(Modifier.graphicsLayer { alpha = rowsAlpha }) {
    SheetSwitch("名無しの名前を省く", p.omitNoname) { p.omitNoname = it }
    SheetSwitch("名前欄を目立たなくする", p.nameSubtle) { p.nameSubtle = it }
    SheetSwitch("ID を短く出す", p.idShort) { p.idShort = it }
    SheetSwitch("ID ごとに色を付ける", p.idStyle == "color") { p.idStyle = if (it) "color" else "none" }
    SheetLabel("ID の位置")
    ChipRow(ID_POSITIONS, p.idPosition) { p.idPosition = it }
    // LINE 風は吹き出しの隣に時刻だけを出すので、日時の出し方は効かない
    if (p.postStyle != "line") {
        SheetLabel("日時の出し方")
        ChipRow(DATE_STYLES, p.dateStyle) { p.dateStyle = it }
    }
    SheetSwitch("ワッチョイを短く出す", p.watchoiShort) { p.watchoiShort = it }
    SheetSwitch("ワッチョイがあるときは、アイコンをワッチョイから作る", p.iconFromWatchoi) { p.iconFromWatchoi = it }
    SheetSwitch("スレ主に「主」の印", p.highlightOp) { p.highlightOp = it }
    SheetLabel("人気のレスの示し方")
    ChipRow(HEAT_STYLES, p.heatStyle) { p.heatStyle = it }
    SheetLabel("自分の書き込みの帯")
    ChipRow(OWN_STYLES, p.ownStyle) { p.ownStyle = it }
    SheetSwitch("空行を整える", p.tidyBlankLines) { p.tidyBlankLines = it }
    SheetSwitch("URL を短く見せる", p.urlShorten) { p.urlShorten = it }
    SheetSwitch("スレの最後に次スレの候補を出す", p.showNextCandidatesAtEnd) { p.showNextCandidatesAtEnd = it }
    SheetSwitch("スレの最後に次の未読スレを出す", p.showNextUnreadAtEnd) { p.showNextUnreadAtEnd = it }
    }
    // 開いている板の背景画像(全体の設定は 設定 → スキンと配色)。透け具合のスライダーを動かす間は窓が消えて、後ろのスレを見ながら合わせられる
    if (boardUrl != null) {
        val m = p.boardMeta[boardUrl]
        fun set(next: io.github.contentsview08.obb.data.BoardMeta) = p.setBoardMeta(boardUrl, next)
        Box(Modifier.graphicsLayer { alpha = rowsAlpha }) { SheetLabel("この板の背景画像") }
        BackgroundRows(
            p, onNotice,
            m?.bgImage, { set((p.boardMeta[boardUrl] ?: io.github.contentsview08.obb.data.BoardMeta()).copy(bgImage = it)) },
            m?.bgAlpha, { v -> set((p.boardMeta[boardUrl] ?: io.github.contentsview08.obb.data.BoardMeta()).copy(bgAlpha = v)) },
            m?.bgOnList, { v -> set((p.boardMeta[boardUrl] ?: io.github.contentsview08.obb.data.BoardMeta()).copy(bgOnList = v)) },
            boardUrl = boardUrl, showList = false,
        )
    }
}

/** スレ一覧の表示スタイルの「スタイル」のタブに出す、開いている板の背景画像(一覧の透け具合だけ) */
@Composable
private fun ListBackgroundSection(p: Prefs, boardUrl: String, onNotice: (String) -> Unit) {
    val dragging = LocalSizeDrag.current?.active != null
    val a by androidx.compose.animation.core.animateFloatAsState(if (dragging) 0f else 1f, androidx.compose.animation.core.tween(150), label = "listBgLabel")
    val m = p.boardMeta[boardUrl]
    fun cur() = p.boardMeta[boardUrl] ?: io.github.contentsview08.obb.data.BoardMeta()
    Box(Modifier.graphicsLayer { alpha = a }) { SheetLabel("この板の背景画像") }
    BackgroundRows(
        p, onNotice,
        m?.bgImage, { p.setBoardMeta(boardUrl, cur().copy(bgImage = it)) },
        m?.bgAlpha, { v -> p.setBoardMeta(boardUrl, cur().copy(bgAlpha = v)) },
        m?.bgOnList, { v -> p.setBoardMeta(boardUrl, cur().copy(bgOnList = v)) },
        listAlpha = m?.bgListAlpha, onListAlpha = { v -> p.setBoardMeta(boardUrl, cur().copy(bgListAlpha = v)) },
        boardUrl = boardUrl, showThread = false,
    )
}

/** 「スタイル」の切り替えの下: 選んでいる見た目だけの設定(見出しは「〇〇の設定」)。値は見た目ごとに別々に覚える */
@Composable
private fun StyleOptionsSection(p: Prefs) {
    val style = p.postStyle
    val o = p.styleOptions(style)
    fun set(n: io.github.contentsview08.obb.data.StyleOptions) = p.setStyleOptions(style, n)
    SheetLabel("${postStyleName(style)}の設定")
    if (style in io.github.contentsview08.obb.bbs.TREE_STYLES) {
        SheetSwitch("ツリー表示", o.tree) { set(o.copy(tree = it)) }
        if (o.tree) Column(Modifier.padding(horizontal = 16.dp)) {
            val d = io.github.contentsview08.obb.data.TREE_DEPTH_RANGE
            SizeSlider("字下げの深さの上限", o.treeDepth.toFloat(), d.first.toFloat()..d.last.toFloat(), d.last - d.first - 1, "${o.treeDepth}", io.github.contentsview08.obb.data.TREE_DEPTH_DEFAULT.toFloat()) {
                set(o.copy(treeDepth = it.roundToInt().coerceIn(d)))
            }
        }
    } else {
        SheetLabel("返信先の引用")
        ChipRow(io.github.contentsview08.obb.data.QUOTE_MODES, o.quote) { set(o.copy(quote = it)) }
        SheetSwitch("続けて書いたレスをまとめる", o.group) { set(o.copy(group = it)) }
    }
}

@Composable
private fun SheetSwitch(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clickable { onChange(!checked) }.heightIn(min = 44.dp).padding(horizontal = 16.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), color = Palette.textBody, fontSize = 14.sp, lineHeight = 18.sp)
        Spacer(Modifier.width(10.dp))
        androidx.compose.material3.Switch(checked, onChange, colors = accentSwitchColors())
    }
}

@Composable
private fun SheetLabel(t: String) =
    Text(t, Modifier.padding(start = 16.dp, top = 8.dp, bottom = 4.dp), color = Palette.textMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)

/** 配色の丸を並べ、右端まで来たら次の行へ(横にスクロールすると全部が見えない)。丸の中に、その配色の帯・地・差し色を描く(名前だけより、押す前に色が分かる) */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
internal fun SchemeRow(p: Prefs) {
    val current = Palette.scheme.key
    val schemes = allSchemes()
    androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 10.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
        for (s in schemes) {
            val on = s.key == current
            Column(
                Modifier.width(68.dp).clip(RoundedCornerShape(8.dp)).clickable {
                    // スマホのダーク・ライトに合わせているときは、いまの明るさの方の配色を変える(PC 版の pickSchemeNow)
                    if (p.followOsTheme) { if (s.dark == Palette.dark) { if (s.dark) p.darkScheme = s.key else p.lightScheme = s.key } else { p.followOsTheme = false; p.scheme = s.key } }
                    else p.scheme = s.key
                    // 配色を変えたら、もうスキンのままではない(印が残ると、スキンの保存で今のスキンを上書きしてしまう)
                    p.lookThemeKey = ""
                }.padding(vertical = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    Modifier.size(44.dp).border(if (on) 2.5.dp else 0.dp, if (on) Palette.accent else Color.Transparent, CircleShape).padding(4.dp)
                        .clip(CircleShape).background(s.base).border(1.dp, s.border, CircleShape),
                ) {
                    Box(Modifier.fillMaxWidth().height(12.dp).background(s.bar))
                    Box(Modifier.align(Alignment.Center).padding(top = 6.dp).size(width = 18.dp, height = 4.dp).background(s.textMuted.copy(alpha = 0.7f), RoundedCornerShape(2.dp)))
                    Box(Modifier.align(Alignment.BottomCenter).padding(bottom = 6.dp).size(9.dp).background(s.accent, CircleShape))
                }
                Text(
                    s.name, Modifier.padding(top = 2.dp), color = if (on) Palette.textStrong else Palette.textMuted, fontSize = 10.sp, lineHeight = 12.sp,
                    fontWeight = if (on) FontWeight.Bold else null, maxLines = 2, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/** 差し色の丸を並べ、右端まで来たら次の行へ。左端の「テーマ」はテーマの色に戻す */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun AccentRow(p: Prefs) {
    androidx.compose.foundation.layout.FlowRow(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        @Composable fun dot(c: Color, label: String, on: Boolean, onClick: () -> Unit) {
            Column(Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onClick).padding(horizontal = 4.dp, vertical = 2.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(28.dp).background(c, CircleShape).border(if (on) 3.dp else 1.dp, if (on) Palette.textStrong else Palette.border, CircleShape))
                Text(label, Modifier.padding(top = 2.dp), color = if (on) Palette.textStrong else Palette.textMuted, fontSize = 10.sp, lineHeight = 12.sp)
            }
        }
        dot(Palette.scheme.accent, "テーマ", p.accent.isEmpty()) { p.accent = "" }
        for (a in ACCENTS) dot(if (Palette.dark) a.dark else a.light, a.name, p.accent == a.key) { p.accent = a.key }
    }
}

/** レスの見た目の切り替え(選べるもの。専ブラ風・まとめ風は選んでいるときだけ出る) */
@Composable
private fun PostStyleRow(p: Prefs) = ChipRow(pickablePostStyles(p.postStyle), p.postStyle) { p.postStyle = it }

/** 排他の選択はどれもつながった切り替えボタンにそろえる(設定の画面と同じ部品) */
@Composable
private fun ChipRow(options: List<Pair<String, String>>, value: String, onPick: (String) -> Unit) =
    Segmented(options, value, Modifier.padding(horizontal = 16.dp, vertical = 4.dp), onPick)

/**
 * 「文字と余白」の 1 行。名前・スライダー・いまの値を 1 行に詰める。既定と違うときだけ、値の右に元に戻すボタンを出す
 * (幅を取っておき、出し入れでスライダーの幅が変わらないようにする)
 */
@Composable
fun SizeSlider(label: String, value: Float, range: ClosedFloatingPointRange<Float>, steps: Int, text: String, default: Float, onChange: (Float) -> Unit) {
    val sizeDrag = LocalSizeDrag.current
    val source = remember { MutableInteractionSource() }
    val dragged by source.collectIsDraggedAsState()
    val pressed by source.collectIsPressedAsState()
    androidx.compose.runtime.LaunchedEffect(dragged || pressed) {
        if (sizeDrag != null) { if (dragged || pressed) sizeDrag.active = label else if (sizeDrag.active == label) sizeDrag.active = null }
    }
    // ほかのスライダーを動かしている間は、この行を隠す
    val hidden = sizeDrag?.active != null && sizeDrag.active != label
    val a by androidx.compose.animation.core.animateFloatAsState(if (hidden) 0f else 1f, androidx.compose.animation.core.tween(150), label = "row")
    Row(Modifier.fillMaxWidth().height(40.dp).graphicsLayer { alpha = a }, verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.width(112.dp), color = Palette.textBody, fontSize = 13.sp, lineHeight = 15.sp, maxLines = 2)
        Slider(
            value, onChange, Modifier.weight(1f), valueRange = range, steps = steps, interactionSource = source,
            // 目盛りの点は細かすぎて読めず、うるさいだけなので描かない
            colors = SliderDefaults.colors(thumbColor = Palette.accent, activeTrackColor = Palette.accent, activeTickColor = Color.Transparent, inactiveTickColor = Color.Transparent),
        )
        Text(text, Modifier.widthIn(min = 38.dp), color = Palette.accent, fontSize = 13.sp, textAlign = TextAlign.End, maxLines = 1)
        val canReset = value != default
        Box(
            Modifier.size(30.dp).clip(CircleShape).then(if (canReset) Modifier.clickable { onChange(default) } else Modifier),
            contentAlignment = Alignment.Center,
        ) { if (canReset) Icon(Icons.Filled.Refresh, "元に戻す", tint = Palette.textMuted, modifier = Modifier.size(18.dp)) }
    }
}

/** 文字の大きさのスライダー。base は倍率 1 のときの大きさ */
@Composable
fun FontSizeSlider(label: String, scale: Float, base: Int, onChange: (Float) -> Unit) {
    SizeSlider(label, scale * base, FONT_MIN.toFloat()..FONT_MAX.toFloat(), FONT_MAX - FONT_MIN - 1, "${fontSizeOf(scale, base)}", base.toFloat()) { onChange(scaleOf(it.roundToInt(), base)) }
}

/** 基本の文字と、ヘッダー・フッターの高さと文字 */
@Composable
fun BarSliders(p: Prefs) {
    SizeSlider("ヘッダーの高さ", p.headerHeight.toFloat(), 32f..120f, 0, "${p.headerHeight}", io.github.contentsview08.obb.data.HEADER_PX.toFloat()) { p.headerHeight = it.toInt() }
    SizeSlider("フッターの高さ", p.footerHeight.toFloat(), 32f..110f, 0, "${p.footerHeight}", io.github.contentsview08.obb.data.FOOTER_PX.toFloat()) { p.footerHeight = it.toInt() }
    SizeSlider("基本の文字", p.fontScale, 0.6f..1.6f, 19, "${percent(p.fontScale)}%", 1f) { p.fontScale = snapTo(it, 20) }
}

/** いま動かしているスライダーの名前。動かしている間は、ほかの行と面を透かす */
class SizeDrag { var active by mutableStateOf<String?>(null) }
val LocalSizeDrag = androidx.compose.runtime.compositionLocalOf<SizeDrag?> { null }
