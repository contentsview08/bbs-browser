// スレ検索(スマホのアプリの ui/FavSearch.kt と同じ): 言葉を入れると、お気に入りの板のスレ一覧を全部取って(同時に 4 板まで)、
// スレタイに語を全部含むスレを板ごとに並べる。「5ch 全板にも広げる」がオンなら、5ch 全体のスレタイ検索(ff5ch の RSS)の結果も下に並べる。
// 押すとそのスレを開く(Ctrl で新しいタブ)
import { useEffect, useRef, useState } from 'react'
import type { Board, ThreadSummary } from '@bbs-browser/connectors'
import { ManagerDialog } from './SettingParts'
import { INPUT, BTN_PRIMARY } from './DialogParts'
import BoardIcon from './BoardIcon'
import { matchesTerms, searchTerms } from '../utils/searchTerms'
import { relativeTime } from '../utils/thread'
import type { Ff5chHit } from '@bbs-browser/connectors'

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
  /** 5ch 全体のスレタイ検索(ff5ch の RSS)。結果のスレを開くのは onOpenUrl */
  search5ch: (query: string) => Promise<Ff5chHit[]>
  onOpenUrl: (url: string, newTab?: boolean) => void
  /** 5ch 全板にも広げるか(設定に覚える) */
  wide: boolean
  onWideChange: (on: boolean) => void
  /** 開いたらすぐ探す言葉(板の中のスレッド検索の「5ch 全体で探す」から) */
  initialQuery?: string
}) {
  const [query, setQuery] = useState(props.initialQuery ?? '')
  /** 5ch 全体の結果。取れなかったときは理由 */
  const [wideHits, setWideHits] = useState<{ hits: Ff5chHit[]; failed?: string; loading?: boolean }>()
  const [hits, setHits] = useState<Hit[]>()
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [total, setTotal] = useState(0)
  /** 走っている検索の番号。新しく始めたら前の結果は捨てる */
  const gen = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => inputRef.current?.focus(), [])
  // 言葉を渡されて開いたら、すぐ探す
  useEffect(() => {
    if (props.initialQuery?.trim()) void search()
    // 開いたときだけ
  }, [])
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
    // 5ch 全体(押したときだけ取りに行く)。お気に入り板の検索と並べて走らせる
    if (props.wide) {
      setWideHits({ hits: [], loading: true })
      void props.search5ch(query).then(
        (hits) => my === gen.current && setWideHits({ hits }),
        (e: unknown) => my === gen.current && setWideHits({ hits: [], failed: e instanceof Error ? e.message : String(e) }),
      )
    } else setWideHits(undefined)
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
    <ManagerDialog title="スレ検索" onClose={props.onClose} wide closeOnBackdrop>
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
        <button type="submit" className={BTN_PRIMARY} disabled={searchTerms(query).length === 0 || (props.favorites.length === 0 && !props.wide)}>
          探す
        </button>
      </form>
      <label className="mt-2 flex items-center gap-2 text-sm text-c-text-body cursor-pointer select-none">
        <input type="checkbox" checked={props.wide} onChange={(e) => props.onWideChange(e.target.checked)} />
        5ch 全板にも広げる
        <span className="text-[11px] text-c-text-muted">(ff5ch のスレタイ検索。探すときだけ取りに行きます)</span>
      </label>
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
        {hits && hits.length === 0 && !progress && !wideHits && <p className="py-6 text-sm text-c-text-muted text-center">見つかりませんでした</p>}
        {/* 5ch 全体(ff5ch)。板の名前を添えて並べる */}
        {wideHits && (
          <div className="mb-3">
            <p className="sticky top-0 z-[1] flex items-center gap-1.5 py-1 text-xs font-bold text-c-accent bg-c-surface">
              <span className="material-symbols-outlined text-sm">travel_explore</span>
              5ch 全体
              <span className="font-normal text-c-text-muted">({wideHits.loading ? '探しています…' : wideHits.failed ? '取れませんでした' : wideHits.hits.length})</span>
              <span className="ml-auto font-normal text-[10px] text-c-text-muted">ff5ch</span>
            </p>
            {wideHits.failed && <p className="px-2 py-1 text-xs text-c-heat-very-hot break-all">{wideHits.failed}</p>}
            {!wideHits.loading && !wideHits.failed && wideHits.hits.length === 0 && <p className="px-2 py-1 text-xs text-c-text-muted">見つかりませんでした</p>}
            {wideHits.hits.map((h) => (
              <button
                key={h.url}
                type="button"
                onClick={(e) => props.onOpenUrl(h.url, e.ctrlKey || e.metaKey)}
                className="w-full text-left px-2 py-1.5 rounded hover:bg-c-surface2"
                title="開く(Ctrl で新しいタブ)"
              >
                <span className="block text-sm text-c-text-strong leading-snug">{h.title}</span>
                <span className="block text-[11px] text-c-text-muted tabular-nums">
                  {[h.boardName, h.postCount !== undefined ? `${h.postCount}レス` : undefined, h.createdAt ? relativeTime(new Date(h.createdAt)) : undefined].filter(Boolean).join(' ・ ')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </ManagerDialog>
  )
}
