// 板のフォルダの窓(スマホのアプリの ui/Folders.kt と同じ考え方)。
// FolderPickDialog: 1 つの板を、どのフォルダに入れるかを選ぶ(お気に入りもフォルダの 1 つとして並べる。押すとすぐ入れる・出す)。ここでフォルダも作れる
// FolderNameDialog: フォルダを作る・名前を変える
import { useEffect, useRef, useState } from 'react'
import type { Board } from '@bbs-browser/connectors'
import type { BoardFolder } from '@bbs-browser/logstore'
import { ManagerDialog } from './SettingParts'
import { INPUT, BTN_PRIMARY } from './DialogParts'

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
      <div className="-mx-2">
        {row('fav', 'star', 'お気に入り', props.favorite, () => props.onToggleFavorite(!props.favorite))}
        {props.folders.map((f) => {
          const on = f.boards.some((b) => b.url === props.board.url)
          return row(f.id, 'folder', f.name, on, () => props.onToggleFolder(f.id, !on))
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
