// 設定の「板の登録」(お気に入り板と、自分で作った板のフォルダ)と「BBS メニュー」。

import { useEffect, useRef, useState } from 'react'
import type { Board } from '@bbs-browser/connectors'
import type { BoardFolder } from '@bbs-browser/logstore'
import type { FolderOp } from '../../utils/folders'
import { FOLDER_NAME_MAX } from '../FolderDialogs'
import type { BoardMeta } from '../../ui/settings'
import { DragHandle, DragZones, type ZoneDef } from '../DragSort'
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, ICON_BTN, INPUT } from '../DialogParts'
import BoardIcon from '../BoardIcon'
import { type SettingsProps, Section, withBoardMeta, BoardMetaEditor } from './common'

export function BoardsTab(
  props: Pick<
    SettingsProps,
    | 'favorites'
    | 'folders'
    | 'onFolderOp'
    | 'onToggleFavorite'
    | 'sites'
    | 'onAddFavoriteUrl'
    | 'onRemoveFavorite'
    | 'onReorderFavorites'
    | 'onAddSite'
    | 'onRemoveSite'
    | 'settings'
    | 'update'
  > & { onShowBoardList: (menuUrl: string) => void; part?: 'favorites' | 'menus' },
) {
  const part = props.part
  const [editing, setEditing] = useState<string>()
  const metaOf = (url: string) => props.settings.boardMeta[url] ?? {}
  const setMeta = (url: string, m: BoardMeta) => props.update('boardMeta', withBoardMeta(props.settings.boardMeta, url, m))
  const [favUrl, setFavUrl] = useState('')
  const [folderName, setFolderName] = useState('')
  const [siteName, setSiteName] = useState('')
  const [siteUrl, setSiteUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  const act = async (fn: () => Promise<void>) => {
    setBusy(true)
    setMessage(undefined)
    try {
      await fn()
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {part !== 'menus' && <Section title="板とフォルダ" note="お気に入りと、自分で作ったフォルダです。≡ をつかんでほかのフォルダへ動かすと移ります(Ctrl を押しながら離すと、元にも残して両方に入れます)。同じフォルダの中なら並べ替え。1 つの板をいくつのフォルダにも入れられます。左のメニューでの並び・下に固定・出さないは「ボタンの配置 → 左のメニューの項目」で決めます。下の欄は、板の URL を貼ってお気に入りに足します">
        <div className="mb-3">
          <BoardOrganizer {...props} metaOf={metaOf} setMeta={setMeta} />
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!favUrl.trim()) return
            void act(async () => {
              await props.onAddFavoriteUrl(favUrl.trim())
              setFavUrl('')
            })
          }}
        >
          <input
            type="text"
            value={favUrl}
            onChange={(e) => setFavUrl(e.target.value)}
            placeholder="板の URL(例: https://bbs.eddibb.cc/liveedge)"
            className={`${INPUT} flex-1`}
          />
          <button type="submit" className={BTN_PRIMARY} disabled={busy || !favUrl.trim()}>
            追加
          </button>
        </form>
      </Section>}

      {part !== 'menus' && (
        <>
          <Section title="フォルダを作る" note="お気に入りのほかに、板をまとめるフォルダを作れます。1 つの板をいくつのフォルダにも入れられます。左のメニューでの並び・下に固定・出さないは「ボタンの配置 → 左のメニューの項目」で決めます">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                const name = folderName.trim().slice(0, FOLDER_NAME_MAX)
                if (!name) return
                props.onFolderOp({ op: 'create', id: crypto.randomUUID(), name })
                setFolderName('')
              }}
            >
              <input type="text" value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="フォルダの名前" maxLength={FOLDER_NAME_MAX} className={`${INPUT} flex-1`} />
              <button type="submit" className={BTN_PRIMARY} disabled={!folderName.trim()}>
                作る
              </button>
            </form>
          </Section>
        </>
      )}

      {part !== 'favorites' && <Section title="BBS メニュー" note="掲示板の板一覧(bbsmenu.html か bbsmenu.json)です。hono-bbs は web の板の一覧の URL(https://〜/boards)を入れます。「板一覧を見る」から、お気に入りに登録する板を探せます">
        <div className="divide-y divide-c-border border border-c-border rounded-[var(--card-radius)] mb-3">
          {props.sites.map((s) => (
            <div key={s.menuUrl}>
              <div className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="text-c-text-strong">{s.name}</span>
                <span className="flex-1 min-w-0 truncate text-xs text-c-text-muted">{s.menuUrl}</span>
                <button
                  type="button"
                  onClick={() => props.onShowBoardList(s.menuUrl)}
                  className="px-2 py-0.5 text-xs border border-c-border rounded-[var(--btn-radius)] text-c-text-body hover:border-c-accent hover:text-c-accent transition-colors"
                >
                  板一覧を見る
                </button>
                <button type="button" className={ICON_BTN} title="削除" onClick={() => props.onRemoveSite(s.menuUrl)}>
                  <span className="material-symbols-outlined text-base">delete</span>
                </button>
              </div>
            </div>
          ))}
          {props.sites.length === 0 && <p className="px-3 py-2 text-sm text-c-text-muted">まだありません</p>}
        </div>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!siteUrl.trim()) return
            void act(async () => {
              await props.onAddSite(siteName.trim(), siteUrl.trim())
              setSiteName('')
              setSiteUrl('')
            })
          }}
        >
          <input type="text" value={siteName} onChange={(e) => setSiteName(e.target.value)} placeholder="名前(省略可)" className={`${INPUT} w-36`} />
          <input type="text" value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} placeholder="bbsmenu の URL" className={`${INPUT} flex-1 min-w-48`} />
          <button type="submit" className={BTN_PRIMARY} disabled={busy || !siteUrl.trim()}>
            追加
          </button>
        </form>
      </Section>}
      {message && <p className="text-sm text-c-heat-very-hot">{message}</p>}
    </>
  )
}

/** 段(お気に入り = fav、ほかはフォルダの id) */
const FAV = 'fav'
/** 行の id(同じ板がいくつもの段にあるので、段と板の URL を組にする) */
const rowId = (zone: string, url: string) => `${zone}\n${url}`
const urlOfRow = (id: string) => id.slice(id.indexOf('\n') + 1)

/**
 * 板とフォルダを 1 つの画面で整理する: お気に入りと各フォルダを段にして縦に並べ、≡ をつかんで段のあいだを動かす。
 * ほかの段へ動かすと移る(Ctrl を押しながら離すと写す。Windows のエクスプローラーと同じ)。同じ段の中なら並べ替え
 */
function BoardOrganizer(
  props: Pick<SettingsProps, 'favorites' | 'folders' | 'onFolderOp' | 'onToggleFavorite' | 'onReorderFavorites' | 'onRemoveFavorite'> & {
    metaOf: (url: string) => BoardMeta
    setMeta: (url: string, m: BoardMeta) => void
  },
) {
  const [editing, setEditing] = useState<string>()
  const [renaming, setRenaming] = useState<{ id: string; name: string }>()
  const [deleting, setDeleting] = useState<string>()
  // 離したときに Ctrl を押しているか(押しながら離すと写す)
  const ctrl = useRef(false)
  useEffect(() => {
    const on = (e: KeyboardEvent) => (ctrl.current = e.ctrlKey || e.metaKey)
    window.addEventListener('keydown', on)
    window.addEventListener('keyup', on)
    return () => {
      window.removeEventListener('keydown', on)
      window.removeEventListener('keyup', on)
    }
  }, [])
  const boardsOf = (zone: string): Board[] => (zone === FAV ? props.favorites : (props.folders.find((f) => f.id === zone)?.boards ?? []))
  const zones: ZoneDef<string>[] = [
    { key: FAV, title: 'お気に入り', items: props.favorites.map((b) => rowId(FAV, b.url)) },
    ...props.folders.map((f) => ({ key: f.id, title: f.name, items: f.boards.map((b) => rowId(f.id, b.url)) })),
  ]
  /** 段 to の index 番目に、板を置いた並び(もとからあれば動かす) */
  const placed = (to: string, url: string, index: number) => {
    const urls = boardsOf(to).map((b) => b.url).filter((u) => u !== url)
    urls.splice(Math.min(index, urls.length), 0, url)
    return urls
  }
  const move = async (id: string, to: string, index: number) => {
    const from = id.slice(0, id.indexOf('\n'))
    const url = urlOfRow(id)
    const board = boardsOf(from).find((b) => b.url === url)
    if (!board) return
    const copy = ctrl.current && from !== to
    const urls = placed(to, url, index)
    // 置く先に入れて並べる
    if (to === FAV) {
      if (!props.favorites.some((b) => b.url === url)) await props.onToggleFavorite(board, true)
      props.onReorderFavorites(urls)
    } else {
      const inTo = boardsOf(to).some((b) => b.url === url)
      props.onFolderOp([...(inTo ? [] : [{ op: 'add' as const, id: to, board }]), { op: 'reorder', id: to, urls }])
    }
    // 移すなら、元から外す
    if (from !== to && !copy) {
      if (from === FAV) props.onRemoveFavorite(url)
      else props.onFolderOp({ op: 'remove', id: from, url })
    }
  }
  const moveFolder = (i: number, d: -1 | 1) => {
    const ids = props.folders.map((f) => f.id)
    const [x] = ids.splice(i, 1)
    ids.splice(i + d, 0, x)
    props.onFolderOp({ op: 'reorderFolders', ids })
  }
  return (
    <DragZones
      zones={zones}
      onMove={(id, zone, index) => void move(id, zone, index)}
      emptyText={() => 'ここへ板をつかんで動かすと入ります'}
      header={(z) => {
        const i = props.folders.findIndex((f) => f.id === z.key)
        const f = props.folders[i]
        return (
          <div className="mb-1.5 flex items-center gap-1.5 min-h-8">
            <span className={`material-symbols-outlined text-lg ${f ? 'text-c-text-muted' : 'text-mark-fav fill'}`}>{f ? 'folder' : 'star'}</span>
            {f && renaming?.id === f.id ? (
              <input
                autoFocus
                value={renaming.name}
                maxLength={FOLDER_NAME_MAX}
                onChange={(e) => setRenaming({ id: f.id, name: e.target.value })}
                onBlur={() => {
                  const n = renaming.name.trim()
                  if (n && n !== f.name) props.onFolderOp({ op: 'rename', id: f.id, name: n })
                  setRenaming(undefined)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  if (e.key === 'Escape') setRenaming(undefined)
                }}
                className={`${INPUT} h-7 w-[14em]`}
              />
            ) : (
              <span className="text-sm font-bold text-c-text-strong">{z.title}</span>
            )}
            <span className="text-xs text-c-text-muted">{z.items.length}</span>
            <span className="flex-1" />
            {f && deleting === f.id ? (
              <>
                <span className="text-xs text-c-text-muted">中の板はほかからは消えません</span>
                <button type="button" className={`${BTN_DANGER} bg-c-heat-very-hot`} onClick={() => props.onFolderOp({ op: 'delete', id: f.id })}>
                  消す
                </button>
                <button type="button" className={BTN_SECONDARY} onClick={() => setDeleting(undefined)}>
                  やめる
                </button>
              </>
            ) : (
              f && (
                <>
                  <button type="button" className={ICON_BTN} title="名前を変える" onClick={() => setRenaming({ id: f.id, name: f.name })}>
                    <span className="material-symbols-outlined text-base">edit</span>
                  </button>
                  <button type="button" className={ICON_BTN} title="上へ" disabled={i === 0} onClick={() => moveFolder(i, -1)}>
                    <span className="material-symbols-outlined text-base">arrow_upward</span>
                  </button>
                  <button type="button" className={ICON_BTN} title="下へ" disabled={i === props.folders.length - 1} onClick={() => moveFolder(i, 1)}>
                    <span className="material-symbols-outlined text-base">arrow_downward</span>
                  </button>
                  <button type="button" className={ICON_BTN} title="フォルダを消す" onClick={() => setDeleting(f.id)}>
                    <span className="material-symbols-outlined text-base">delete</span>
                  </button>
                </>
              )
            )}
          </div>
        )
      }}
      render={(id, handle, dragging) => {
        const zone = id.slice(0, id.indexOf('\n'))
        const url = urlOfRow(id)
        const b = [...props.favorites, ...props.folders.flatMap((f) => f.boards)].find((x) => x.url === url)
        if (!b) return null
        const meta = props.metaOf(url)
        const key = id
        return (
          <div className={`rounded-lg border border-c-border ${dragging ? 'bg-c-surface2' : 'bg-c-surface'}`}>
            <div className="flex items-center gap-3 px-3 py-1.5 text-sm">
              <BoardIcon boardUrl={url} override={meta.icon} />
              <span className="text-c-text-strong">{meta.alias || b.name}</span>
              <span className="flex-1 min-w-0 truncate text-xs text-c-text-muted">{url}</span>
              <button
                type="button"
                onClick={() => setEditing((e) => (e === key ? undefined : key))}
                className={`px-2 py-0.5 text-xs border rounded-[var(--btn-radius)] transition-colors ${
                  editing === key ? 'border-c-accent text-c-accent' : 'border-c-border text-c-text-body hover:border-c-accent hover:text-c-accent'
                }`}
              >
                板の設定
              </button>
              <button
                type="button"
                className={ICON_BTN}
                title={zone === FAV ? 'お気に入りから外す' : 'このフォルダから外す'}
                onClick={() => (zone === FAV ? props.onRemoveFavorite(url) : props.onFolderOp({ op: 'remove', id: zone, url }))}
              >
                <span className="material-symbols-outlined text-base">close</span>
              </button>
              <DragHandle handle={handle} />
            </div>
            {editing === key && <BoardMetaEditor board={b} meta={meta} onChange={(m) => props.setMeta(url, m)} />}
          </div>
        )
      }}
    />
  )
}
