package io.github.contentsview08.obb.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Undo
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.data.Ai
import io.github.contentsview08.obb.data.AiStyle
import io.github.contentsview08.obb.data.Prefs
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 見た目のおまかせのやり取り(クイックセットアップを開いている間持つ。段を移っても消えない) */
class AiStyleSession(p: Prefs) {
    var input by mutableStateOf("")
    var busy by mutableStateOf(false)
    var startedAt by mutableLongStateOf(0L)
    var error by mutableStateOf<String?>(null)
    var message by mutableStateOf<String?>(null)
    val suggestions = mutableStateListOf<String>()
    /** これまでに当てた変更(新しいものが下)。1 つずつ戻せる */
    val applied = mutableStateListOf<AiStyle.Change>()
    /** これまでのやり取り(頼み → 答えの説明)。続けて直すときに AI に渡す */
    val history = ArrayList<Pair<String, String>>()
    /** 開いたときの値(全部元に戻す) */
    val snapshot: Map<String, Any> = AiStyle.ITEMS.associate { it.key to it.get(p) }
}

/** AI の接続が使える形か(接続先とモデルが決まっていて、鍵の要るものは鍵がある) */
fun aiReady(context: android.content.Context, p: Prefs): Boolean {
    val t = Ai.targetOf(p)
    return t.baseUrl.isNotEmpty() && t.model.isNotEmpty() && (!t.provider.needsKey || Ai.Keys.exists(context, t.provider.id))
}

/**
 * クイックセットアップの「おまかせ」の段。好みを言葉で言うと、AI が変える設定を決めて、その場で当てる(上の見本が変わる)。
 * 当てた変更は一覧にして 1 つずつ戻せる。「こういう手もある」の頼みを押すと、続けて直す
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AiStyleStep(vm: AppViewModel, s: AiStyleSession) {
    val p = vm.prefs
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    fun ask(text: String) {
        val req = text.trim()
        if (req.isEmpty() || s.busy) return
        s.busy = true
        s.error = null
        s.startedAt = System.currentTimeMillis()
        scope.launch {
            runCatching { Ai.chat(context, Ai.targetOf(p), AiStyle.SYSTEM, AiStyle.prompt(p, req, s.history), maxTokens = 600, temperature = 0.3, json = true) }
                .onSuccess { reply ->
                    val a = AiStyle.parse(p, reply)
                    for (c in a.changes) { AiStyle.apply(p, c); s.applied += c }
                    s.message = a.message.ifEmpty { if (a.changes.isEmpty()) "変える所が見つかりませんでした。言い方を変えて試してください" else "変えました" }
                    s.suggestions.clear(); s.suggestions += a.suggestions
                    s.history += req to (s.message ?: "")
                    s.input = ""
                }
                .onFailure { s.error = it.message ?: "うまくいきませんでした" }
            s.busy = false
        }
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        Text("好みを言葉で伝えると、AI が配色・レスの見た目・文字の大きさなどを決めます。上の見本がその場で変わります。あとの段で細かく選び直せます", color = Palette.textMuted, fontSize = 13.sp, lineHeight = 19.sp)
        // 入力欄
        Row(
            Modifier.padding(top = 12.dp).fillMaxWidth().heightIn(min = 50.dp).clip(RoundedCornerShape(25.dp)).background(Palette.surface2).padding(start = 16.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Filled.AutoAwesome, null, tint = Palette.accent, modifier = Modifier.size(20.dp))
            Box(Modifier.weight(1f).padding(horizontal = 10.dp, vertical = 12.dp)) {
                if (s.input.isEmpty()) Text("例: 暗めで目が疲れない感じ。文字は大きめ", color = Palette.textMuted, fontSize = 15.sp)
                BasicTextField(
                    s.input, { s.input = it }, Modifier.fillMaxWidth(), textStyle = TextStyle(color = Palette.textStrong, fontSize = 15.sp), cursorBrush = SolidColor(Palette.accent),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send), keyboardActions = KeyboardActions(onSend = { ask(s.input) }),
                )
            }
            Box(Modifier.size(38.dp).clip(CircleShape).background(if (s.input.isNotBlank() && !s.busy) Palette.accent else Palette.surface3).clickable(enabled = s.input.isNotBlank() && !s.busy) { ask(s.input) }, contentAlignment = Alignment.Center) {
                Icon(Icons.AutoMirrored.Filled.Send, "頼む", tint = if (s.input.isNotBlank() && !s.busy) Palette.accentText else Palette.textMuted, modifier = Modifier.size(18.dp))
            }
        }
        // 待っている間は経過の秒数
        if (s.busy) {
            var now by androidx.compose.runtime.remember { mutableLongStateOf(System.currentTimeMillis()) }
            LaunchedEffect(Unit) { while (true) { delay(500); now = System.currentTimeMillis() } }
            Text("考えています… ${(now - s.startedAt) / 1000} 秒", Modifier.padding(top = 10.dp), color = Palette.textMuted, fontSize = 13.sp)
        }
        s.error?.let { Text(it, Modifier.padding(top = 10.dp), color = Palette.heatVeryHot, fontSize = 13.sp) }
        s.message?.let { if (!s.busy) Text(it, Modifier.padding(top = 12.dp), color = Palette.textStrong, fontSize = 14.sp, lineHeight = 20.sp) }
        // こういう手もある(押すと、その頼みで続けて直す)
        val chips = s.suggestions.ifEmpty { if (s.applied.isEmpty()) listOf("暗めで目が疲れない感じ", "昔の 2ch っぽく", "LINE みたいにやわらかく", "文字を大きく読みやすく") else emptyList() }
        if (chips.isNotEmpty() && !s.busy) FlowRow(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (c in chips) Text(
                c,
                Modifier.clip(RoundedCornerShape(16.dp)).border(1.dp, Palette.border, RoundedCornerShape(16.dp)).clickable { ask(c) }.padding(horizontal = 12.dp, vertical = 7.dp),
                color = Palette.textBody, fontSize = 13.sp,
            )
        }
        // 当てた変更(1 つずつ戻せる)
        if (s.applied.isNotEmpty()) {
            Row(Modifier.padding(top = 18.dp, bottom = 4.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text("変えたところ", Modifier.weight(1f), color = Palette.textMuted, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Text("全部元に戻す", Modifier.clip(RoundedCornerShape(6.dp)).clickable {
                    for (item in AiStyle.ITEMS) s.snapshot[item.key]?.let { v -> item.set(p, v) }
                    s.applied.clear(); s.message = "元に戻しました"; s.suggestions.clear(); s.history.clear()
                }.padding(horizontal = 8.dp, vertical = 4.dp), color = Palette.accent, fontSize = 13.sp)
            }
            for (c in s.applied.toList().asReversed()) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(c.label, color = Palette.textStrong, fontSize = 14.sp)
                    Text("${AiStyle.show(p, c.key, c.before)} → ${AiStyle.show(p, c.key, c.after)}", color = Palette.textMuted, fontSize = 12.sp)
                }
                Box(Modifier.size(36.dp).clip(CircleShape).clickable { AiStyle.revert(p, c); s.applied.remove(c) }, contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.Undo, "戻す", tint = Palette.textMuted, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}
