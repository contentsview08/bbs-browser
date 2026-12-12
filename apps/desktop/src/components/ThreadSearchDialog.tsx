// スレ検索(スマホのアプリの ui/FavSearch.kt と同じ考え方)。いくつかの検索先(お気に入り板・5ch 全板・…)を束ねた 1 つの検索。
// 範囲(どの検索先で探すか)は検索欄の横から選ぶ。結果は検索先ごとに分けず 1 本の一覧にし、同じスレは 1 つにまとめる。
// 行にはスレタイと「サイト・板・レス数・立った時期」。押すとそのスレを開く(Ctrl で新しいタブ)
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Board, Ff5chHit, ThreadSummary } from '@bbs-browser/connectors'
import { ManagerDialog } from './SettingParts'
import { matchesTerms, searchTerms } from '../utils/searchTerms'
import { normalizeForSearch } from '../utils/postBody'
import { relativeTime } from '../utils/thread'
import { boardsOfHits, filterHits, hitKey, mergeHits, MIN_POSTS_CHOICES, NO_FILTER, SEARCH_SOURCES, siteLabel, sortHits, splitThreadUrl, type HitFilter, type SearchHit, type SearchSort } from '../utils/threadSearch'

/** お気に入り板のスレ一覧を同時に取る数 */
const PARALLEL = 4

export default function ThreadSearchDialog(props: {
  favorites: Board[]
  /** 板のスレ一覧を取る(App の connector.listThreads) */
  fetchBoard: (b: Board) => Promise<ThreadSummary[]>
  /** 5ch 全体のスレタイ検索(ff5ch の RSS) */
  search5ch: (query: string) => Promise<Ff5chHit[]>
  /** 板名の別名(boardMeta の alias) */
  nameOf: (b: Board) => string
  /** 範囲(検索先の id)。設定に覚える */
  sources: string[]
  onSourcesChange: (sources: string[]) => void
  onOpenThread: (t: ThreadSummary, newTab?: boolean) => void
  onOpenUrl: (url: string, newTab?: boolean) => void
  /** 開いたらすぐ探す言葉 */
  initialQuery?: string
  onClose: () => void
}) {
  const [query, setQuery] = useState(props.initialQuery ?? '')
  const [hits, setHits] = useState<SearchHit[]>()
  const [sort, setSort] = useState<SearchSort>('new')
  const [filter, setFilter] = useState<HitFilter>(NO_FILTER)
  /** 走っている検索先の進み具合(お気に入り板は板の数) */
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [errors, setErrors] = useState<string[]>([])
  const [scopeOpen, setScopeOpen] = useState(false)
  /** いま探している言葉(色を付けるため。打ち直しても、探し直すまでは前の言葉で) */
  const [terms, setTerms] = useState<string[]>([])
  const gen = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => inputRef.current?.focus(), [])
  useEffect(
    () => () => {
      gen.current++
    },
    [],
  )
  useEffect(() => {
    if (props.initialQuery?.trim()) void search()
    // 開いたときだけ
  }, [])

  const search = async () => {
    const t = searchTerms(query)
    if (t.length === 0 || props.sources.length === 0) return
    const my = ++gen.current
    setTerms(t)
    setHits([])
    // 探し直したら板の絞り込みは外す(言葉が変われば出てくる板も変わる)。レス数の下限は残す
    setFilter((f) => ({ ...f, board: '' }))
    setErrors([])
    const add = (list: SearchHit[]) => my === gen.current && setHits((h) => mergeHits(h ?? [], list))
    const fail = (what: string) => my === gen.current && setErrors((e) => [...e, what])
    const tasks: Promise<void>[] = []
    let done = 0
    let total = 0
    const step = () => my === gen.current && setProgress({ done, total })
    // お気に入り板: 板ごとにスレ一覧を取り、スレタイに語を全部含むもの
    if (props.sources.includes('favorites')) {
      const boards = props.favorites
      total += boards.length
      let next = 0
      const worker = async () => {
        for (;;) {
          const i = next++
          if (i >= boards.length) return
          const b = boards[i]
          try {
            const list = await props.fetchBoard(b)
            add(
              list
                .filter((x) => matchesTerms(x.title, t))
                .map((x) => ({
                  key: hitKey(x.boardUrl, x.key),
                  title: x.title || x.key,
                  thread: x,
                  boardName: props.nameOf(b),
                  site: siteLabel(b.url),
                  postCount: x.postCount,
                  createdAt: x.createdAt?.getTime(),
                })),
            )
          } catch {
            fail(props.nameOf(b))
          }
          done++
          step()
        }
      }
      tasks.push(Promise.all(Array.from({ length: Math.min(PARALLEL, boards.length) }, worker)).then(() => undefined))
    }
    // 5ch 全板(ff5ch の RSS)
    if (props.sources.includes('ff5ch')) {
      total++
      tasks.push(
        props
          .search5ch(query)
          .then(
            (list) =>
              add(
                list.flatMap((h) => {
                  const p = splitThreadUrl(h.url)
                  return p ? [{ key: hitKey(p.boardUrl, p.key), title: h.title, url: h.url, boardName: h.boardName, site: siteLabel(h.url), postCount: h.postCount, createdAt: h.createdAt }] : []
                }),
              ),
            () => fail('5ch 全板'),
          )
          .then(() => undefined)
          .finally(() => {
            done++
            step()
          }),
      )
    }
    step()
    await Promise.all(tasks)
    if (my === gen.current) setProgress(undefined)
  }

  // 絞り込みの板の選び先は、絞る前の結果から作る(選んでいる板が結果から消えたら、すべてに戻す)
  const boards = useMemo(() => (hits ? boardsOfHits(hits) : []), [hits])
  const board = filter.board && boards.some((b) => b.key === filter.board) ? filter.board : ''
  const shown = useMemo(() => (hits ? sortHits(filterHits(hits, { ...filter, board }), sort) : undefined), [hits, sort, filter, board])
  const filtered = !!hits && (board !== '' || filter.minPosts > 0)
  const running = progress !== undefined
  const sourceNames = SEARCH_SOURCES.filter((s) => props.sources.includes(s.id)).map((s) => s.name)
  const toggleSource = (id: string) => {
    const next = props.sources.includes(id) ? props.sources.filter((x) => x !== id) : [...props.sources, id]
    // 1 つも選んでいない形にはしない
    if (next.length > 0) props.onSourcesChange(next)
  }

  return (
    <ManagerDialog title="スレ検索" onClose={props.onClose} wide closeOnBackdrop>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        {/* 検索欄(丸い枠。左に虫眼鏡、右に消す) */}
        <div className="flex-1 min-w-0 flex items-center gap-2 h-11 px-4 rounded-full bg-c-surface2 border border-transparent focus-within:border-c-accent focus-within:bg-c-surface transition-colors">
          <span className="material-symbols-outlined text-xl text-c-text-muted">search</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="スレタイで探す(空白で区切ると全部を含む)"
            className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-c-text-strong placeholder:text-c-text-muted"
            spellCheck={false}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="text-c-text-muted hover:text-c-text-strong" title="消す">
              <span className="material-symbols-outlined text-lg leading-none">close</span>
            </button>
          )}
        </div>
        {/* 範囲(どの検索先で探すか) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setScopeOpen((v) => !v)}
            className={`h-11 flex items-center gap-1.5 px-4 rounded-full border text-sm transition-colors ${scopeOpen ? 'border-c-accent text-c-accent' : 'border-c-border text-c-text-body hover:border-c-accent'}`}
            title="検索範囲"
          >
            <span className="material-symbols-outlined text-lg leading-none">tune</span>
            <span className="max-w-[12em] truncate">{sourceNames.join('・')}</span>
            <span className="material-symbols-outlined text-base leading-none">expand_more</span>
          </button>
          {scopeOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setScopeOpen(false)} />
              <div className="absolute right-0 top-full mt-2 z-20 w-80 p-2 rounded-2xl border border-c-border bg-c-surface shadow-xl">
                <p className="px-3 pt-1 pb-2 text-[11px] font-bold text-c-text-muted">検索範囲</p>
                {SEARCH_SOURCES.map((s) => {
                  const on = props.sources.includes(s.id)
                  return (
                    <button key={s.id} type="button" onClick={() => toggleSource(s.id)} className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-c-surface2">
                      <span className={`material-symbols-outlined text-xl leading-none mt-0.5 ${on ? 'text-c-accent fill' : 'text-c-text-muted'}`}>{on ? 'check_box' : 'check_box_outline_blank'}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-c-text-strong">{s.name}</span>
                        <span className="block text-[11px] text-c-text-muted leading-snug">{s.note}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>
        <button
          type="submit"
          disabled={searchTerms(query).length === 0}
          className="h-11 px-5 rounded-full font-bold text-sm disabled:opacity-40 transition-opacity"
          style={{ background: 'var(--c-accent)', color: 'var(--c-accent-text)' }}
        >
          探す
        </button>
      </form>

      {/* 進み具合(細い帯)と、件数・並び */}
      <div className="mt-3 h-0.5 rounded bg-c-surface2 overflow-hidden">
        {running && <div className="h-full bg-c-accent transition-[width] duration-300" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />}
      </div>
      {/* 絞り込みと並べ方の帯(検索欄と一覧の間)。板・レス数の下限で絞り、新しい順・古い順・レス数順に並べる */}
      {shown && hits && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <FilterSelect
            icon="forum"
            active={board !== ''}
            value={board}
            onChange={(v) => setFilter((f) => ({ ...f, board: v }))}
            options={[{ value: '', label: `すべての板(${hits.length})` }, ...boards.map((b) => ({ value: b.key, label: `${b.name}・${b.site}(${b.count})` }))]}
            title="板で絞る"
          />
          <FilterSelect
            icon="chat_bubble"
            active={filter.minPosts > 0}
            value={String(filter.minPosts)}
            onChange={(v) => setFilter((f) => ({ ...f, minPosts: Number(v) }))}
            options={MIN_POSTS_CHOICES.map((n) => ({ value: String(n), label: n === 0 ? 'レス数: 下限なし' : `${n} レス以上` }))}
            title="レス数の下限"
          />
          {filtered && (
            <button type="button" onClick={() => setFilter(NO_FILTER)} className="text-xs text-c-link hover:underline">
              絞り込みを外す
            </button>
          )}
          <span className="flex-1" />
          <span className="text-xs text-c-text-muted tabular-nums">
            {running ? '探しています… ' : ''}
            {filtered ? `${shown.length} / ${hits.length} 件` : `${shown.length} 件`}
          </span>
          <div className="flex p-0.5 rounded-full bg-c-surface2">
            {(
              [
                ['new', '新しい順'],
                ['old', '古い順'],
                ['posts', 'レス数順'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSort(k)}
                className={`px-3 py-1 rounded-full text-xs transition-colors ${sort === k ? 'bg-c-surface text-c-text-strong font-bold shadow-sm' : 'text-c-text-muted hover:text-c-text-body'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2 max-h-[60vh] overflow-y-auto custom-scrollbar -mx-2 px-2">
        {!shown && (
          <div className="py-14 flex flex-col items-center gap-2 text-c-text-muted">
            <span className="material-symbols-outlined text-5xl opacity-40">manage_search</span>
            <p className="text-sm">{sourceNames.join('・')}から、スレタイで探します</p>
          </div>
        )}
        {shown && shown.length === 0 && !running && (
          <div className="py-14 flex flex-col items-center gap-2 text-c-text-muted">
            <span className="material-symbols-outlined text-5xl opacity-40">{filtered ? 'filter_alt_off' : 'search_off'}</span>
            <p className="text-sm">{filtered ? `絞り込みに合うものがありません(全部で ${hits?.length ?? 0} 件)` : '見つかりませんでした'}</p>
          </div>
        )}
        {shown?.map((h) => (
          <button
            key={h.key}
            type="button"
            onClick={(e) => (h.thread ? props.onOpenThread(h.thread, e.ctrlKey || e.metaKey) : h.url && props.onOpenUrl(h.url, e.ctrlKey || e.metaKey))}
            className="group w-full text-left px-3 py-2.5 rounded-xl hover:bg-c-surface2 transition-colors"
            title="開く(Ctrl で新しいタブ)"
          >
            <span className="block text-[15px] font-medium text-c-text-strong leading-snug line-clamp-2">{highlight(h.title, terms)}</span>
            <span className="mt-1 flex items-center gap-1.5 text-[11px] text-c-text-muted tabular-nums">
              <span className="px-1.5 py-px rounded-md bg-c-surface2 group-hover:bg-c-surface text-c-text-body font-medium">{h.site}</span>
              {h.boardName && <span className="truncate">{h.boardName}</span>}
              {h.postCount !== undefined && <span>・ {h.postCount} レス</span>}
              {h.createdAt !== undefined && <span>・ {relativeTime(new Date(h.createdAt))}</span>}
            </span>
          </button>
        ))}
        {errors.length > 0 && !running && <p className="mt-3 px-3 text-[11px] text-c-text-muted">取れなかったもの: {errors.join('・')}</p>}
      </div>
    </ManagerDialog>
  )
}

/** 絞り込みの選び先(丸い枠の select。OS の選び方のまま使う)。絞っているときは差し色の枠 */
function FilterSelect(props: { icon: string; active: boolean; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; title: string }) {
  return (
    <label
      title={props.title}
      className={`relative flex items-center gap-1 h-8 pl-2.5 pr-1 rounded-full border text-xs transition-colors ${
        props.active ? 'border-c-accent text-c-accent bg-c-surface2' : 'border-c-border text-c-text-body hover:bg-c-surface2'
      }`}
    >
      <span className="material-symbols-outlined text-base leading-none">{props.icon}</span>
      <select value={props.value} onChange={(e) => props.onChange(e.target.value)} className="max-w-[14rem] bg-transparent outline-none cursor-pointer pr-1 text-inherit">
        {props.options.map((o) => (
          <option key={o.value} value={o.value} className="text-c-text-body bg-c-surface">
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** スレタイの中の、探した言葉を差し色に(全角・半角などの違いはならして当てる) */
function highlight(title: string, terms: string[]): ReactNode {
  if (terms.length === 0) return title
  const norm = normalizeForSearch(title)
  // ならしても長さが変わる文字があると位置がずれるので、そのときは色を付けない
  if (norm.length !== title.length) return title
  const marks = new Array<boolean>(title.length).fill(false)
  for (const t of terms) {
    for (let i = norm.indexOf(t); i >= 0 && t; i = norm.indexOf(t, i + t.length)) marks.fill(true, i, i + t.length)
  }
  const out: ReactNode[] = []
  let i = 0
  while (i < title.length) {
    let j = i
    while (j < title.length && marks[j] === marks[i]) j++
    const part = title.slice(i, j)
    out.push(marks[i] ? <span key={i} className="text-c-accent">{part}</span> : <Fragment key={i}>{part}</Fragment>)
    i = j
  }
  return out
}
