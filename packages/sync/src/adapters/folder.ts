// 板のフォルダ(お気に入り板のほかに自分で作る板のまとめ)。ID は folder:::<フォルダの id> と folder_board:<板>::<フォルダの id>。
// 並び順のキーはレコードの本文(key)に持つ。名前の変更と並べ替えが 2 台で同時に起きると、片方が負けることがある(docs/sync-client.md)
import { SyncTables, type StoredRecord, type SyncOpRow, type SyncSqlDb } from '../engine/tables'
import { formatHlc } from '../hlc'
import { parseStrictJson } from '../json'
import { normalizeBoardUrl, recordId } from '../keys'
import { compareOrdered, isOrderKey, makeTombstone, orderKeyBetween, updateRecord, type SyncPayload } from '../merge'
import { checkPayload } from '../schema'
import { planOrderKeys } from './favoriteBoard'
import type { BoardResolver } from './favoriteThread'
import type { AdapterContext, ApplyPlan, OpEffect, OpTarget, SeedRow, SyncAdapter } from './types'

export const FOLDER_KIND = 'folder'
export const FOLDER_BOARD_KIND = 'folder_board'
export const FOLDER_CREATE = 'folder_create'
export const FOLDER_RENAME = 'folder_rename'
export const FOLDER_REMOVE = 'folder_remove'
export const FOLDER_ORDER = 'folder_order'
export const FOLDER_BOARD_ADD = 'folder_board_add'
export const FOLDER_BOARD_REMOVE = 'folder_board_remove'
export const FOLDER_BOARD_ORDER = 'folder_board_order'
export const AREA_FOLDERS = 'folders'
const NAME_MAX = 256
const SEED_PRIORITY = 1
const SEED_WALL = 1

const folderTarget = (ctx: AdapterContext, id: string): OpTarget => ({
  record_id: recordId(ctx.keys.k_id, FOLDER_KIND, null, '', id),
  refs: { ref_board: null, ref_thread: null, ref_detail: id, ref_local: null },
})

function boardTarget(ctx: AdapterContext, id: string, url: string): OpTarget | null {
  const board = normalizeBoardUrl(url)
  return board === null ? null : { record_id: recordId(ctx.keys.k_id, FOLDER_BOARD_KIND, url, '', id), refs: { ref_board: board, ref_thread: null, ref_detail: id, ref_local: null } }
}

const folderBody = (id: string, name: string): Record<string, unknown> => ({ folder_id: id, name: name.slice(0, NAME_MAX) })
const boardBody = (id: string, url: string, name: string): Record<string, unknown> => ({ folder_id: id, board_url: url, ...(name !== '' && { board_name: name.slice(0, NAME_MAX) }) })

const tombstoneOf = (existing: SyncPayload | null, kind: string, stamp: string, ctx: AdapterContext) =>
  makeTombstone(existing ?? { kind, hlc: stamp, device_id: ctx.deviceId }, stamp, ctx.deviceId)

const isLive = (p: SyncPayload | null): p is SyncPayload => p !== null && p.deleted !== true

/** 並びの中の 1 件。folder は id = フォルダの id、folder_board は id = 正規化した板 URL */
interface Keyed {
  record_id: string
  folder: string
  item: string
  key: string | null
}

const maxKey = (keys: readonly Keyed[]): string | null => keys.reduce<string | null>((m, k) => (k.key !== null && (m === null || k.key > m) ? k.key : m), null)

interface OpArgs {
  id: string
  url?: string
  ids?: string[]
  urls?: string[]
}

function argsOf(op: SyncOpRow): OpArgs | null {
  try {
    const a = parseStrictJson(op.args ?? '') as Record<string, unknown> | null
    if (a === null || typeof a !== 'object') return null
    const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string')
    if (op.op === FOLDER_ORDER) return strings(a.ids) ? { id: '', ids: a.ids as string[] } : null
    if (typeof a.id !== 'string') return null
    if (op.op === FOLDER_BOARD_ORDER) return strings(a.urls) ? { id: a.id, urls: a.urls as string[] } : null
    if (op.op === FOLDER_BOARD_ADD || op.op === FOLDER_BOARD_REMOVE) return typeof a.url === 'string' ? { id: a.id, url: a.url } : null
    return { id: a.id }
  } catch {
    return null
  }
}

/**
 * フォルダのレコード。操作は全部ここで受け、中の板のレコードも作る。sort は順序キーから計算した写し。
 * 中の板の写し(folder_boards)は FolderBoardAdapter
 */
export class FolderAdapter implements SyncAdapter {
  readonly kind = FOLDER_KIND
  readonly area = AREA_FOLDERS
  readonly ops = [FOLDER_CREATE, FOLDER_RENAME, FOLDER_REMOVE, FOLDER_ORDER, FOLDER_BOARD_ADD, FOLDER_BOARD_REMOVE, FOLDER_BOARD_ORDER]
  /** 適用でフォルダか板か順序が変わった。sort の振り直しは周の最後に 1 回 */
  dirty = false
  readonly tables: SyncTables

  constructor(readonly db: SyncSqlDb) {
    this.tables = new SyncTables(db)
  }

  target(op: SyncOpRow, ctx: AdapterContext): OpTarget | null {
    if (op.op === FOLDER_ORDER || op.op === FOLDER_BOARD_ORDER) return null
    const a = argsOf(op)
    if (a === null) return null
    return a.url === undefined ? folderTarget(ctx, a.id) : boardTarget(ctx, a.id, a.url)
  }

  async fromOp(): Promise<SyncPayload | null> {
    return null
  }

  /** 消していないレコードの並び。キーのないものも入れる(並べ替えで新しいキーを作るため) */
  async keyed(kind: string): Promise<Keyed[]> {
    const rows = await this.tables.recordsOfKind(kind)
    return rows.flatMap((r) => {
      if (r.payload.deleted === true || r.ref_detail === null) return []
      if (kind === FOLDER_BOARD_KIND && r.ref_board === null) return []
      const key = r.payload.body?.key
      return [{ record_id: r.record_id, folder: r.ref_detail, item: kind === FOLDER_KIND ? r.ref_detail : (r.ref_board as string), key: isOrderKey(key) ? key : null }]
    })
  }

  async expand(op: SyncOpRow, ctx: AdapterContext): Promise<OpEffect[] | null> {
    const a = argsOf(op)
    if (a === null) return null
    switch (op.op) {
      case FOLDER_CREATE:
      case FOLDER_RENAME:
        return this.expandFolder(a.id, ctx)
      case FOLDER_REMOVE:
        return this.expandRemove(a.id, ctx)
      case FOLDER_ORDER:
        return this.expandFolderOrder(a.ids as string[], ctx)
      case FOLDER_BOARD_ADD:
        return this.expandBoard(a.id, a.url as string, ctx)
      case FOLDER_BOARD_REMOVE: {
        const target = boardTarget(ctx, a.id, a.url as string)
        return target && [{ target, make: (existing, stamp) => tombstoneOf(existing, FOLDER_BOARD_KIND, stamp, ctx) }]
      }
      case FOLDER_BOARD_ORDER:
        return this.expandBoardOrder(a.id, a.urls as string[], ctx)
    }
    return null
  }

  /** 作る・名前を変える。今の行から作り、キーがなければ末尾の次を足す */
  private async expandFolder(id: string, ctx: AdapterContext): Promise<OpEffect[]> {
    const [row] = await this.db.select<{ name: string }>('SELECT name FROM board_folders WHERE id = $1', [id])
    if (!row) return []
    const keys = await this.keyed(FOLDER_KIND)
    const key = keys.some((k) => k.item === id && k.key !== null) ? null : orderKeyBetween(maxKey(keys), null)
    return [{ target: folderTarget(ctx, id), make: (existing, stamp) => updateRecord(existing, FOLDER_KIND, { ...folderBody(id, row.name), ...(key !== null && { key }) }, stamp, ctx.deviceId) }]
  }

  /** フォルダと、中の板のレコードを全部 tombstone にする */
  private async expandRemove(id: string, ctx: AdapterContext): Promise<OpEffect[]> {
    const boards = (await this.keyed(FOLDER_BOARD_KIND)).filter((k) => k.folder === id)
    return [
      { target: folderTarget(ctx, id), make: (existing, stamp) => tombstoneOf(existing, FOLDER_KIND, stamp, ctx) },
      ...boards.map((k): OpEffect => ({
        target: { record_id: k.record_id, refs: { ref_board: k.item, ref_thread: null, ref_detail: id, ref_local: null } },
        make: (existing, stamp) => tombstoneOf(existing, FOLDER_BOARD_KIND, stamp, ctx),
      })),
    ]
  }

  private async expandFolderOrder(ids: string[], ctx: AdapterContext): Promise<OpEffect[]> {
    const rows = new Map((await this.db.select<{ id: string; name: string }>('SELECT id, name FROM board_folders')).map((r) => [r.id, r.name]))
    const known = new Map((await this.keyed(FOLDER_KIND)).map((k) => [k.item, k.key]))
    const items = ids.filter((id) => rows.has(id))
    const planned = planOrderKeys(items.map((id) => known.get(id) ?? null))
    return [...planned].map(([i, key]) => {
      const id = items[i]
      return { target: folderTarget(ctx, id), make: (existing, stamp) => this.withKey(existing, FOLDER_KIND, folderBody(id, rows.get(id) as string), key, stamp, ctx) }
    })
  }

  /** 並べ替えのキーだけを書く。レコードがなければ今の行から作る。消したレコードは並べ替えで戻さない */
  private withKey(existing: SyncPayload | null, kind: string, body: Record<string, unknown>, key: string, stamp: string, ctx: AdapterContext): SyncPayload | null {
    if (existing !== null && !isLive(existing)) return null
    return updateRecord(existing, kind, existing === null ? { ...body, key } : { folder_id: body.folder_id, key }, stamp, ctx.deviceId)
  }

  private async expandBoard(id: string, url: string, ctx: AdapterContext): Promise<OpEffect[] | null> {
    const target = boardTarget(ctx, id, url)
    if (!target) return null
    const [row] = await this.db.select<{ name: string }>('SELECT name FROM folder_boards WHERE folder_id = $1 AND url = $2', [id, url])
    if (!row) return []
    const keys = (await this.keyed(FOLDER_BOARD_KIND)).filter((k) => k.folder === id)
    const key = keys.some((k) => k.item === target.refs.ref_board && k.key !== null) ? null : orderKeyBetween(maxKey(keys), null)
    return [{ target, make: (existing, stamp) => updateRecord(existing, FOLDER_BOARD_KIND, { ...boardBody(id, url, row.name), ...(key !== null && { key }) }, stamp, ctx.deviceId) }]
  }

  private async expandBoardOrder(id: string, urls: string[], ctx: AdapterContext): Promise<OpEffect[]> {
    const rows = new Map((await this.db.select<{ url: string; name: string }>('SELECT url, name FROM folder_boards WHERE folder_id = $1', [id])).map((r) => [r.url, r.name]))
    const known = new Map((await this.keyed(FOLDER_BOARD_KIND)).filter((k) => k.folder === id).map((k) => [k.item, k.key]))
    const items = urls.filter((u) => rows.has(u) && normalizeBoardUrl(u) !== null)
    const planned = planOrderKeys(items.map((u) => known.get(normalizeBoardUrl(u) as string) ?? null))
    return [...planned].flatMap(([i, key]) => {
      const url = items[i]
      const target = boardTarget(ctx, id, url)
      return target ? [{ target, make: (existing: SyncPayload | null, stamp: string) => this.withKey(existing, FOLDER_BOARD_KIND, boardBody(id, url, rows.get(url) as string), key, stamp, ctx) }] : []
    })
  }

  /** 手元のフォルダ。レコードのないものだけ末尾のキーを足す(領域の並びを種まきで崩さない) */
  async seed(ctx: AdapterContext): Promise<SeedRow[]> {
    const rows = await this.db.select<{ id: string; name: string }>('SELECT id, name FROM board_folders ORDER BY sort, name, id')
    const seen = new Set((await this.tables.recordsOfKind(FOLDER_KIND)).map((r) => r.ref_detail))
    let last = maxKey(await this.keyed(FOLDER_KIND))
    const hlc = formatHlc(SEED_WALL, 0, ctx.deviceId)
    const out: SeedRow[] = []
    for (const r of rows) {
      const body = folderBody(r.id, r.name)
      if (!seen.has(r.id)) {
        last = orderKeyBetween(last, null)
        body.key = last
      }
      const payload = { kind: FOLDER_KIND, hlc, device_id: ctx.deviceId, body }
      if (checkPayload(payload) === null) continue
      out.push({ ...folderTarget(ctx, r.id), priority: SEED_PRIORITY, payload })
    }
    return out
  }

  detailOf(p: SyncPayload): string | null {
    const id = p.body?.folder_id
    return typeof id === 'string' ? id : null
  }

  owns(r: StoredRecord): boolean {
    return r.ref_detail !== null
  }

  async exists(r: StoredRecord): Promise<boolean> {
    return (await this.db.select('SELECT id FROM board_folders WHERE id = $1', [r.ref_detail])).length > 0
  }

  /** 中の板の行も消す(ほかのフォルダ・お気に入りの板は消えない) */
  async remove(r: StoredRecord): Promise<ApplyPlan> {
    if (!(await this.exists(r))) return { statements: [], changed: false }
    this.dirty = true
    return {
      changed: true,
      statements: [
        { sql: 'DELETE FROM folder_boards WHERE folder_id = $1', params: [r.ref_detail] },
        { sql: 'DELETE FROM board_folders WHERE id = $1', params: [r.ref_detail] },
      ],
    }
  }

  async apply(r: StoredRecord): Promise<ApplyPlan> {
    if (r.payload.deleted === true) return r.payload.trim === true ? { statements: [], changed: false } : this.remove(r)
    const body = r.payload.body ?? {}
    const id = body.folder_id as string
    const name = typeof body.name === 'string' ? body.name : ''
    // キーが変わったかもしれない。並びは afterApply でまとめて直す
    this.dirty = true
    const [row] = await this.db.select<{ name: string }>('SELECT name FROM board_folders WHERE id = $1', [id])
    if (row) return row.name === name ? { statements: [], changed: false } : { changed: true, statements: [{ sql: 'UPDATE board_folders SET name = $1 WHERE id = $2', params: [name, id] }] }
    return {
      changed: true,
      statements: [{ sql: 'INSERT OR IGNORE INTO board_folders (id, name, sort) VALUES ($1, $2, (SELECT COALESCE(MAX(sort), 0) + 1 FROM board_folders))', params: [id, name] }],
    }
  }

  /** フォルダの並びと名前。f<TAB>位置<TAB>id<TAB>名前(位置は sort, name, id の順で 0 から) */
  /** ずれの確かめ(読むだけ)で並べ直しの印を立てない(中の板の FolderBoardAdapter.differs と同じ) */
  async differs(r: StoredRecord): Promise<boolean> {
    const dirty = this.dirty
    const changed = (await this.apply(r)).changed
    this.dirty = dirty
    return changed
  }

  async localLines(): Promise<string[]> {
    const rows = await this.db.select<{ id: string; name: string }>('SELECT id, name FROM board_folders ORDER BY sort, name, id')
    return rows.map((r, i) => `f\t${i}\t${r.id}\t${r.name}`)
  }

  /**
   * 順序キーで並べ直す。フォルダと、フォルダごとの中の板。キーのない項目はある項目の後ろに今の順のまま置く。
   * sort は 0 から振り直す
   */
  async afterApply(): Promise<ApplyPlan> {
    if (!this.dirty) return { statements: [], changed: false }
    this.dirty = false
    // Array.prototype.sort は安定なので、キーのない項目どうしは今の順のまま
    const rank = <T>(rows: T[], keyOf: (r: T) => Keyed | undefined): T[] => {
      const ranked = rows.map((r) => {
        const k = keyOf(r)
        return { r, o: k && k.key !== null ? { key: k.key, id: k.record_id } : null }
      })
      ranked.sort((a, b) => {
        if (a.o && b.o) return compareOrdered(a.o, b.o)
        if (a.o || b.o) return a.o ? -1 : 1
        return 0
      })
      return ranked.map((x) => x.r)
    }
    const statements: ApplyPlan['statements'] = []
    const folders = await this.db.select<{ id: string; sort: number }>('SELECT id, sort FROM board_folders ORDER BY sort, name, id')
    const folderKeys = new Map((await this.keyed(FOLDER_KIND)).map((k) => [k.item, k]))
    rank(folders, (f) => folderKeys.get(f.id)).forEach((f, i) => {
      if (f.sort !== i) statements.push({ sql: 'UPDATE board_folders SET sort = $1 WHERE id = $2', params: [i, f.id] })
    })
    const boards = await this.db.select<{ folder_id: string; url: string; sort: number }>('SELECT folder_id, url, sort FROM folder_boards ORDER BY folder_id, sort, name, url')
    const boardKeys = new Map((await this.keyed(FOLDER_BOARD_KIND)).map((k) => [`${k.folder}\t${k.item}`, k]))
    const groups = new Map<string, typeof boards>()
    for (const b of boards) groups.set(b.folder_id, [...(groups.get(b.folder_id) ?? []), b])
    for (const [folder, list] of groups) {
      rank(list, (b) => boardKeys.get(`${folder}\t${normalizeBoardUrl(b.url) ?? b.url}`)).forEach((b, i) => {
        if (b.sort !== i) statements.push({ sql: 'UPDATE folder_boards SET sort = $1 WHERE folder_id = $2 AND url = $3', params: [i, b.folder_id, b.url] })
      })
    }
    return { statements, changed: statements.length > 0 }
  }
}

/** フォルダの中の板のレコード。写し先は folder_boards。操作は FolderAdapter が受ける */
export class FolderBoardAdapter implements SyncAdapter {
  readonly kind = FOLDER_BOARD_KIND
  readonly area = AREA_FOLDERS
  readonly ops: string[] = []

  constructor(private readonly folders: FolderAdapter, private readonly resolve: BoardResolver) {}

  target(): OpTarget | null {
    return null
  }

  async fromOp(): Promise<SyncPayload | null> {
    return null
  }

  /** 手元の中の板(あるフォルダの分だけ)。レコードのないものだけ、そのフォルダの末尾のキーを足す */
  async seed(ctx: AdapterContext): Promise<SeedRow[]> {
    const rows = await this.folders.db.select<{ folder_id: string; url: string; name: string }>(
      'SELECT folder_id, url, name FROM folder_boards WHERE folder_id IN (SELECT id FROM board_folders) ORDER BY folder_id, sort, name, url',
    )
    const seen = new Set((await this.folders.tables.recordsOfKind(FOLDER_BOARD_KIND)).map((r) => `${r.ref_detail}\t${r.ref_board}`))
    const keys = await this.folders.keyed(FOLDER_BOARD_KIND)
    const last = new Map<string, string | null>()
    const hlc = formatHlc(SEED_WALL, 0, ctx.deviceId)
    const out: SeedRow[] = []
    for (const r of rows) {
      const target = boardTarget(ctx, r.folder_id, r.url)
      if (!target) continue
      const body = boardBody(r.folder_id, r.url, r.name)
      if (!seen.has(`${r.folder_id}\t${target.refs.ref_board}`)) {
        const prev = last.has(r.folder_id) ? (last.get(r.folder_id) as string | null) : maxKey(keys.filter((k) => k.folder === r.folder_id))
        const key = orderKeyBetween(prev, null)
        last.set(r.folder_id, key)
        body.key = key
      }
      const payload = { kind: FOLDER_BOARD_KIND, hlc, device_id: ctx.deviceId, body }
      if (checkPayload(payload) === null) continue
      out.push({ ...target, priority: SEED_PRIORITY, payload })
    }
    return out
  }

  detailOf(p: SyncPayload): string | null {
    const id = p.body?.folder_id
    return typeof id === 'string' ? id : null
  }

  private async localRows(r: StoredRecord): Promise<{ url: string; name: string }[]> {
    const rows = await this.folders.db.select<{ url: string; name: string }>('SELECT url, name FROM folder_boards WHERE folder_id = $1', [r.ref_detail])
    return rows.filter((x) => normalizeBoardUrl(x.url) === r.ref_board)
  }

  owns(r: StoredRecord): boolean {
    return r.ref_board !== null && r.ref_detail !== null
  }

  async exists(r: StoredRecord): Promise<boolean> {
    return (await this.localRows(r)).length > 0
  }

  async remove(r: StoredRecord): Promise<ApplyPlan> {
    const rows = await this.localRows(r)
    if (rows.length > 0) this.folders.dirty = true
    return { changed: rows.length > 0, statements: rows.map((x) => ({ sql: 'DELETE FROM folder_boards WHERE folder_id = $1 AND url = $2', params: [r.ref_detail, x.url] })) }
  }

  /** フォルダの行がまだなくても入れる(同じ周でフォルダが後から写ることがある。一覧はあるフォルダの分だけを出す) */
  async apply(r: StoredRecord, ctx: AdapterContext): Promise<ApplyPlan> {
    if (r.payload.deleted === true) return r.payload.trim === true ? { statements: [], changed: false } : this.remove(r)
    const body = r.payload.body ?? {}
    const id = body.folder_id as string
    const name = typeof body.board_name === 'string' ? body.board_name : ''
    const rows = await this.localRows(r)
    if (rows.length > 0) {
      this.folders.dirty = true
      const stale = name === '' ? [] : rows.filter((x) => x.name !== name)
      return { changed: stale.length > 0, statements: stale.map((x) => ({ sql: 'UPDATE folder_boards SET name = $1 WHERE folder_id = $2 AND url = $3', params: [name, id, x.url] })) }
    }
    // 消したフォルダに別の端末が同時に足した板は入れない(どの端末にも行が残らないようにする)
    if ((await this.folders.tables.record(recordId(ctx.keys.k_id, FOLDER_KIND, null, '', id)))?.payload.deleted === true) return { statements: [], changed: false }
    const resolved = this.resolve(body.board_url as string)
    if (!resolved) return { statements: [], changed: false }
    this.folders.dirty = true
    return {
      changed: true,
      statements: [
        {
          sql: 'INSERT OR IGNORE INTO folder_boards (folder_id, url, connector_id, name, sort) VALUES ($1, $2, $3, $4, (SELECT COALESCE(MAX(sort), 0) + 1 FROM folder_boards WHERE folder_id = $1))',
          params: [id, resolved.boardUrl, resolved.connectorId, name === '' ? resolved.boardUrl : name],
        },
      ],
    }
  }

  /** フォルダの行がない板(フォルダがまだ届いていない)は画面に出ないので、違いに数えない */
  async differs(r: StoredRecord, ctx: AdapterContext): Promise<boolean> {
    if ((await this.folders.db.select('SELECT id FROM board_folders WHERE id = $1', [r.ref_detail])).length === 0) return false
    const dirty = this.folders.dirty
    const changed = (await this.apply(r, ctx)).changed
    this.folders.dirty = dirty
    return changed
  }

  /** 中の板の並び。b<TAB>フォルダの id<TAB>位置<TAB>正規化した板 URL。あるフォルダの分だけ。名前は板の情報で端末ごとに直すので入れない */
  async localLines(): Promise<string[]> {
    const rows = await this.folders.db.select<{ folder_id: string; url: string }>(
      'SELECT folder_id, url FROM folder_boards WHERE folder_id IN (SELECT id FROM board_folders) ORDER BY folder_id, sort, name, url',
    )
    const pos = new Map<string, number>()
    return rows.map((r) => {
      const i = pos.get(r.folder_id) ?? 0
      pos.set(r.folder_id, i + 1)
      return `b\t${r.folder_id}\t${i}\t${normalizeBoardUrl(r.url) ?? r.url}`
    })
  }
}

export function folderAdapters(db: SyncSqlDb, resolve: BoardResolver): SyncAdapter[] {
  const folders = new FolderAdapter(db)
  return [folders, new FolderBoardAdapter(folders, resolve)]
}
