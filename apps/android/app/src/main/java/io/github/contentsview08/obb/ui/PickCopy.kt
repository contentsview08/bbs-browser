package io.github.contentsview08.obb.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * レスの「選んでコピー」: ヘッダー(番号・名前・日時・ID)と本文を別々の欄に出し、それぞれの中で文字を選べる(Android の標準の選択)。
 * 欄の上のコピーボタンは、選んでいればその部分、選んでいなければ欄の中身を全部コピーする。本文が長ければ欄の中でスクロールする
 */
@Composable
fun PickCopyPanel(header: String, body: String, onCopyHeader: (String) -> Unit, onCopyBody: (String) -> Unit, onDismiss: () -> Unit) {
    CenterPanel("選んでコピー", onDismiss) {
        PickField("ヘッダー", header, maxHeight = 120, onCopy = onCopyHeader)
        Spacer(Modifier.size(4.dp))
        PickField("本文", body, maxHeight = 360, onCopy = onCopyBody)
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = androidx.compose.foundation.layout.Arrangement.End) {
            TextButton(onClick = onDismiss) { Text("閉じる", color = Palette.textMuted) }
        }
    }
}

/** 選べる 1 つの欄と、その上のコピーボタン */
@Composable
private fun PickField(label: String, text: String, maxHeight: Int, onCopy: (String) -> Unit) {
    // 読むだけの欄(書き換えは受けない)。選んだ範囲だけを覚える
    var value by remember(text) { mutableStateOf(TextFieldValue(text)) }
    val sel = value.selection
    val picked = if (sel.collapsed) "" else text.substring(minOf(sel.min, text.length), minOf(sel.max, text.length))
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), color = Palette.textMuted, fontSize = 12.sp)
            TextButton(onClick = { onCopy(picked.ifEmpty { text }) }) {
                Icon(Icons.Filled.ContentCopy, null, tint = Palette.accent, modifier = Modifier.size(16.dp))
                Spacer(Modifier.size(6.dp))
                Text(if (picked.isEmpty()) "${label}をコピー" else "選んだ所をコピー", color = Palette.accent, fontSize = 13.sp)
            }
        }
        OutlinedTextField(
            value,
            // 選び直しだけを受け、文字は変えない
            onValueChange = { v -> value = TextFieldValue(text, TextRange(v.selection.start.coerceIn(0, text.length), v.selection.end.coerceIn(0, text.length))) },
            readOnly = true,
            textStyle = TextStyle(color = Palette.textBody, fontSize = 14.sp, lineHeight = 20.sp),
            colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Palette.accent, unfocusedBorderColor = Palette.border, cursorColor = Palette.accent),
            modifier = Modifier.fillMaxWidth().heightIn(max = maxHeight.dp),
        )
    }
}
