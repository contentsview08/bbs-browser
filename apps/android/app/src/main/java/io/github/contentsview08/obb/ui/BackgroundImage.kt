package io.github.contentsview08.obb.ui

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Image
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.data.Prefs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/**
 * 背景画像(PC 版の「背景画像と透かし」のスマホ版)。
 * - 全体の設定(Prefs.bgImage・bgPanelAlpha・bgOnList)の上に、板ごとの設定(BoardMeta.bgImage・bgAlpha・bgOnList)を重ねる。
 *   板の bgImage が "none" なら、その板だけ背景を出さない
 * - 画像は filesDir/bg にコピーして持つ(選んだファイルが消えても困らないように)。スキン・同期には入れない(端末の中のファイルなので)
 * - 出し方: 画面の地(Palette.base / LINE 風の空色)の上に画像を重ね、その上に地の色を「透け具合」の分だけ敷く(値は 1 つ)。
 *   ヘッダー・フッターは透かさない。LINE 風の吹き出しはそのまま(不透明)なので、吹き出しの裏に画像が見える
 */
class BgSpec(val path: String, val panelAlpha: Float)

/** いま出している背景(なければ null)。スレ表示・スレ一覧の地を透明にするかの判断に */
val LocalBackground = compositionLocalOf<BgSpec?> { null }
/** 面の不透明度。背景画像がないときは 1 */
val LocalPanelAlpha = compositionLocalOf { 1f }
/** 帯(ヘッダー・フッター)の不透明度。本人の方針で帯は透かさない(いつも 1。将来透かすならここだけ) */
val LocalBarAlpha = compositionLocalOf { 1f }

/** 板の bgImage に入れると「この板では背景を出さない」 */
const val BG_NONE = "none"

/** この画面(板・スレ一覧かどうか)に出す背景。なければ null */
fun Prefs.backgroundFor(boardUrl: String?, list: Boolean): BgSpec? {
    val m = boardUrl?.let { boardMeta[it] }
    val path = m?.bgImage ?: bgImage.ifEmpty { null } ?: return null
    if (path == BG_NONE) return null
    if (list && !(m?.bgOnList ?: bgOnList)) return null
    if (!File(path).exists()) return null
    return BgSpec(path, if (list) m?.bgListAlpha ?: bgListAlpha else m?.bgAlpha ?: bgPanelAlpha)
}

object BackgroundStore {
    private fun dir(context: Context) = File(context.filesDir, "bg").apply { mkdirs() }

    /** 選んだ画像を写して、置き場のパスを返す。読めなければ null。key は全体なら "global"、板なら板 URL のハッシュ */
    fun import(context: Context, uri: Uri, key: String): String? {
        val f = File(dir(context), "$key-${System.currentTimeMillis()}")
        return try {
            context.contentResolver.openInputStream(uri)?.use { input -> f.outputStream().use { input.copyTo(it) } } ?: return null
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(f.path, o)
            if (o.outWidth <= 0 || o.outHeight <= 0) { f.delete(); return null }
            // 同じ鍵の前の画像は消す
            dir(context).listFiles()?.filter { it.name.startsWith("$key-") && it != f }?.forEach { it.delete() }
            f.path
        } catch (_: Exception) {
            f.delete(); null
        }
    }

    fun delete(path: String?) { if (path != null && path != BG_NONE) runCatching { File(path).delete() } }

    fun keyOf(boardUrl: String) = "board-" + boardUrl.hashCode().toUInt().toString(16)

    /** 画像を読む(長い辺が max 以下になるよう間引く) */
    fun decode(path: String, max: Int): ImageBitmap? = runCatching {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, o)
        var sample = 1
        while (maxOf(o.outWidth, o.outHeight) / sample > max) sample *= 2
        BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
    }.getOrNull()
}

/** 背景の画像を別のスレッドで読む(読み終わるまで null) */
@Composable
fun rememberBackgroundBitmap(path: String?, max: Int = 2048): ImageBitmap? {
    val state by produceState<ImageBitmap?>(null, path, max) {
        value = if (path == null || path == BG_NONE) null else withContext(Dispatchers.IO) { BackgroundStore.decode(path, max) }
    }
    return state
}

/**
 * 画面の下に背景を敷き、帯と面の透け具合を中に伝える。背景がなければ中身をそのまま出す。
 * wash は画像の上に敷く地の色(スレ表示は Palette.threadBg、スレ一覧は Palette.base)
 */
@Composable
fun WithBackground(spec: BgSpec?, wash: Color, content: @Composable () -> Unit) {
    if (spec == null) { content(); return }
    val bmp = rememberBackgroundBitmap(spec.path)
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().background(wash))
        if (bmp != null) Image(bmp, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        Box(Modifier.fillMaxSize().background(wash.copy(alpha = spec.panelAlpha)))
        CompositionLocalProvider(LocalBackground provides spec, LocalPanelAlpha provides spec.panelAlpha, LocalBarAlpha provides 1f) { content() }
    }
}

/**
 * 設定の「背景画像」の行(全体の設定・板ごとの設定・表示スタイルの窓の「細かい表示」で共通)。
 * 画像を選ぶ・外す、透け具合(1 本。SizeSlider なので、動かしている間はほかの行が消えて後ろの画面を見ながら合わせられる)、スレ一覧にも出すか。
 * board なら「全体に合わせる / この板では出さない / 画像を選ぶ」の 3 択になり、透け具合・一覧の値は null = 全体に合わせる
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BackgroundRows(
    prefs: Prefs, notice: (String) -> Unit,
    path: String?, onPath: (String?) -> Unit,
    alpha: Float?, onAlpha: (Float?) -> Unit,
    onList: Boolean?, onOnList: (Boolean?) -> Unit,
    listAlpha: Float? = null, onListAlpha: (Float?) -> Unit = {},
    boardUrl: String? = null,
    /** 出すスライダー(スレ表示から開いたらスレ表示の分だけ、スレ一覧からなら一覧の分だけ) */
    showThread: Boolean = true, showList: Boolean = true,
) {
    val context = LocalContext.current
    val key = boardUrl?.let { BackgroundStore.keyOf(it) } ?: "global"
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        // 写して確かめるのは裏のスレッドで(大きな画像やクラウドのファイルで、画面が固まらないように)
        scope.launch {
            val p = withContext(Dispatchers.IO) { BackgroundStore.import(context, uri, key) }
            if (p == null) notice("画像として読めませんでした") else { if (path != p) BackgroundStore.delete(path); onPath(p) }
        }
    }
    val board = boardUrl != null
    val shown = path?.takeIf { it != BG_NONE }
    val thumb = rememberBackgroundBitmap(shown, 256)
    // 透け具合のスライダーを動かしている間は、ほかの行を消す(表示スタイルの窓の文字と余白と同じ)
    val dragging = LocalSizeDrag.current?.active != null
    val rowAlpha by androidx.compose.animation.core.animateFloatAsState(if (dragging) 0f else 1f, androidx.compose.animation.core.tween(150), label = "bgRows")
    Column(Modifier.fillMaxWidth().alpha(rowAlpha)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.size(64.dp, 48.dp).clip(RoundedCornerShape(6.dp)).background(Palette.surface2).border(1.dp, Palette.border, RoundedCornerShape(6.dp)), contentAlignment = Alignment.Center) {
                if (thumb != null) Image(thumb, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                else Icon(Icons.Filled.Image, null, tint = Palette.textMuted)
            }
            Column(Modifier.weight(1f)) {
                Text(
                    when {
                        path == BG_NONE -> "この板では出さない"
                        shown != null -> if (board) "この板だけの画像" else "画像あり"
                        board -> if (prefs.bgImage.isEmpty()) "全体の設定に合わせる(なし)" else "全体の設定に合わせる"
                        else -> "なし"
                    },
                    color = Palette.textStrong, fontSize = 14.sp,
                )
                // 板の設定の窓は狭いので、ボタンは折り返す
                androidx.compose.foundation.layout.FlowRow {
                    TextButton(onClick = { pick.launch(arrayOf("image/*")) }) { Text(if (shown != null) "変える" else "画像を選ぶ", color = Palette.accent, fontSize = 13.sp) }
                    if (shown != null || path == BG_NONE) TextButton(onClick = { BackgroundStore.delete(path); onPath(null); onAlpha(null); onOnList(null) }) { Text(if (board) "全体に合わせる" else "外す", color = Palette.textMuted, fontSize = 13.sp) }
                    if (board && path != BG_NONE) TextButton(onClick = { BackgroundStore.delete(path); onPath(BG_NONE) }) { Text("この板では出さない", color = Palette.textMuted, fontSize = 13.sp) }
                }
            }
        }
    }
    if (shown == null) return
    // 透け具合: 0% = 画像が見えない(面が不透明)、100% = 面を敷かない(LINE 風なら吹き出しが画像の上に載る)。値は面の不透明度で持つ。スレ表示とスレ一覧で別
    val listOn = onList ?: prefs.bgOnList
    Column(Modifier.padding(horizontal = 16.dp)) {
        if (showThread) {
            val pct = ((1f - (alpha ?: prefs.bgPanelAlpha)) * 100).toInt().toFloat()
            SizeSlider(if (showList) "透け具合(スレ表示)" else "透け具合", pct, 0f..100f, 19, "${pct.toInt()}%", 40f) { onAlpha(1f - (it / 5).toInt() * 5 / 100f) }
        }
        // 一覧の分は、スレ一覧から開いたとき(showThread = false)はいつも出す。動かしたら一覧に出す
        if (showList && (listOn || !showThread)) {
            val pct = ((1f - (listAlpha ?: prefs.bgListAlpha)) * 100).toInt().toFloat()
            SizeSlider(if (showThread) "透け具合(スレ一覧)" else "透け具合", pct, 0f..100f, 19, "${pct.toInt()}%", 40f) { onListAlpha(1f - (it / 5).toInt() * 5 / 100f); if (!listOn) onOnList(true) }
        }
    }
    Column(Modifier.fillMaxWidth().alpha(rowAlpha)) {
        if (board && (alpha != null || listAlpha != null)) TextButton(onClick = { onAlpha(null); onListAlpha(null) }, Modifier.padding(start = 8.dp)) { Text("透け具合を全体に合わせる", color = Palette.textMuted, fontSize = 12.sp) }
        SwitchRow("スレ一覧にも出す", listOn) { onOnList(it) }
        if (board && onList != null) TextButton(onClick = { onOnList(null) }, Modifier.padding(start = 8.dp)) { Text("一覧の出し方を全体に合わせる", color = Palette.textMuted, fontSize = 12.sp) }
        Text(
            "LINE 風では吹き出しはそのままで、吹き出しの裏に画像が見えます",
            Modifier.padding(start = 16.dp, end = 16.dp, bottom = 8.dp), color = Palette.textMuted, fontSize = 12.sp,
        )
    }
}
