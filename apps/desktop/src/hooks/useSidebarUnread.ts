// 左のメニューの未読(PC)。閲覧履歴のうち未読のあるスレを、スマホの allUnread と同じ決め方で出す:
// 「手元のレス数・掲示板で分かった数(とタブのレス数)の多い方 > 既読の位置」。
// 元の閲覧履歴は、手元で 1 件ずつ直すと取りこぼすので、既読を書いた・取り直した・ログを消した、のあとに DB から読み直す
// (スマホが既読・取得のたびに履歴を読み直すのと同じ)。
// 掲示板で分かったレス数は、アプリを閉じても覚えておく(スマホの remoteCounts と同じ。起動してすぐから数が合う)
import { useEffect, useRef, useState } from 'react'
import type { ThreadSummary } from '@bbs-browser/connectors'
import type { HistoryEntry, LogStore } from '@bbs-browser/logstore'
import { unreadCount } from '../utils/unread'
import { threadId } from '../components/ThreadListPanel'

/** 掲示板で分かったレス数(スレの id → 数)を覚える所。この端末だけの便利なので localStorage(読めなければ空から) */
const KNOWN_COUNTS_KEY = 'obb-known-counts'

export function loadKnownCounts(): Map<string, number> {
  try {
    const o = JSON.parse(localStorage.getItem(KNOWN_COUNTS_KEY) ?? '{}') as Record<string, unknown>
    return new Map(Object.entries(o).filter((e): e is [string, number] => typeof e[1] === 'number'))
  } catch {
    return new Map()
  }
}

function saveKnownCounts(counts: Map<string, number>, keep: Set<string>) {
  try {
    localStorage.setItem(KNOWN_COUNTS_KEY, JSON.stringify(Object.fromEntries([...counts].filter(([id]) => keep.has(id)))))
  } catch {
    // 書けなければ覚えない
  }
}

/** ログを消したスレの数を、すぐ忘れる(書くのを待つ間にアプリを閉じても、開き直したときに古い数で未読が出ないように) */
export function forgetKnownCounts(ids: Iterable<string>) {
  const m = loadKnownCounts()
  let changed = false
  for (const id of ids) changed = m.delete(id) || changed
  if (changed) saveKnownCounts(m, new Set(m.keys()))
}

export interface SidebarUnreadThread {
  id: string
  thread: ThreadSummary
  unread: number
}

export function useSidebarUnread(o: {
  /** 閲覧履歴を DB から読む(App の HISTORY_SHOWN 件・コネクタのあるものだけ) */
  readHistory: (s: LogStore) => Promise<HistoryEntry[]>
  /** 消している最中のスレ(削除が DB に届く前に読んだ分を入れない) */
  isDeleted: (id: string) => boolean
}) {
  /** 閲覧履歴の全部(既読の位置・手元のレス数つき)。DB から読み直したもの */
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  /** 一度でも閲覧履歴を読んだか(読む前に掲示板で分かった数を書くと、履歴の分を消してしまう) */
  const loaded = useRef(false)
  const optsRef = useRef(o)
  optsRef.current = o
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const storeRef = useRef<LogStore | undefined>(undefined)

  /** 読んだ閲覧履歴を入れる(App の loadHistory から) */
  const setHistory = (list: HistoryEntry[]) => {
    loaded.current = true
    setEntries(list)
  }
  /** 少し待ってから DB で読み直す(既読を書いた・取り直した・ログを消した、のあと) */
  const reloadSoon = (s: LogStore) => {
    storeRef.current = s
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const st = storeRef.current
      if (!st) return
      void optsRef.current.readHistory(st).then((list) => setHistory(list.filter((h) => !optsRef.current.isDeleted(threadId(h.thread)))), () => undefined)
    }, 600)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  /** 既読を進める(書き終えて読み直すまでの間も、その場で数が減るように) */
  const markRead = (id: string, no: number) =>
    setEntries((list) => (list.some((h) => threadId(h.thread) === id && no > h.readNo) ? list.map((h) => (threadId(h.thread) === id && no > h.readNo ? { ...h, readNo: no } : h)) : list))
  /** ログを消したスレをすぐ外す */
  const drop = (gone: (t: ThreadSummary) => boolean) => setEntries((list) => list.filter((h) => !gone(h.thread)))

  return { entries, setHistory, reloadSoon, markRead, drop, loaded }
}

/**
 * 掲示板で分かったレス数を覚える。覚えるのは閲覧履歴・お気に入りのスレの分だけ(増え続けないように)。
 * 書くのは数が変わって少し経ってから(と、窓を閉じるとき)。閲覧履歴を読む前は書かない(履歴の分を消さないように)
 */
export function usePersistKnownCounts(counts: Map<string, number>, entries: HistoryEntry[], favIds: string[], loaded: { current: boolean }) {
  const latest = useRef({ counts, entries, favIds })
  latest.current = { counts, entries, favIds }
  const save = () => {
    if (!loaded.current) return
    const { counts, entries, favIds } = latest.current
    saveKnownCounts(counts, new Set([...entries.map((h) => threadId(h.thread)), ...favIds]))
  }
  useEffect(() => {
    const t = setTimeout(save, 2000)
    return () => clearTimeout(t)
  }, [counts, entries, favIds])
  useEffect(() => {
    window.addEventListener('pagehide', save)
    return () => window.removeEventListener('pagehide', save)
  }, [])
}

/** 未読のあるスレ(閲覧履歴の見た順。NG は出さない)。tabs は開いているタブの既読とレス数 */
export function unreadThreadsOf(
  entries: HistoryEntry[],
  tabs: { id: string; readNo: number; log?: { postCount: number } }[],
  knownCount: (id: string) => number,
  isNg: (t: ThreadSummary) => boolean,
): SidebarUnreadThread[] {
  const tabOf = new Map(tabs.map((t) => [t.id, t]))
  return entries.flatMap((e) => {
    if (isNg(e.thread)) return []
    const id = threadId(e.thread)
    const tab = tabOf.get(id)
    const n = unreadCount(Math.max(e.readNo, tab?.readNo ?? 0), e.postCount, knownCount(id), tab?.log?.postCount ?? 0)
    return n > 0 ? [{ id, thread: e.thread, unread: n }] : []
  })
}
