package io.github.contentsview08.obb.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.CheckBoxOutlineBlank
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.bbs.Board

/** フォルダの名前の長さの上限(PC 版の FOLDER_NAME_MAX と同じ) */
const val FOLDER_NAME_MAX = 40

/**
 * 板を入れるフォルダを選ぶ(PC 版の FolderPickDialog と同じ)。お気に入りもフォルダの 1 つとして並べ、押すとすぐ入れる・出す。
 * 下の欄で新しいフォルダを作って、この板を入れられる
 */
@Composable
fun FolderPickPanel(vm: AppViewModel, board: Board, onDismiss: () -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    val label = vm.prefs.boardMeta[board.url]?.alias ?: board.name
    CenterPanel("「$label」を入れるフォルダ", onDismiss) {
        vm.folderPickNotice?.let { Text("$it。ほかのフォルダにも入れるなら選んでください", Modifier.padding(horizontal = 16.dp, vertical = 4.dp), color = Palette.accent, fontSize = 13.sp) }
        Column(Modifier.fillMaxWidth().heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
            val fav = vm.isFavorite(board)
            // 入れた先を、次の ☆ の入れ先として覚える(Chrome のブックマークと同じ)
            PickRow(Icons.Filled.Star, "お気に入り", fav) { if (!fav) vm.prefs.defaultBoardFolder = "fav"; vm.setFavorite(board, !fav) }
            for (f in vm.folders) {
                // 同じ板かは ☆ と同じく favoriteKey で(http と https、5ch.net と 5ch.io を同じとみなす)
                val on = f.boards.any { io.github.contentsview08.obb.data.favoriteKey(it.url) == io.github.contentsview08.obb.data.favoriteKey(board.url) }
                PickRow(Icons.Filled.Folder, f.name, on) { if (!on) vm.prefs.defaultBoardFolder = f.id; vm.setInFolder(f.id, board, !on) }
            }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                name, { name = it.take(FOLDER_NAME_MAX) }, Modifier.weight(1f), singleLine = true,
                placeholder = { Text("新しいフォルダの名前") },
            )
            TextButton(enabled = name.isNotBlank(), onClick = { vm.createFolder(name.trim(), board, remember = true); name = "" }) { Text("作って入れる", color = Palette.accent) }
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.End) {
            TextButton(onClick = onDismiss) { Text("閉じる", color = Palette.textMuted) }
        }
    }
}

@Composable
private fun PickRow(icon: ImageVector, label: String, on: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 48.dp).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(if (on) Icons.Filled.CheckBox else Icons.Filled.CheckBoxOutlineBlank, null, tint = if (on) Palette.accent else Palette.textMuted, modifier = Modifier.size(22.dp))
        Icon(icon, null, tint = if (icon == Icons.Filled.Star) Palette.markFav else Palette.textMuted, modifier = Modifier.size(20.dp))
        Text(label, Modifier.weight(1f), color = Palette.textStrong, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** フォルダを作る・名前を変える */
@Composable
fun FolderNameDialog(title: String, initial: String, confirm: String, onSubmit: (String) -> Unit, onDismiss: () -> Unit) {
    var name by rememberSaveable { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { OutlinedTextField(name, { name = it.take(FOLDER_NAME_MAX) }, singleLine = true, placeholder = { Text("フォルダの名前") }) },
        confirmButton = { TextButton(enabled = name.isNotBlank(), onClick = { onSubmit(name.trim()); onDismiss() }) { Text(confirm) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("やめる") } },
    )
}

/** フォルダを消す確かめ */
@Composable
fun FolderDeleteDialog(name: String, onDelete: () -> Unit, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("フォルダを消す") },
        text = { Text("フォルダ「$name」を消します。中の板は、お気に入りやほかのフォルダからは消えません。") },
        confirmButton = { TextButton(onClick = { onDelete(); onDismiss() }) { Text("消す", color = Palette.markDanger) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("やめる") } },
    )
}
