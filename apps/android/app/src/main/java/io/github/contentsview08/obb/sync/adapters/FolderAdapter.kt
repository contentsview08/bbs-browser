package io.github.contentsview08.obb.sync.adapters

import io.github.contentsview08.obb.sync.Hlc
import io.github.contentsview08.obb.sync.ORDERED_COMPARATOR
import io.github.contentsview08.obb.sync.Ordered
import io.github.contentsview08.obb.sync.SyncPayload
import io.github.contentsview08.obb.sync.body
import io.github.contentsview08.obb.sync.checkPayload
import io.github.contentsview08.obb.sync.engine.RecordRefs
import io.github.contentsview08.obb.sync.engine.SqlStatement
import io.github.contentsview08.obb.sync.engine.StoredRecord
import io.github.contentsview08.obb.sync.engine.SyncOpRow
import io.github.contentsview08.obb.sync.engine.SyncSql
import io.github.contentsview08.obb.sync.engine.SyncTables
import io.github.contentsview08.obb.sync.isOrderKey
import io.github.contentsview08.obb.sync.makeTombstone
import io.github.contentsview08.obb.sync.normalizeBoardUrl
import io.github.contentsview08.obb.sync.orderKeyBetween
import io.github.contentsview08.obb.sync.parseStrictJson
import io.github.contentsview08.obb.sync.recordId
import io.github.contentsview08.obb.sync.updateRecord

// 板のフォルダ(お気に入り板のほかに自分で作る板のまとめ)。ID は folder:::<フォルダの id> と folder_board:<板>::<フォルダの id>。
// 並び順のキーはレコードの本文(key)に持つ。名前の変更と並べ替えが 2 台で同時に起きると、片方が負けることがある(docs/sync-client.md)。
// PC 版の adapters/folder.ts の写し

const val FOLDER_KIND = "folder"
const val FOLDER_BOARD_KIND = "folder_board"
const val FOLDER_CREATE = "folder_create"
const val FOLDER_RENAME = "folder_rename"
const val FOLDER_REMOVE = "folder_remove"
const val FOLDER_ORDER = "folder_order"
const val FOLDER_BOARD_ADD = "folder_board_add"
const val FOLDER_BOARD_REMOVE = "folder_board_remove"
const val FOLDER_BOARD_ORDER = "folder_board_order"
const val AREA_FOLDERS = "folders"
private const val NAME_MAX = 256
private const val SEED_PRIORITY = 1L
private const val SEED_WALL = 1L

private fun folderTarget(ctx: AdapterContext, id: String) = OpTarget(recordId(ctx.keys.kId, FOLDER_KIND, null, "", id), RecordRefs(detail = id))

private fun boardTarget(ctx: AdapterContext, id: String, url: String): OpTarget? {
    val board = normalizeBoardUrl(url) ?: return null
    return OpTarget(recordId(ctx.keys.kId, FOLDER_BOARD_KIND, url, "", id), RecordRefs(board = board, detail = id))
}

private fun folderBody(id: String, name: String): Map<String, Any?> = mapOf("folder_id" to id, "name" to name.take(NAME_MAX))

private fun boardBody(id: String, url: String, name: String): Map<String, Any?> = buildMap {
    put("folder_id", id)
    put("board_url", url)
    if (name.isNotEmpty()) put("board_name", name.take(NAME_MAX))
}

private fun tombstoneOf(existing: SyncPayload?, kind: String, stamp: String, ctx: AdapterContext) =
    makeTombstone(existing ?: mapOf("kind" to kind, "hlc" to stamp, "device_id" to ctx.deviceId), stamp, ctx.deviceId)

private fun isLive(p: SyncPayload?) = p != null && p["deleted"] != true

/** 並びの中の 1 件。folder は item = フォルダの id、folder_board は item = 正規化した板 URL */
internal class FolderKeyed(val recordId: String, val folder: String, val item: String, val key: String?)

private fun maxKey(keys: List<FolderKeyed>): String? = keys.mapNotNull { it.key }.maxOrNull()

private class OpArgs(val id: String, val url: String? = null, val ids: List<String>? = null, val urls: List<String>? = null)

private fun argsOf(op: SyncOpRow): OpArgs? = try {
    val a = parseStrictJson(op.args.orEmpty()) as? Map<*, *>
    fun strings(v: Any?): List<String>? = (v as? List<*>)?.let { l -> if (l.all { it is String }) l.map { it as String } else null }
    when {
        a == null -> null
        op.op == FOLDER_ORDER -> strings(a["ids"])?.let { OpArgs("", ids = it) }
        a["id"] !is String -> null
        op.op == FOLDER_BOARD_ORDER -> strings(a["urls"])?.let { OpArgs(a["id"] as String, urls = it) }
        op.op == FOLDER_BOARD_ADD || op.op == FOLDER_BOARD_REMOVE -> (a["url"] as? String)?.let { OpArgs(a["id"] as String, url = it) }
        else -> OpArgs(a["id"] as String)
    }
} catch (_: Exception) {
    null
}

/** キーのある項目を前に、キーで並べる。キーのない項目はある項目の後ろに今の順のまま(sortedWith は安定) */
private fun <T> rank(rows: List<T>, keyOf: (T) -> FolderKeyed?): List<T> =
    rows.map { r -> r to keyOf(r)?.let { k -> k.key?.let { Ordered(it, k.recordId) } } }.sortedWith { a, b ->
        val x = a.second
        val y = b.second
        when {
            x != null && y != null -> ORDERED_COMPARATOR.compare(x, y)
            x != null -> -1
            y != null -> 1
            else -> 0
        }
    }.map { it.first }

/**
 * フォルダのレコード。操作は全部ここで受け、中の板のレコードも作る。sort は順序キーから計算した写し。
 * 中の板の写し(folder_boards)は FolderBoardAdapter
 */
class FolderAdapter(internal val db: SyncSql) : SyncAdapter {
    override val kind = FOLDER_KIND
    override val area = AREA_FOLDERS
    override val ops = listOf(FOLDER_CREATE, FOLDER_RENAME, FOLDER_REMOVE, FOLDER_ORDER, FOLDER_BOARD_ADD, FOLDER_BOARD_REMOVE, FOLDER_BOARD_ORDER)
    override val expands = true

    /** 適用でフォルダか板か順序が変わった。sort の振り直しは周の最後に 1 回 */
    var dirty = false
    internal val tables = SyncTables(db)

    override fun target(op: SyncOpRow, ctx: AdapterContext): OpTarget? {
        if (op.op == FOLDER_ORDER || op.op == FOLDER_BOARD_ORDER) return null
        val a = argsOf(op) ?: return null
        return if (a.url == null) folderTarget(ctx, a.id) else boardTarget(ctx, a.id, a.url)
    }

    override fun fromOp(op: SyncOpRow, existing: SyncPayload?, stamp: String, ctx: AdapterContext): SyncPayload? = null

    /** 消していないレコードの並び。キーのないものも入れる(並べ替えで新しいキーを作るため) */
    internal fun keyed(kind: String): List<FolderKeyed> = tables.recordsOfKind(kind).mapNotNull { r ->
        val folder = r.refDetail
        if (r.payload["deleted"] == true || folder == null) return@mapNotNull null
        if (kind == FOLDER_BOARD_KIND && r.refBoard == null) return@mapNotNull null
        val key = r.payload.body?.get("key")
        FolderKeyed(r.recordId, folder, if (kind == FOLDER_KIND) folder else r.refBoard!!, if (isOrderKey(key)) key as String else null)
    }

    override fun expand(op: SyncOpRow, ctx: AdapterContext): List<OpEffect>? {
        val a = argsOf(op) ?: return null
        return when (op.op) {
            FOLDER_CREATE, FOLDER_RENAME -> expandFolder(a.id, ctx)
            FOLDER_REMOVE -> expandRemove(a.id, ctx)
            FOLDER_ORDER -> expandFolderOrder(a.ids!!, ctx)
            FOLDER_BOARD_ADD -> expandBoard(a.id, a.url!!, ctx)
            FOLDER_BOARD_REMOVE -> boardTarget(ctx, a.id, a.url!!)?.let { t -> listOf(OpEffect(t) { existing, stamp -> tombstoneOf(existing, FOLDER_BOARD_KIND, stamp, ctx) }) }
            FOLDER_BOARD_ORDER -> expandBoardOrder(a.id, a.urls!!, ctx)
            else -> null
        }
    }

    /** 作る・名前を変える。今の行から作り、キーがなければ末尾の次を足す */
    private fun expandFolder(id: String, ctx: AdapterContext): List<OpEffect> {
        val row = db.query("SELECT name FROM board_folders WHERE id = ?", listOf(id)).firstOrNull() ?: return emptyList()
        val name = row["name"] as String
        val keys = keyed(FOLDER_KIND)
        val key = if (keys.any { it.item == id && it.key != null }) null else orderKeyBetween(maxKey(keys), null)
        val body = folderBody(id, name) + (if (key != null) mapOf("key" to key) else emptyMap())
        return listOf(OpEffect(folderTarget(ctx, id)) { existing, stamp -> updateRecord(existing, FOLDER_KIND, body, stamp, ctx.deviceId) })
    }

    /** フォルダと、中の板のレコードを全部 tombstone にする */
    private fun expandRemove(id: String, ctx: AdapterContext): List<OpEffect> {
        val boards = keyed(FOLDER_BOARD_KIND).filter { it.folder == id }
        return listOf(OpEffect(folderTarget(ctx, id)) { existing, stamp -> tombstoneOf(existing, FOLDER_KIND, stamp, ctx) }) +
            boards.map { k ->
                OpEffect(OpTarget(k.recordId, RecordRefs(board = k.item, detail = id))) { existing, stamp -> tombstoneOf(existing, FOLDER_BOARD_KIND, stamp, ctx) }
            }
    }

    private fun expandFolderOrder(ids: List<String>, ctx: AdapterContext): List<OpEffect> {
        val rows = db.query("SELECT id, name FROM board_folders").associate { it["id"] as String to it["name"] as String }
        val known = keyed(FOLDER_KIND).associate { it.item to it.key }
        val items = ids.filter { it in rows }
        return planOrderKeys(items.map { known[it] }).map { (i, key) ->
            val id = items[i]
            OpEffect(folderTarget(ctx, id)) { existing, stamp -> withKey(existing, FOLDER_KIND, folderBody(id, rows.getValue(id)), key, stamp, ctx) }
        }
    }

    /** 並べ替えのキーだけを書く。レコードがなければ今の行から作る。消したレコードは並べ替えで戻さない */
    private fun withKey(existing: SyncPayload?, kind: String, body: Map<String, Any?>, key: String, stamp: String, ctx: AdapterContext): SyncPayload? {
        if (existing != null && !isLive(existing)) return null
        val changes = if (existing == null) body + ("key" to key) else mapOf("folder_id" to body["folder_id"], "key" to key)
        return updateRecord(existing, kind, changes, stamp, ctx.deviceId)
    }

    private fun expandBoard(id: String, url: String, ctx: AdapterContext): List<OpEffect>? {
        val target = boardTarget(ctx, id, url) ?: return null
        val row = db.query("SELECT name FROM folder_boards WHERE folder_id = ? AND url = ?", listOf(id, url)).firstOrNull() ?: return emptyList()
        val name = row["name"] as String
        val keys = keyed(FOLDER_BOARD_KIND).filter { it.folder == id }
        val key = if (keys.any { it.item == target.refs.board && it.key != null }) null else orderKeyBetween(maxKey(keys), null)
        val body = boardBody(id, url, name) + (if (key != null) mapOf("key" to key) else emptyMap())
        return listOf(OpEffect(target) { existing, stamp -> updateRecord(existing, FOLDER_BOARD_KIND, body, stamp, ctx.deviceId) })
    }

    private fun expandBoardOrder(id: String, urls: List<String>, ctx: AdapterContext): List<OpEffect> {
        val rows = db.query("SELECT url, name FROM folder_boards WHERE folder_id = ?", listOf(id)).associate { it["url"] as String to it["name"] as String }
        val known = keyed(FOLDER_BOARD_KIND).filter { it.folder == id }.associate { it.item to it.key }
        val items = urls.filter { it in rows && normalizeBoardUrl(it) != null }
        return planOrderKeys(items.map { known[normalizeBoardUrl(it)!!] }).mapNotNull { (i, key) ->
            val url = items[i]
            val target = boardTarget(ctx, id, url) ?: return@mapNotNull null
            OpEffect(target) { existing, stamp -> withKey(existing, FOLDER_BOARD_KIND, boardBody(id, url, rows.getValue(url)), key, stamp, ctx) }
        }
    }

    /** 手元のフォルダ。レコードのないものだけ末尾のキーを足す(領域の並びを種まきで崩さない) */
    override fun seed(ctx: AdapterContext): List<SeedRow> {
        val rows = db.query("SELECT id, name FROM board_folders ORDER BY sort, name, id")
        val seen = tables.recordsOfKind(FOLDER_KIND).map { it.refDetail }.toSet()
        var last = maxKey(keyed(FOLDER_KIND))
        val hlc = Hlc.format(SEED_WALL, 0, ctx.deviceId)
        val out = ArrayList<SeedRow>()
        for (r in rows) {
            val id = r["id"] as String
            var body = folderBody(id, r["name"] as String)
            if (id !in seen) {
                last = orderKeyBetween(last, null)
                body = body + ("key" to last)
            }
            val payload = mapOf("kind" to FOLDER_KIND, "hlc" to hlc, "device_id" to ctx.deviceId, "body" to body)
            if (checkPayload(payload) == null) continue
            val t = folderTarget(ctx, id)
            out += SeedRow(t.recordId, t.refs, payload, SEED_PRIORITY)
        }
        return out
    }

    override fun detailOf(p: SyncPayload): String? = p.body?.get("folder_id") as? String

    override fun owns(r: StoredRecord) = r.refDetail != null

    override fun exists(r: StoredRecord) = db.query("SELECT id FROM board_folders WHERE id = ?", listOf(r.refDetail)).isNotEmpty()

    /** 中の板の行も消す(ほかのフォルダ・お気に入りの板は消えない) */
    override fun remove(r: StoredRecord): ApplyPlan {
        if (!exists(r)) return ApplyPlan(emptyList(), false)
        dirty = true
        return ApplyPlan(
            listOf(
                SqlStatement("DELETE FROM folder_boards WHERE folder_id = ?", listOf(r.refDetail)),
                SqlStatement("DELETE FROM board_folders WHERE id = ?", listOf(r.refDetail)),
            ),
            true,
        )
    }

    override fun apply(r: StoredRecord, ctx: AdapterContext): ApplyPlan {
        if (r.payload["deleted"] == true) return if (r.payload["trim"] == true) ApplyPlan(emptyList(), false) else remove(r)
        val body = r.payload.body.orEmpty()
        val id = body["folder_id"] as String
        val name = body["name"] as? String ?: ""
        // キーが変わったかもしれない。並びは afterApply でまとめて直す
        dirty = true
        val row = db.query("SELECT name FROM board_folders WHERE id = ?", listOf(id)).firstOrNull()
        if (row != null) {
            return if (row["name"] == name) ApplyPlan(emptyList(), false) else ApplyPlan(listOf(SqlStatement("UPDATE board_folders SET name = ? WHERE id = ?", listOf(name, id))), true)
        }
        return ApplyPlan(listOf(SqlStatement("INSERT OR IGNORE INTO board_folders (id, name, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM board_folders))", listOf(id, name))), true)
    }

    /** フォルダの並びと名前。f<TAB>位置<TAB>id<TAB>名前(位置は sort, name, id の順で 0 から) */
    /** ずれの確かめ(読むだけ)で並べ直しの印を立てない(PC の FolderAdapter.differs と同じ) */
    override fun differs(r: StoredRecord, ctx: AdapterContext): Boolean {
        val dirty = this.dirty
        val changed = apply(r, ctx).changed
        this.dirty = dirty
        return changed
    }

    override fun localLines(ctx: AdapterContext): List<String> =
        db.query("SELECT id, name FROM board_folders ORDER BY sort, name, id").mapIndexed { i, r -> "f\t$i\t${r["id"]}\t${r["name"]}" }

    /**
     * 順序キーで並べ直す。フォルダと、フォルダごとの中の板。キーのない項目はある項目の後ろに今の順のまま置く。
     * sort は 0 から振り直す
     */
    override fun afterApply(ctx: AdapterContext): ApplyPlan? {
        if (!dirty) return null
        dirty = false
        val statements = ArrayList<SqlStatement>()
        val folders = db.query("SELECT id, sort FROM board_folders ORDER BY sort, name, id")
        val folderKeys = keyed(FOLDER_KIND).associateBy { it.item }
        rank(folders) { folderKeys[it["id"] as String] }.forEachIndexed { i, f ->
            if (f["sort"] != i.toLong()) statements += SqlStatement("UPDATE board_folders SET sort = ? WHERE id = ?", listOf(i.toLong(), f["id"]))
        }
        val boards = db.query("SELECT folder_id, url, sort FROM folder_boards ORDER BY folder_id, sort, name, url")
        val boardKeys = keyed(FOLDER_BOARD_KIND).associateBy { "${it.folder}\t${it.item}" }
        for ((folder, list) in boards.groupBy { it["folder_id"] as String }) {
            rank(list) { b -> val url = b["url"] as String; boardKeys["$folder\t${normalizeBoardUrl(url) ?: url}"] }.forEachIndexed { i, b ->
                if (b["sort"] != i.toLong()) statements += SqlStatement("UPDATE folder_boards SET sort = ? WHERE folder_id = ? AND url = ?", listOf(i.toLong(), b["folder_id"], b["url"]))
            }
        }
        return ApplyPlan(statements, statements.isNotEmpty())
    }
}

/** フォルダの中の板のレコード。写し先は folder_boards。操作は FolderAdapter が受ける */
class FolderBoardAdapter(private val folders: FolderAdapter, private val resolve: (String) -> ResolvedBoard?) : SyncAdapter {
    override val kind = FOLDER_BOARD_KIND
    override val area = AREA_FOLDERS
    override val ops = emptyList<String>()
    private val db get() = folders.db

    override fun target(op: SyncOpRow, ctx: AdapterContext): OpTarget? = null

    override fun fromOp(op: SyncOpRow, existing: SyncPayload?, stamp: String, ctx: AdapterContext): SyncPayload? = null

    /** 手元の中の板(あるフォルダの分だけ)。レコードのないものだけ、そのフォルダの末尾のキーを足す */
    override fun seed(ctx: AdapterContext): List<SeedRow> {
        val rows = db.query("SELECT folder_id, url, name FROM folder_boards WHERE folder_id IN (SELECT id FROM board_folders) ORDER BY folder_id, sort, name, url")
        val seen = folders.tables.recordsOfKind(FOLDER_BOARD_KIND).map { "${it.refDetail}\t${it.refBoard}" }.toSet()
        val keys = folders.keyed(FOLDER_BOARD_KIND)
        val last = HashMap<String, String?>()
        val hlc = Hlc.format(SEED_WALL, 0, ctx.deviceId)
        val out = ArrayList<SeedRow>()
        for (r in rows) {
            val folder = r["folder_id"] as String
            val url = r["url"] as String
            val target = boardTarget(ctx, folder, url) ?: continue
            var body = boardBody(folder, url, r["name"] as String)
            if ("$folder\t${target.refs.board}" !in seen) {
                val prev = if (last.containsKey(folder)) last[folder] else maxKey(keys.filter { it.folder == folder })
                val key = orderKeyBetween(prev, null)
                last[folder] = key
                body = body + ("key" to key)
            }
            val payload = mapOf("kind" to FOLDER_BOARD_KIND, "hlc" to hlc, "device_id" to ctx.deviceId, "body" to body)
            if (checkPayload(payload) == null) continue
            out += SeedRow(target.recordId, target.refs, payload, SEED_PRIORITY)
        }
        return out
    }

    override fun detailOf(p: SyncPayload): String? = p.body?.get("folder_id") as? String

    private fun localRows(r: StoredRecord) =
        db.query("SELECT url, name FROM folder_boards WHERE folder_id = ?", listOf(r.refDetail)).filter { normalizeBoardUrl(it["url"] as String) == r.refBoard }

    override fun owns(r: StoredRecord) = r.refBoard != null && r.refDetail != null

    override fun exists(r: StoredRecord) = localRows(r).isNotEmpty()

    override fun remove(r: StoredRecord): ApplyPlan {
        val rows = localRows(r)
        if (rows.isNotEmpty()) folders.dirty = true
        return ApplyPlan(rows.map { SqlStatement("DELETE FROM folder_boards WHERE folder_id = ? AND url = ?", listOf(r.refDetail, it["url"])) }, rows.isNotEmpty())
    }

    /** フォルダの行がまだなくても入れる(同じ周でフォルダが後から写ることがある。一覧はあるフォルダの分だけを出す) */
    override fun apply(r: StoredRecord, ctx: AdapterContext): ApplyPlan {
        if (r.payload["deleted"] == true) return if (r.payload["trim"] == true) ApplyPlan(emptyList(), false) else remove(r)
        val body = r.payload.body.orEmpty()
        val id = body["folder_id"] as String
        val name = body["board_name"] as? String ?: ""
        val rows = localRows(r)
        if (rows.isNotEmpty()) {
            folders.dirty = true
            val stale = if (name.isEmpty()) emptyList() else rows.filter { it["name"] != name }
            return ApplyPlan(stale.map { SqlStatement("UPDATE folder_boards SET name = ? WHERE folder_id = ? AND url = ?", listOf(name, id, it["url"])) }, stale.isNotEmpty())
        }
        // 消したフォルダに別の端末が同時に足した板は入れない(どの端末にも行が残らないようにする)
        if (folders.tables.record(recordId(ctx.keys.kId, FOLDER_KIND, null, "", id))?.payload?.get("deleted") == true) return ApplyPlan(emptyList(), false)
        val resolved = resolve(body["board_url"] as String) ?: return ApplyPlan(emptyList(), false)
        folders.dirty = true
        return ApplyPlan(
            listOf(
                SqlStatement(
                    "INSERT OR IGNORE INTO folder_boards (folder_id, url, connector_id, name, sort) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM folder_boards WHERE folder_id = ?))",
                    listOf(id, resolved.boardUrl, resolved.connectorId, name.ifEmpty { resolved.boardUrl }, id),
                ),
            ),
            true,
        )
    }

    /** フォルダの行がない板(フォルダがまだ届いていない)は画面に出ないので、違いに数えない */
    override fun differs(r: StoredRecord, ctx: AdapterContext): Boolean {
        if (db.query("SELECT id FROM board_folders WHERE id = ?", listOf(r.refDetail)).isEmpty()) return false
        val dirty = folders.dirty
        val changed = apply(r, ctx).changed
        folders.dirty = dirty
        return changed
    }

    /** 中の板の並び。b<TAB>フォルダの id<TAB>位置<TAB>正規化した板 URL。あるフォルダの分だけ。名前は板の情報で端末ごとに直すので入れない */
    override fun localLines(ctx: AdapterContext): List<String> {
        val pos = HashMap<String, Int>()
        return db.query("SELECT folder_id, url FROM folder_boards WHERE folder_id IN (SELECT id FROM board_folders) ORDER BY folder_id, sort, name, url").map { r ->
            val folder = r["folder_id"] as String
            val url = r["url"] as String
            val i = pos[folder] ?: 0
            pos[folder] = i + 1
            "b\t$folder\t$i\t${normalizeBoardUrl(url) ?: url}"
        }
    }
}

fun folderAdapters(db: SyncSql, resolve: (String) -> ResolvedBoard?): List<SyncAdapter> {
    val folders = FolderAdapter(db)
    return listOf(folders, FolderBoardAdapter(folders, resolve))
}
