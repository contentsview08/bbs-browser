// 板のフォルダの窓(スマホのアプリの ui/Folders.kt と同じ考え方)。
// FolderPickDialog: 1 つの板を、どのフォルダに入れるかを選ぶ(お気に入りもフォルダの 1 つとして並べる。押すとすぐ入れる・出す)。ここでフォルダも作れる
// FolderNameDialog: フォルダを作る・名前を変える
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Board } from '@bbs-browser/connectors'
import type { BoardFolder } from '@bbs-browser/logstore'
import { ManagerDialog } from './SettingParts'
import { INPUT, BTN_PRIMARY } from './DialogParts'
import { defaultFolder, rememberFolder, type FolderOp } from '../utils/folders'
import { favoriteKey } from '../utils/favoriteBoards'

/** フォルダの名前の長さの上限 */
export const FOLDER_NAME_MAX = 40

export function FolderPickDialog(props: {
  board: Board
  /** 板名(別名があれば別名) */
  boardName: string
  favorite: boolean
  folders: BoardFolder[]
  onToggleFavorite: (on: boolean) => void
  onToggleFolder: (folderId: string, on: boolean) => void
  /** フォルダを作って、この板を入れる */
  onCreate: (name: string) => void
  onClose: () => void
  /** 上に出す知らせ(☆ で入れたとき「お気に入りに入れました」) */
  notice?: string
}) {
  const [name, setName] = useState('')
  const trimmed = name.trim().slice(0, FOLDER_NAME_MAX)
  const row = (key: string, icon: string, label: string, on: boolean, toggle: () => void) => (
    <button
      key={key}
      type="button"
      onClick={toggle}
      className="w-full flex items-center gap-3 px-2 py-2 rounded hover:bg-c-surface2 text-left"
    >
      <span className={`material-symbols-outlined text-xl leading-none ${on ? 'text-c-accent' : 'text-c-text-muted'}`} style={on ? { fontVariationSettings: "'FILL' 1" } : undefined}>
        {on ? 'check_box' : 'check_box_outline_blank'}
      </span>
      <span className="material-symbols-outlined text-lg leading-none text-c-text-muted">{icon}</span>
      <span className="flex-1 min-w-0 truncate text-sm text-c-text-body">{label}</span>
    </button>
  )
  return (
    <ManagerDialog title={`「${props.boardName}」を入れるフォルダ`} onClose={props.onClose} closeOnBackdrop>
      {props.notice && <p className="mb-2 text-sm text-c-accent">{props.notice}。ほかのフォルダにも入れるなら選んでください</p>}
      <div className="-mx-2">
        {row('fav', 'star', 'お気に入り', props.favorite, () => {
          if (!props.favorite) rememberFolder('fav')
          props.onToggleFavorite(!props.favorite)
        })}
        {props.folders.map((f) => {
          // 同じ板かは ☆ と同じく favoriteKey で(http と https、5ch.net と 5ch.io を同じとみなす)
          const on = f.boards.some((b) => favoriteKey(b.url) === favoriteKey(props.board.url))
          return row(f.id, 'folder', f.name, on, () => {
            // 入れた先を、次の ☆ の入れ先として覚える(Chrome のブックマークと同じ)
            if (!on) rememberFolder(f.id)
            props.onToggleFolder(f.id, !on)
          })
        })}
      </div>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!trimmed) return
          props.onCreate(trimmed)
          setName('')
        }}
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="新しいフォルダの名前"
          maxLength={FOLDER_NAME_MAX}
          className={`${INPUT} flex-1`}
        />
        <button type="submit" className={BTN_PRIMARY} disabled={!trimmed}>
          作って入れる
        </button>
      </form>
    </ManagerDialog>
  )
}

export function FolderNameDialog(props: { title: string; initial?: string; submitLabel: string; onSubmit: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(props.initial ?? '')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const trimmed = name.trim().slice(0, FOLDER_NAME_MAX)
  return (
    <ManagerDialog title={props.title} onClose={props.onClose} closeOnBackdrop>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!trimmed) return
          props.onSubmit(trimmed)
          props.onClose()
        }}
      >
        <input ref={ref} type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="フォルダの名前" maxLength={FOLDER_NAME_MAX} className={`${INPUT} flex-1`} />
        <button type="submit" className={BTN_PRIMARY} disabled={!trimmed}>
          {props.submitLabel}
        </button>
      </form>
    </ManagerDialog>
  )
}

/**
 * 板の ☆(Chrome のブックマークと同じ動き): どこにも入っていない板なら、前に選んだフォルダ(初めはお気に入り)にすぐ入れ、
 * 入れる先を選び直す小窓を出す。どこかに入っている板なら、小窓だけを出す(外すのもここで)。
 * isOn は ☆ を塗るか(お気に入りか、どれかのフォルダに入っている)
 */
export function useBoardStar(p: {
  favorites: Board[]
  folders: BoardFolder[]
  onToggleFavorite: (b: Board, on: boolean) => void | Promise<void>
  onFolderOp: (o: FolderOp | FolderOp[]) => void
  nameOf: (b: Board) => string
}): { star: (b: Board) => void; isOn: (url: string) => boolean; pick: (b: Board) => void; dialog: ReactNode } {
  const [open, setOpen] = useState<{ board: Board; notice?: string }>()
  const key = favoriteKey
  const inFav = (url: string) => p.favorites.some((b) => key(b.url) === key(url))
  const isOn = (url: string) => inFav(url) || p.folders.some((f) => f.boards.some((b) => key(b.url) === key(url)))
  const star = (b: Board) => {
    if (isOn(b.url)) return setOpen({ board: b })
    const to = defaultFolder(p.folders)
    if (to === 'fav') void p.onToggleFavorite(b, true)
    else p.onFolderOp({ op: 'add', id: to, board: b })
    setOpen({ board: b, notice: `${to === 'fav' ? 'お気に入り' : `フォルダ「${p.folders.find((f) => f.id === to)?.name}」`}に入れました` })
  }
  const b = open?.board
  const dialog = b ? (
    <FolderPickDialog
      board={b}
      boardName={p.nameOf(b)}
      favorite={inFav(b.url)}
      folders={p.folders}
      notice={open.notice}
      onToggleFavorite={(on) => void p.onToggleFavorite(b, on)}
      onToggleFolder={(id, on) => {
        if (on) return p.onFolderOp({ op: 'add', id, board: b })
        // 外すときは、フォルダに入っている URL で(書き方の違う URL で入っていることがある)
        const stored = p.folders.find((f) => f.id === id)?.boards.filter((x) => key(x.url) === key(b.url)) ?? []
        p.onFolderOp(stored.map((x) => ({ op: 'remove' as const, id, url: x.url })))
      }}
      onCreate={(name) => {
        const id = crypto.randomUUID()
        rememberFolder(id)
        p.onFolderOp({ op: 'create', id, name, board: b })
      }}
      onClose={() => setOpen(undefined)}
    />
  ) : null
  return { star, isOn, pick: (board) => setOpen({ board }), dialog }
}
