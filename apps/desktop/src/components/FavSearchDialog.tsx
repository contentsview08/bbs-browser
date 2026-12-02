// お気に入り板からスレ検索(スマホのアプリの ui/FavSearch.kt と同じ): 言葉を入れると、お気に入りの板のスレ一覧を全部取って(同時に 4 板まで)、
// スレタイに語を全部含むスレを板ごとに並べる。押すとそのスレを開く(Ctrl で新しいタブ)
import { useEffect, useRef, useState } from 'react'
import type { Board, ThreadSummary } from '@bbs-browser/connectors'
import { ManagerDialog } from './SettingParts'
import { INPUT, BTN_PRIMARY } from './DialogParts'
import BoardIcon from './BoardIcon'
import { matchesTerms, searchTerms } from '../utils/searchTerms'
import { relativeTime } from '../utils/thread'

interface Hit {
  board: Board
  threads: ThreadSummary[]
  /** 一覧を取れなかった理由 */
  failed?: string
}

const PARALLEL = 4

export default function FavSearchDialog(props: {
  favorites: Board[]
  /** 板のスレ一覧を取る(App の connector.listThreads) */
  fetch: (b: Board) => Promise<ThreadSummary[]>
  onOpen: (t: ThreadSummary, newTab?: boolean) => void
  onClose: () => void
  /** 板名の別名(boardMeta の alias) */
  nameOf?: (b: Board) => string
}) {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Hit[]>()
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [total, setTotal] = useState(0)
  /** 走っている検索の番号。新しく始めたら前の結果は捨てる */
  const gen = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => inputRef.current?.focus(), [])
  useEffect(
    () => () => {
      gen.current++
    },
    [],
  )

  const search = async () => {
    const terms = searchTerms(query)
    if (terms.length === 0) return
    const my = ++gen.current
    const boards = props.favorites
    setHits([])
    setTotal(0)
    setProgress({ done: 0, total: boards.length })
    // お気に入りの並びのまま結果を出す。取れた順ではなく、板の順の位置に埋める
    const slots: (Hit | undefined)[] = boards.map(() => undefined)
    let next = 0
    let done = 0
    let found = 0
    const worker = async () => {
      for (;;) {
        const i = next++
        if (i >= boards.length) return
        const b = boards[i]
        let hit: Hit
        try {
          const list = await props.fetch(b)
          hit = { board: b, threads: list.filter((t) => matchesTerms(t.title, terms)) }
        } catch (e) {
          hit = { board: b, threads: [], failed: e instanceof Error ? e.message : String(e) }
        }
        if (my !== gen.current) return
        slots[i] = hit
        done++
        found += hit.threads.length
        setTotal(found)
        setProgress({ done, total: boards.length })
        setHits(slots.filter((h): h is Hit => !!h && (h.threads.length > 0 || !!h.failed)))
      }
    }
    await Promise.all(Array.from({ length: Math.min(PARALLEL, boards.length) }, worker))
    if (my === gen.current) setProgress(undefined)
  }

  const nameOf = (b: Board) => props.nameOf?.(b) ?? b.name
  return (
    <ManagerDialog title="お気に入り板からスレ検索" onClose={props.onClose} wide closeOnBackdrop>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="スレタイの言葉(空白で区切ると全部を含む)"
          className={`${INPUT} flex-1`}
          spellCheck={false}
        />
        <button type="submit" className={BTN_PRIMARY} disabled={searchTerms(query).length === 0 || props.favorites.length === 0}>
          探す
        </button>
      </form>
      <p className="mt-1.5 text-[11px] text-c-text-muted">
        {props.favorites.length === 0
          ? 'お気に入りの板がありません'
          : progress
            ? `${progress.done} / ${progress.total} 板を見ました… ${total} スレ`
            : hits
              ? `${total} スレが見つかりました`
              : `お気に入りの板(${props.favorites.length} 板)のスレ一覧を取って、スレタイで探します`}
      </p>
      {progress && (
        <div className="mt-2 h-1 rounded bg-c-surface2 overflow-hidden">
          <div className="h-full bg-c-accent transition-[width]" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
        </div>
      )}
      <div className="mt-3 max-h-[60vh] overflow-y-auto custom-scrollbar -mx-1 px-1">
        {hits?.map((h) => (
          <div key={h.board.url} className="mb-3">
            <p className="sticky top-0 z-[1] flex items-center gap-1.5 py-1 text-xs font-bold text-c-accent bg-c-surface">
              <BoardIcon boardUrl={h.board.url} size={14} />
              {nameOf(h.board)}
              <span className="font-normal text-c-text-muted">({h.failed ? '取れませんでした' : h.threads.length})</span>
            </p>
            {h.failed && <p className="px-2 py-1 text-xs text-c-heat-very-hot break-all">{h.failed}</p>}
            {h.threads.map((t) => (
              <button
                key={`${t.boardUrl}${t.key}`}
                type="button"
                onClick={(e) => props.onOpen(t, e.ctrlKey || e.metaKey)}
                className="w-full text-left px-2 py-1.5 rounded hover:bg-c-surface2"
                title="開く(Ctrl で新しいタブ)"
              >
                <span className="block text-sm text-c-text-strong leading-snug">{t.title || t.key}</span>
                <span className="block text-[11px] text-c-text-muted tabular-nums">
                  {t.postCount}レス{t.createdAt ? ` ・ ${relativeTime(t.createdAt)}` : ''}
                </span>
              </button>
            ))}
          </div>
        ))}
        {hits && hits.length === 0 && !progress && <p className="py-6 text-sm text-c-text-muted text-center">見つかりませんでした</p>}
      </div>
    </ManagerDialog>
  )
}
