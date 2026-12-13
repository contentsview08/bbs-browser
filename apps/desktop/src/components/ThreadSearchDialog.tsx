// スレ検索(スマホのアプリの ui/FavSearch.kt と同じ考え方)。いくつかの検索先(お気に入り板・5ch 全板・…)を束ねた 1 つの検索。
// 範囲(どの検索先で探すか)は検索欄の横から選ぶ。結果は検索先ごとに分けず 1 本の一覧にし、同じスレは 1 つにまとめる。
// 行にはスレタイと「サイト・板・レス数・立った時期」。押すとそのスレを開く(Ctrl で新しいタブ)。↑↓ で選び Enter で開く。
// 結果は窓を閉じても覚えておき(アプリを閉じるまで)、言葉を渡されずに開いたら続きから出す
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Board, Ff5chHit, ThreadSummary } from '@bbs-browser/connectors'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBackdropClose } from '../hooks/useDialogClose'
import { isMobile } from '../utils/platform'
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
  // 言葉を渡されずに開いたら、前の検索の続き(結果・並べ方・絞り込み・位置)から
  const [restored] = useState(() => (props.initialQuery?.trim() ? undefined : lastSearch))
  const [query, setQuery] = useState(props.initialQuery ?? restored?.query ?? '')
  const [hits, setHits] = useState<SearchHit[] | undefined>(restored?.hits)
  const [sort, setSort] = useState<SearchSort>(restored?.sort ?? 'new')
  const [filter, setFilter] = useState<HitFilter>(restored?.filter ?? NO_FILTER)
  /** 走っている検索先の進み具合(お気に入り板は板の数) */
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [errors, setErrors] = useState<string[]>(restored?.errors ?? [])
  /** いま探している言葉(色を付けるため。打ち直しても、探し直すまでは前の言葉で) */
  const [terms, setTerms] = useState<string[]>(restored?.terms ?? [])
  const gen = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
    // 続きから開いたときは、言葉を選んだ形に(打てばすぐ置き換わる)
    if (restored) inputRef.current?.select()
  }, [])
  useEffect(
    () => () => {
      gen.current++
    },
    [],
  )
  useEffect(() => {
    // 言葉を渡されたとき・前の検索が途中で閉じられていたとき(足りない結果を全部のように見せない)は、探し直す
    if (props.initialQuery?.trim() || restored?.partial) void search()
    // 開いたときだけ
  }, [])

  const search = async () => {
    const t = searchTerms(query)
    if (t.length === 0 || props.sources.length === 0) return
    const my = ++gen.current
    setTerms(t)
    setHits([])
    setCursor(-1)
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

  // ↑↓ で選ぶ行(-1 は選んでいない)。マウスを乗せただけでは選ばない(Enter が探し直しでなく、その行を開くことになるので)。
  // 探し直したとき(search)・絞り込み・並べ方が変わったときに外す。結果が届くたびには外さない(選んだ行で Enter を押したら開くように)
  const [cursor, setCursor] = useState(-1)
  useEffect(() => setCursor(-1), [sort, filter])
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cursor >= 0) listRef.current?.querySelector(`[data-row="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor])
  const open = (h: SearchHit, newTab: boolean) => (h.thread ? props.onOpenThread(h.thread, newTab) : h.url && props.onOpenUrl(h.url, newTab))

  // 閉じるとき(スレを開いて閉じたときも)、結果をとっておく。次に開いたら続きから
  const snap = useRef<LastSearch>(undefined)
  snap.current = hits ? { query, hits, sort, filter, terms, errors, scrollTop: listRef.current?.scrollTop ?? 0, partial: progress !== undefined } : undefined
  useEffect(() => {
    if (restored?.scrollTop && listRef.current) listRef.current.scrollTop = restored.scrollTop
    return () => {
      if (snap.current) lastSearch = { ...snap.current, scrollTop: listRef.current?.scrollTop ?? snap.current.scrollTop }
    }
  }, [])

  const boxRef = useRef<HTMLDivElement>(null)
  useFocusTrap(boxRef, props.onClose)
  const backdrop = useBackdropClose(props.onClose)
  const sortLabel = SORTS.find(([k]) => k === sort)?.[1] ?? ''

  return createPortal(
    <div className={`fixed inset-0 z-[9700] bg-black/45 backdrop-blur-[2px] flex justify-center ${isMobile ? '' : 'items-start pt-[8vh] px-6 pb-6'}`} {...backdrop}>
      <div
        ref={boxRef}
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col bg-c-surface overflow-hidden ${isMobile ? 'w-full h-full' : 'w-full max-w-3xl max-h-[84vh] rounded-2xl border border-c-border shadow-2xl rise-in'}`}
      >
        {/* 検索欄(大きく 1 本。右に範囲)。下の線が進み具合 */}
        <form
          className="relative flex items-center gap-3 h-16 pl-5 pr-3 border-b border-c-border"
          onSubmit={(e) => {
            e.preventDefault()
            void search()
          }}
        >
          <span className={`material-symbols-outlined text-2xl ${running ? 'text-c-accent animate-pulse' : 'text-c-text-muted'}`}>search</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            // 打ったら行の選びを外す(言葉を足して Enter で探し直せるように)
            onChange={(e) => (setQuery(e.target.value), setCursor(-1))}
            onKeyDown={(e) => {
              if (!shown || shown.length === 0 || e.nativeEvent.isComposing) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                const d = e.key === 'ArrowDown' ? 1 : -1
                setCursor((c) => Math.max(-1, Math.min(shown.length - 1, c + d)))
              } else if (e.key === 'Enter' && cursor >= 0 && shown[cursor]) {
                // 行を選んでいるときの Enter は開く(Ctrl で新しいタブ)
                e.preventDefault()
                open(shown[cursor], e.ctrlKey || e.metaKey)
              }
            }}
            placeholder="スレタイで探す"
            className="flex-1 min-w-0 bg-transparent outline-none text-lg text-c-text-strong placeholder:text-c-text-muted"
            spellCheck={false}
          />
          {query && (
            <button type="button" onClick={() => (setQuery(''), inputRef.current?.focus())} className="w-8 h-8 flex items-center justify-center rounded-full text-c-text-muted hover:text-c-text-strong hover:bg-c-surface2" title="消す">
              <span className="material-symbols-outlined text-lg leading-none">close</span>
            </button>
          )}
          <Popover
            align="right"
            trigger={(on) => (
              <span className={`h-9 flex items-center gap-1.5 pl-3 pr-2 rounded-full text-[13px] transition-colors ${on ? 'bg-c-accent/15 text-c-accent' : 'bg-c-surface2 text-c-text-body hover:text-c-text-strong'}`} title="検索範囲">
                <span className="material-symbols-outlined text-base leading-none">travel_explore</span>
                <span className="max-w-[12em] truncate">{sourceNames.join('・')}</span>
                <span className="material-symbols-outlined text-base leading-none opacity-70">expand_more</span>
              </span>
            )}
          >
            {() => (
              <>
                <p className="px-3 pt-1 pb-2 text-[11px] font-bold text-c-text-muted">検索範囲(いくつでも)</p>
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
              </>
            )}
          </Popover>
          <div className="absolute left-0 right-0 bottom-[-1px] h-0.5 overflow-hidden">
            {running && <div className="h-full bg-c-accent transition-[width] duration-300" style={{ width: `${Math.max(4, (progress.done / Math.max(1, progress.total)) * 100)}%` }} />}
          </div>
        </form>

        {/* 絞り込みと並べ方の帯(検索欄と一覧の間) */}
        {hits && (
          <div className="flex items-center gap-1.5 px-4 py-2 border-b border-c-border">
            <MenuChip
              icon="forum"
              active={board !== ''}
              label={board ? (boards.find((b) => b.key === board)?.name ?? '') : '板'}
              value={board}
              onPick={(v) => setFilter((f) => ({ ...f, board: v }))}
              items={[{ value: '', label: 'すべての板', hint: String(hits.length) }, ...boards.map((b) => ({ value: b.key, label: b.name, sub: b.site, hint: String(b.count) }))]}
            />
            <MenuChip
              icon="chat_bubble"
              active={filter.minPosts > 0}
              label={filter.minPosts > 0 ? `${filter.minPosts} レス以上` : 'レス数'}
              value={String(filter.minPosts)}
              onPick={(v) => setFilter((f) => ({ ...f, minPosts: Number(v) }))}
              items={MIN_POSTS_CHOICES.map((n) => ({ value: String(n), label: n === 0 ? '下限なし' : `${n} レス以上` }))}
            />
            {filtered && (
              <button type="button" onClick={() => setFilter(NO_FILTER)} className="h-8 px-2 rounded-full text-xs text-c-text-muted hover:text-c-text-strong" title="絞り込みを外す">
                <span className="material-symbols-outlined text-base leading-none align-middle">filter_alt_off</span>
              </button>
            )}
            <span className="flex-1" />
            <span className="text-xs text-c-text-muted tabular-nums mr-1">
              {running ? '探しています… ' : ''}
              {filtered ? `${shown?.length ?? 0} / ${hits.length} 件` : `${hits.length} 件`}
            </span>
            <MenuChip
              icon="swap_vert"
              active={false}
              align="right"
              label={sortLabel}
              value={sort}
              onPick={(v) => setSort(v as SearchSort)}
              items={SORTS.map(([k, label]) => ({ value: k, label }))}
            />
          </div>
        )}

        {/* 結果 */}
        <div ref={listRef} className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar py-1.5 ${isMobile ? '' : 'min-h-[18rem]'}`}>
          {!shown && (
            <div className="py-16 flex flex-col items-center gap-3 text-c-text-muted">
              <span className="material-symbols-outlined text-5xl opacity-30">manage_search</span>
              <p className="text-sm">{sourceNames.join('・')}から、スレタイで探します</p>
              <p className="text-[11px] opacity-80">空白で区切ると、全部を含むものだけ</p>
            </div>
          )}
          {shown && shown.length === 0 && !running && (
            <div className="py-16 flex flex-col items-center gap-3 text-c-text-muted">
              <span className="material-symbols-outlined text-5xl opacity-30">{filtered ? 'filter_alt_off' : 'search_off'}</span>
              <p className="text-sm">{filtered ? `絞り込みに合うものがありません(全部で ${hits?.length ?? 0} 件)` : '見つかりませんでした'}</p>
            </div>
          )}
          {shown?.map((h, i) => (
            <button
              key={h.key}
              data-row={i}
              type="button"
              onClick={(e) => open(h, e.ctrlKey || e.metaKey)}
              className={`group relative w-full text-left px-5 py-2.5 transition-colors hover:bg-c-surface2 ${cursor === i ? 'bg-c-surface2' : ''}`}
              title="開く(Ctrl で新しいタブ)"
            >
              <span className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-c-accent transition-opacity ${cursor === i ? 'opacity-100' : 'opacity-0'}`} />
              <span className="block text-[15px] text-c-text-strong leading-snug line-clamp-2">{highlight(h.title, terms)}</span>
              <span className="mt-1 flex items-center gap-2 text-[11px] text-c-text-muted tabular-nums min-w-0">
                <span className="flex-shrink-0 px-1.5 rounded bg-c-surface3 text-c-text-body font-medium leading-[18px]">{h.site}</span>
                {h.boardName && <span className="truncate">{h.boardName}</span>}
                <span className="flex-1" />
                {h.postCount !== undefined && (
                  <span className="flex-shrink-0 flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-[13px] leading-none">chat_bubble</span>
                    {h.postCount}
                  </span>
                )}
                {h.createdAt !== undefined && <span className="flex-shrink-0 w-16 text-right">{relativeTime(new Date(h.createdAt))}</span>}
              </span>
            </button>
          ))}
        </div>

        {/* 下の案内 */}
        {!isMobile && (
          <div className="flex items-center gap-4 px-5 h-9 border-t border-c-border text-[11px] text-c-text-muted">
            {errors.length > 0 && !running ? (
              <span className="truncate" title={errors.join('・')}>
                取れなかったもの: {errors.join('・')}
              </span>
            ) : (
              <>
                <span><Kbd>↑</Kbd><Kbd>↓</Kbd> 選ぶ</span>
                <span><Kbd>Enter</Kbd> 開く</span>
                <span><Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 新しいタブ</span>
              </>
            )}
            <span className="flex-1" />
            <span><Kbd>Esc</Kbd> 閉じる</span>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

const SORTS: [SearchSort, string][] = [
  ['new', '新しい順'],
  ['old', '古い順'],
  ['posts', 'レス数の多い順'],
  ['speed', '勢い順'],
]

/** 前の検索(窓を閉じても、アプリを閉じるまでは覚えておく。スレを開いて戻ってきたとき探し直さなくてよいように) */
interface LastSearch {
  query: string
  hits: SearchHit[]
  sort: SearchSort
  filter: HitFilter
  terms: string[]
  errors: string[]
  scrollTop: number
  /** 探している途中で閉じた(結果が足りない)。続きから開いたら、同じ言葉で探し直す */
  partial: boolean
}
let lastSearch: LastSearch | undefined

function Kbd(props: { children: ReactNode }) {
  return <kbd className="inline-block min-w-[18px] px-1 mx-px rounded border border-c-border bg-c-surface2 text-center font-sans text-[10px] leading-[16px]">{props.children}</kbd>
}

/** 押すと下に小窓を出すボタン(外を押すと閉じる) */
function Popover(props: { trigger: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; width?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="block">
        {props.trigger(open)}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            className={`absolute top-full mt-1.5 z-20 ${props.width ?? 'w-80'} max-h-[50vh] overflow-y-auto custom-scrollbar p-1.5 rounded-2xl border border-c-border bg-c-surface shadow-xl rise-in ${props.align === 'right' ? 'right-0' : 'left-0'}`}
          >
            {props.children(() => setOpen(false))}
          </div>
        </>
      )}
    </div>
  )
}

/** 1 つ選ぶ丸いボタン(絞り込み・並べ方)。選んでいるものに印。絞っているときは差し色 */
function MenuChip(props: {
  icon: string
  label: string
  active: boolean
  value: string
  onPick: (v: string) => void
  items: { value: string; label: string; sub?: string; hint?: string }[]
  align?: 'left' | 'right'
}) {
  return (
    <Popover
      align={props.align}
      width="w-64"
      trigger={(on) => (
        <span
          className={`h-8 flex items-center gap-1 pl-2.5 pr-1.5 rounded-full text-xs transition-colors ${
            props.active ? 'bg-c-accent/15 text-c-accent font-medium' : on ? 'bg-c-surface2 text-c-text-strong' : 'text-c-text-body hover:bg-c-surface2'
          }`}
        >
          <span className="material-symbols-outlined text-[16px] leading-none">{props.icon}</span>
          <span className="max-w-[12em] truncate">{props.label}</span>
          <span className="material-symbols-outlined text-[16px] leading-none opacity-60">expand_more</span>
        </span>
      )}
    >
      {(close) =>
        props.items.map((it) => {
          const on = it.value === props.value
          return (
            <button
              key={it.value}
              type="button"
              onClick={() => (props.onPick(it.value), close())}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-sm hover:bg-c-surface2 ${on ? 'text-c-accent font-medium' : 'text-c-text-body'}`}
            >
              <span className={`material-symbols-outlined text-base leading-none ${on ? '' : 'invisible'}`}>check</span>
              <span className="flex-1 min-w-0 truncate">
                {it.label}
                {it.sub && <span className="ml-1.5 text-[11px] text-c-text-muted">{it.sub}</span>}
              </span>
              {it.hint && <span className="text-[11px] text-c-text-muted tabular-nums">{it.hint}</span>}
            </button>
          )
        })
      }
    </Popover>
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
