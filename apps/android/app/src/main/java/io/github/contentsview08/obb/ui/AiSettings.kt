package io.github.contentsview08.obb.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.data.Ai
import kotlinx.coroutines.launch

/**
 * 設定 → AI(PC 版の設定 → AI と同じ考え方。data/Ai.kt)。接続先・送り先(PC の Ollama・そのほか)・鍵・モデルを決め、つながるか試す。
 * 鍵は Android Keystore で包んで別の所に置き、画面には「あるか」だけ出す
 */
@Composable
fun AiPage(vm: AppViewModel) {
    val p = vm.prefs
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val provider = Ai.providerOf(p.aiProvider)
    val usesKey = provider.needsKey || provider.id == "custom"
    var hasKey by remember(provider.id) { mutableStateOf(Ai.Keys.exists(context, provider.id)) }
    var models by remember(provider.id) { mutableStateOf<List<String>?>(null) }
    var modelsError by remember(provider.id) { mutableStateOf<String?>(null) }
    var testing by remember { mutableStateOf(false) }
    var testResult by remember(provider.id) { mutableStateOf<Pair<Boolean, String>?>(null) }
    // 選べるモデルの一覧(鍵の要る接続先は、鍵があるときだけ取る)
    suspend fun loadModels() {
        modelsError = null
        val t = Ai.targetOf(p)
        if (t.baseUrl.isEmpty() || (provider.needsKey && !hasKey)) { models = null; return }
        models = runCatching { Ai.models(context, t) }.onFailure { modelsError = it.message }.getOrNull()
    }
    LaunchedEffect(provider.id, hasKey, p.aiOllamaUrl, p.aiCustomUrl) { loadModels() }

    PageLead("見た目のおまかせ(クイックセットアップ)などで使う AI を決めます。外部のサービスは自分の鍵を入れたときだけ使います。PC の Ollama は、同じ Wi-Fi の PC で動かしているものにつなぎます")
    Group("接続先") {
        ChoiceRow("接続先", provider.id, Ai.PROVIDERS.map { it.id to it.name }) { p.aiProvider = it }
        Text(provider.note, Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Palette.textMuted, fontSize = 12.sp, lineHeight = 17.sp)
        if (provider.id == "ollama") AiTextRow("送り先", p.aiOllamaUrl, "http://192.168.0.10:11434/v1") { p.aiOllamaUrl = it.trim() }
        if (provider.id == "custom") AiTextRow("送り先", p.aiCustomUrl, "https://…/v1") { p.aiCustomUrl = it.trim() }
        if (usesKey) {
            AiTextRow(if (provider.id == "custom") "鍵(要るときだけ)" else "鍵", if (hasKey) "保存してあります" else "", "まだありません", secret = true, clearLabel = if (hasKey) "消す" else null, onClear = {
                Ai.Keys.clear(context, provider.id); hasKey = false
            }) {
                Ai.Keys.save(context, provider.id, it); hasKey = it.isNotBlank()
            }
            provider.keyPage?.let { page ->
                Text("鍵を取るページを開く", Modifier.clickable { openExternal(context, page, false) }.padding(horizontal = 16.dp, vertical = 10.dp), color = Palette.accent, fontSize = 14.sp)
            }
        }
    }
    Group("モデル") {
        val cur = p.aiModel(provider.id)
        val list = models
        if (list != null && list.isNotEmpty()) ChoiceRow("モデル", cur, (if (cur in list || cur.isEmpty()) emptyList() else listOf(cur to cur)) + list.map { it to it }) { p.setAiModel(provider.id, it) }
        else AiTextRow("モデル", cur, "モデルの名前") { p.setAiModel(provider.id, it.trim()) }
        modelsError?.let { Text(it, Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Palette.heatVeryHot, fontSize = 12.sp) }
        Text("一覧を取り直す", Modifier.clickable { scope.launch { loadModels() } }.padding(horizontal = 16.dp, vertical = 10.dp), color = Palette.accent, fontSize = 14.sp)
    }
    Group {
        Row(Modifier.fillMaxWidth().clickable(enabled = !testing) {
            testing = true
            testResult = null
            scope.launch {
                val started = System.currentTimeMillis()
                testResult = runCatching { Ai.chat(context, Ai.targetOf(p), null, "動作の確かめです。「つながりました」とだけ日本語で返してください。", maxTokens = 64, temperature = 0.0) }
                    .fold({ true to "返事: ${it.trim().ifEmpty { "(空の返事)" }}(${"%.1f".format((System.currentTimeMillis() - started) / 1000.0)} 秒)" }, { false to (it.message ?: "失敗しました") })
                testing = false
            }
        }.heightIn(min = 52.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(if (testing) "聞いています…" else "つながるか試す", color = Palette.accent, fontSize = 15.sp, fontWeight = FontWeight.Medium)
        }
        testResult?.let { (ok, text) -> Text(text, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), color = if (ok) Palette.textStrong else Palette.heatVeryHot, fontSize = 13.sp) }
    }
    Group("AI を使う機能") {
        // 見た目のおまかせ: クイックセットアップの最初の段(AI が使える形のときだけ出る)
        Row(Modifier.fillMaxWidth().clickable(enabled = aiReady(context, p)) { vm.openSetup() }.heightIn(min = 52.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("見た目をおまかせで決める", color = if (aiReady(context, p)) Palette.textStrong else Palette.textMuted, fontSize = 15.sp)
                Text(if (aiReady(context, p)) "クイックセットアップの最初の段で、好みを言葉で伝えます" else "接続先・鍵・モデルを決めると使えます", color = Palette.textMuted, fontSize = 12.sp)
            }
        }
    }
}

/** 文字の行(押すと小さな窓で打つ)。secret なら伏せて打ち、行には value(「保存してあります」など)を出す */
@Composable
private fun AiTextRow(label: String, value: String, placeholder: String, secret: Boolean = false, clearLabel: String? = null, onClear: () -> Unit = {}, onSave: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().clickable { open = true }.heightIn(min = 52.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), color = Palette.textStrong, fontSize = 15.sp)
        Text(value.ifEmpty { placeholder }, Modifier.padding(start = 12.dp).widthIn(max = 200.dp), color = if (value.isEmpty()) Palette.textMuted else Palette.accent, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    if (open) {
        var text by remember { mutableStateOf(if (secret) "" else value) }
        AlertDialog(
            onDismissRequest = { open = false },
            title = { Text(label, fontSize = 18.sp) },
            text = {
                Column {
                    OutlinedTextField(
                        text, { text = it }, Modifier.fillMaxWidth(), singleLine = true, placeholder = { Text(if (secret) "鍵を貼る" else placeholder) },
                        visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
                    )
                    if (secret) Text("鍵はこの端末の中で包んで置き、設定の書き出し・同期には入れません", Modifier.padding(top = 8.dp), color = Palette.textMuted, fontSize = 12.sp)
                }
            },
            confirmButton = { TextButton(enabled = !secret || text.isNotBlank(), onClick = { onSave(text); open = false }) { Text("決める") } },
            dismissButton = {
                Row {
                    if (clearLabel != null) TextButton(onClick = { onClear(); open = false }) { Text(clearLabel, color = Palette.heatVeryHot) }
                    TextButton(onClick = { open = false }) { Text("やめる") }
                }
            },
        )
    }
}
