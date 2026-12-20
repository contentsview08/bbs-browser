// 板のフォルダの操作(メインの窓・設定の窓のどちらからも同じ形で使う)。
// 先に画面の一覧を変え(applyFolderOp)、DB に書く(writeFolderOp)。書いたら folders-changed を知らせ、ほかの窓は読み直す
import type { Board } from '@bbs-browser/connectors'
import { UserOps, type BoardFolder, type LogStore } from '@bbs-browser/logstore'
import { favoriteKey } from './favoriteBoards'

export type FolderOp =
  | { op: 'create'; id: string; name: string; board?: Board }
  | { op: 'rename'; id: string; name: string }
  | { op: 'delete'; id: string }
  | { op: 'reorderFolders'; ids: string[] }
  | { op: 'add'; id: string; board: Board }
  | { op: 'remove'; id: string; url: string }
  | { op: 'reorder'; id: string; urls: string[] }

/** フォルダが変わったことをほかの窓へ知らせる名前 */
export const FOLDERS_CHANGED = 'folders-changed'

/** 左のメニューの項目の鍵(フォルダ 1 つ = 項目 1 つ) */
export const FOLDER_KEY_PREFIX = 'folder:'
export const folderKey = (id: string) => `${FOLDER_KEY_PREFIX}${id}`
export const folderIdOf = (key: string): string | undefined => (key.startsWith(FOLDER_KEY_PREFIX) ? key.slice(FOLDER_KEY_PREFIX.length) : undefined)

/** 画面の一覧に操作を当てる(DB に書く前に見せる) */
export function applyFolderOp(list: BoardFolder[], o: FolderOp): BoardFolder[] {
  const edit = (id: string, fn: (f: BoardFolder) => BoardFolder) => list.map((f) => (f.id === id ? fn(f) : f))
  switch (o.op) {
    case 'create':
      return list.some((f) => f.id === o.id) ? list : [...list, { id: o.id, name: o.name, boards: o.board ? [o.board] : [] }]
    case 'rename':
      return edit(o.id, (f) => ({ ...f, name: o.name }))
    case 'delete':
      return list.filter((f) => f.id !== o.id)
    case 'reorderFolders':
      return [...o.ids.flatMap((id) => list.filter((f) => f.id === id)), ...list.filter((f) => !o.ids.includes(f.id))]
    case 'add':
      return edit(o.id, (f) => (f.boards.some((b) => b.url === o.board.url) ? f : { ...f, boards: [...f.boards, o.board] }))
    case 'remove':
      return edit(o.id, (f) => ({ ...f, boards: f.boards.filter((b) => b.url !== o.url) }))
    case 'reorder':
      return edit(o.id, (f) => ({ ...f, boards: [...o.urls.flatMap((u) => f.boards.filter((b) => b.url === u)), ...f.boards.filter((b) => !o.urls.includes(b.url))] }))
  }
}

/** DB に書く。UserOps を通すので、同期を使っていれば送信待ちも積む */
export async function writeFolderOp(store: LogStore, o: FolderOp): Promise<void> {
  const ops = new UserOps(store)
  switch (o.op) {
    case 'create':
      await ops.folderCreate(o.id, o.name)
      if (o.board) await ops.folderBoardAdd(o.id, o.board)
      return
    case 'rename':
      return ops.folderRename(o.id, o.name)
    case 'delete':
      return ops.folderRemove(o.id)
    case 'reorderFolders':
      return ops.folderReorder(o.ids)
    case 'add':
      return ops.folderBoardAdd(o.id, o.board)
    case 'remove':
      return ops.folderBoardRemove(o.id, o.url)
    case 'reorder':
      return ops.folderBoardReorder(o.id, o.urls)
  }
}

/** ☆ で入れる先(前に選んだフォルダ。端末ごと。なければお気に入り = 'fav') */
const DEFAULT_FOLDER_KEY = 'obb.boardFolder.default'
export function defaultFolder(folders: readonly BoardFolder[]): string {
  try {
    const v = localStorage.getItem(DEFAULT_FOLDER_KEY)
    return v && folders.some((f) => f.id === v) ? v : 'fav'
  } catch {
    return 'fav'
  }
}
export function rememberFolder(id: string): void {
  try {
    localStorage.setItem(DEFAULT_FOLDER_KEY, id)
  } catch {
    // 覚えられなくても、次はお気に入りに入るだけ
  }
}

/**
 * バックアップの設定のファイルのフォルダを足す。同じ id か同じ名前のフォルダがあればそこへ、なければ作って(id は保つ。左のメニューの並びと組)、
 * 中の板を足す(板の URL は resolve で確かめ、扱えないものは飛ばす)。作ったフォルダの数と、足した板の数を返す
 */
export async function importFolders(
  store: LogStore,
  folders: readonly { id: string; name: string; boards: readonly { url: string; name: string }[] }[],
  resolve: (url: string) => Promise<{ board: Board }>,
): Promise<{ folders: number; boards: number }> {
  const ops = new UserOps(store)
  const have = await store.listFolders()
  let created = 0
  let added = 0
  for (const f of folders) {
    let target = have.find((x) => x.id === f.id) ?? have.find((x) => x.name === f.name)
    if (!target) {
      await ops.folderCreate(f.id, f.name)
      target = { id: f.id, name: f.name, boards: [] }
      have.push(target)
      created++
    }
    const inside = new Set(target.boards.map((b) => favoriteKey(b.url)))
    for (const b of f.boards) {
      const r = await resolve(b.url).catch(() => undefined)
      if (!r || inside.has(favoriteKey(r.board.url))) continue
      await ops.folderBoardAdd(target.id, { ...r.board, name: b.name || r.board.name })
      inside.add(favoriteKey(r.board.url))
      added++
    }
  }
  return { folders: created, boards: added }
}

