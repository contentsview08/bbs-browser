// 設定の「板の登録」(お気に入り板と、自分で作った板のフォルダ)と「BBS メニュー」。

import { useEffect, useState } from 'react'
import type { Board } from '@bbs-browser/connectors'
import type { BoardFolder } from '@bbs-browser/logstore'
import type { FolderOp } from '../../utils/folders'
import { FOLDER_NAME_MAX } from '../FolderDialogs'
import type { BoardMeta } from '../../ui/settings'
import { DragHandle, DragList } from '../DragSort'
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY, ICON_BTN, INPUT } from '../DialogParts'
import BoardIcon from '../BoardIcon'
import { type SettingsProps, Section, withBoardMeta, BoardMetaEditor } from './common'

export function BoardsTab(
  props: Pick<
    SettingsProps,
    | 'favorites'
    | 'folders'
    | 'onFolderOp'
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
      {part !== 'menus' && <Section title="お気に入り" note="左のメニューの「お気に入り板」に並ぶ板です。右のつまみをつかんで並べ替えられます。足すのは「板一覧」で ☆ を押すか、板の URL を貼って">
        <div className="mb-3">
          <DragList
            items={props.favorites.map((b) => b.url)}
            onChange={props.onReorderFavorites}
            render={(url, handle, dragging) => {
              const b = props.favorites.find((f) => f.url === url)!
              return (
                <div className={`rounded-lg border border-c-border ${dragging ? 'bg-c-surface2' : 'bg-c-surface'}`}>
                  <div className="flex items-center gap-3 px-3 py-1.5 text-sm">
                    <BoardIcon boardUrl={b.url} override={metaOf(b.url).icon} />
                    <span className="text-c-text-strong">{metaOf(b.url).alias || b.name}</span>
                    {metaOf(b.url).alias && <span className="text-xs text-c-text-muted">({b.name})</span>}
                    <span className="flex-1 min-w-0 truncate text-xs text-c-text-muted">{b.url}</span>
                    <button
                      type="button"
                      onClick={() => setEditing((e) => (e === b.url ? undefined : b.url))}
                      className={`px-2 py-0.5 text-xs border rounded-[var(--btn-radius)] transition-colors ${
                        editing === b.url ? 'border-c-accent text-c-accent' : 'border-c-border text-c-text-body hover:border-c-accent hover:text-c-accent'
                      }`}
                    >
                      板の設定
                    </button>
                    <button type="button" className={ICON_BTN} title="外す" onClick={() => props.onRemoveFavorite(b.url)}>
                      <span className="material-symbols-outlined text-base">delete</span>
                    </button>
                    <DragHandle handle={handle} />
                  </div>
                  {editing === b.url && <BoardMetaEditor board={b} meta={metaOf(b.url)} onChange={(m) => setMeta(b.url, m)} />}
                </div>
              )
            }}
          />
          {props.favorites.length === 0 && <p className="px-3 py-2 text-sm text-c-text-muted">まだありません</p>}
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
          {props.folders.map((f, i) => (
            <FolderSection
              key={f.id}
              folder={f}
              first={i === 0}
              last={i === props.folders.length - 1}
              favorites={props.favorites}
              metaOf={metaOf}
              setMeta={setMeta}
              onOp={props.onFolderOp}
              onMove={(d) => {
                const ids = props.folders.map((x) => x.id)
                ids.splice(i, 1)
                ids.splice(i + d, 0, f.id)
                props.onFolderOp({ op: 'reorderFolders', ids })
              }}
            />
          ))}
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

/** 自分で作ったフォルダ 1 つ: 名前を変える・上下に動かす・消す、中の板を並べ替える・外す・板の設定、お気に入りの板から入れる */
function FolderSection(props: {
  folder: BoardFolder
  first: boolean
  last: boolean
  favorites: Board[]
  metaOf: (url: string) => BoardMeta
  setMeta: (url: string, m: BoardMeta) => void
  onOp: (o: FolderOp) => void
  onMove: (delta: -1 | 1) => void
}) {
  const f = props.folder
  const [name, setName] = useState(f.name)
  const [editing, setEditing] = useState<string>()
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => setName(f.name), [f.name])
  const commitName = () => {
    const n = name.trim().slice(0, FOLDER_NAME_MAX)
    if (n && n !== f.name) props.onOp({ op: 'rename', id: f.id, name: n })
    else setName(f.name)
  }
  // お気に入りの板のうち、まだこのフォルダに入っていないもの
  const addable = props.favorites.filter((b) => !f.boards.some((x) => x.url === b.url))
  return (
    <Section title={`フォルダ: ${f.name}`}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          maxLength={FOLDER_NAME_MAX}
          className={`${INPUT} w-[14em]`}
          title="フォルダの名前"
        />
        <button type="button" className={ICON_BTN} title="上へ" disabled={props.first} onClick={() => props.onMove(-1)}>
          <span className="material-symbols-outlined text-base">arrow_upward</span>
        </button>
        <button type="button" className={ICON_BTN} title="下へ" disabled={props.last} onClick={() => props.onMove(1)}>
          <span className="material-symbols-outlined text-base">arrow_downward</span>
        </button>
        <span className="flex-1" />
        {confirmDelete ? (
          <>
            <span className="text-xs text-c-text-muted">中の板はお気に入りからは消えません</span>
            <button type="button" className={`${BTN_DANGER} bg-c-heat-very-hot`} onClick={() => props.onOp({ op: 'delete', id: f.id })}>
              消す
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => setConfirmDelete(false)}>
              やめる
            </button>
          </>
        ) : (
          <button type="button" className={BTN_SECONDARY} onClick={() => setConfirmDelete(true)}>
            フォルダを消す
          </button>
        )}
      </div>
      <DragList
        items={f.boards.map((b) => b.url)}
        onChange={(urls) => props.onOp({ op: 'reorder', id: f.id, urls })}
        render={(url, handle, dragging) => {
          const b = f.boards.find((x) => x.url === url)!
          const meta = props.metaOf(b.url)
          return (
            <div className={`rounded-lg border border-c-border ${dragging ? 'bg-c-surface2' : 'bg-c-surface'}`}>
              <div className="flex items-center gap-3 px-3 py-1.5 text-sm">
                <BoardIcon boardUrl={b.url} override={meta.icon} />
                <span className="text-c-text-strong">{meta.alias || b.name}</span>
                <span className="flex-1 min-w-0 truncate text-xs text-c-text-muted">{b.url}</span>
                <button
                  type="button"
                  onClick={() => setEditing((e) => (e === b.url ? undefined : b.url))}
                  className={`px-2 py-0.5 text-xs border rounded-[var(--btn-radius)] transition-colors ${
                    editing === b.url ? 'border-c-accent text-c-accent' : 'border-c-border text-c-text-body hover:border-c-accent hover:text-c-accent'
                  }`}
                >
                  板の設定
                </button>
                <button type="button" className={ICON_BTN} title="このフォルダから外す" onClick={() => props.onOp({ op: 'remove', id: f.id, url: b.url })}>
                  <span className="material-symbols-outlined text-base">delete</span>
                </button>
                <DragHandle handle={handle} />
              </div>
              {editing === b.url && <BoardMetaEditor board={b} meta={meta} onChange={(m) => props.setMeta(b.url, m)} />}
            </div>
          )
        }}
      />
      {f.boards.length === 0 && <p className="px-3 py-2 text-sm text-c-text-muted">まだありません。スレ一覧の ︙ の「フォルダに入れる」か、下のお気に入りの板から入れられます</p>}
      {addable.length > 0 && (
        <select
          className={`${INPUT} mt-2 w-full`}
          value=""
          onChange={(e) => {
            const b = addable.find((x) => x.url === e.target.value)
            if (b) props.onOp({ op: 'add', id: f.id, board: b })
          }}
        >
          <option value="">お気に入りの板から入れる…</option>
          {addable.map((b) => (
            <option key={b.url} value={b.url}>
              {props.metaOf(b.url).alias || b.name}
            </option>
          ))}
        </select>
      )}
    </Section>
  )
}
