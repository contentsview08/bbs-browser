// 板のフォルダの操作(メインの窓・設定の窓のどちらからも同じ形で使う)。
// 先に画面の一覧を変え(applyFolderOp)、DB に書く(writeFolderOp)。書いたら folders-changed を知らせ、ほかの窓は読み直す
import type { Board } from '@bbs-browser/connectors'
import type { BoardFolder, LogStore } from '@bbs-browser/logstore'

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

/** DB に書く */
export async function writeFolderOp(store: LogStore, o: FolderOp): Promise<void> {
  switch (o.op) {
    case 'create':
      await store.createFolder(o.id, o.name)
      if (o.board) await store.addToFolder(o.id, o.board)
      return
    case 'rename':
      return store.renameFolder(o.id, o.name)
    case 'delete':
      return store.removeFolder(o.id)
    case 'reorderFolders':
      return store.reorderFolders(o.ids)
    case 'add':
      return store.addToFolder(o.id, o.board)
    case 'remove':
      return store.removeFromFolder(o.id, o.url)
    case 'reorder':
      return store.reorderFolder(o.id, o.urls)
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
 * 左のメニューの並び(order)のうち、フォルダの入っている場所はそのままに、フォルダの順だけを ids の順にする
 * (板の登録でフォルダの順を変えたとき、左のメニューも同じ順にする。お気に入り板などほかの項目の位置は動かさない)
 */
export function withFolderOrder<K extends string>(order: readonly K[], ids: readonly string[]): K[] {
  const keys = ids.map(folderKey).filter((k) => order.includes(k as K)) as K[]
  let i = 0
  return order.map((k) => (k.startsWith(FOLDER_KEY_PREFIX) && keys.includes(k) ? keys[i++] : k))
}
