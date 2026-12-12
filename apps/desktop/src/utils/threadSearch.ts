// スレ検索(スマホのアプリの data/ThreadSearch.kt と同じ決まり)。いくつかの検索先(お気に入り板・5ch 全板・この先足す API)を束ねた 1 つの検索。
// 検索先ごとに分けては見せない(人が気にするのは「何が出たか」で、「どこで探したか」ではない)。同じスレが複数の検索先から出たら 1 つにまとめ、
// 行には「どのサイトのどの板のスレか」を出す。
import { siteDomain, type ThreadSummary } from '@bbs-browser/connectors'

/** 検索先 */
export interface SearchSourceDef {
  id: string
  name: string
  /** 範囲を選ぶところに添える説明 */
  note: string
}

/** 選べる検索先。足すときはここと、App の走らせ方(threadSearchRunners)に足す */
export const SEARCH_SOURCES: SearchSourceDef[] = [
  { id: 'favorites', name: 'お気に入り板', note: 'お気に入りの板のスレ一覧から探します' },
  { id: 'ff5ch', name: '5ch 全板', note: '5ch 全体のスレタイ検索(ff5ch)。探すときだけ取りに行きます' },
]

/** 既定の範囲(お気に入り板だけ。外部へは本人が選んだときだけ取りに行く) */
export const DEFAULT_SEARCH_SOURCES = ['favorites']

/** 保存した範囲を、いまある検索先だけにする(空なら既定) */
export function searchSourcesOf(saved: readonly string[] | undefined): string[] {
  const known = new Set(SEARCH_SOURCES.map((s) => s.id))
  const out = (saved ?? []).filter((id) => known.has(id))
  return out.length > 0 ? [...new Set(out)] : [...DEFAULT_SEARCH_SOURCES]
}

/** 見つかったスレ 1 つ */
export interface SearchHit {
  /** 同じスレを見分ける鍵(hitKey) */
  key: string
  title: string
  /** 開くときに使う(アプリで持っているスレ一覧から来たもの) */
  thread?: ThreadSummary
  /** 開くときに使う(外部の検索から来たもの。スレの URL) */
  url?: string
  boardName?: string
  /** サイトの名前(5ch・エッヂなど) */
  site: string
  postCount?: number
  /** 立った時刻(ミリ秒) */
  createdAt?: number
}

/** スレを見分ける鍵: サイトのドメイン + 板 + スレの番号(5ch は板のサーバーが変わっても同じスレとみなす。http と https も同じ) */
export function hitKey(boardUrl: string, key: string): string {
  const board = boardUrl.replace(/\/+$/, '').split('/').pop() ?? ''
  return `${siteDomain(boardUrl.replace(/^(https?:\/\/[^/]*\.)5ch\.net/, '$15ch.io'))}/${board}/${key}`
}

/** スレの URL(…/test/read.cgi/板/番号/)から、板の URL とスレの番号 */
export function splitThreadUrl(url: string): { boardUrl: string; key: string } | undefined {
  const m = /^(https?:\/\/[^/]+(?:\/[^?#]*?)?)\/test\/read\.cgi\/([^/?#]+)\/(\d+)/.exec(url)
  return m ? { boardUrl: `${m[1]}/${m[2]}/`, key: m[3] } : undefined
}

/** サイトの名前(行に出す) */
export function siteLabel(url: string): string {
  const d = siteDomain(url)
  const names: Record<string, string> = {
    '5ch.io': '5ch',
    '5ch.net': '5ch',
    'bbspink.com': 'BBSPINK',
    'eddibb.cc': 'エッヂ',
    'shitaraba.net': 'したらば',
    'machi.to': 'まちBBS',
    '2chan.net': 'ふたば',
  }
  return names[d] ?? d
}

/**
 * 見つかったものを足す。同じスレ(鍵が同じ)は 1 つにまとめ、分かっていることを寄せる
 * (アプリで持っているスレ一覧のものを開くのに使い、板の名前・レス数・立った時刻は分かっている方。レス数は大きい方が新しい)
 */
export function mergeHits(list: readonly SearchHit[], add: readonly SearchHit[]): SearchHit[] {
  const byKey = new Map(list.map((h) => [h.key, h]))
  for (const h of add) {
    const old = byKey.get(h.key)
    if (!old) {
      byKey.set(h.key, h)
      continue
    }
    byKey.set(h.key, {
      ...old,
      thread: old.thread ?? h.thread,
      url: old.url ?? h.url,
      title: old.title || h.title,
      boardName: old.boardName ?? h.boardName,
      postCount: Math.max(old.postCount ?? 0, h.postCount ?? 0) || undefined,
      createdAt: old.createdAt ?? h.createdAt,
    })
  }
  return [...byKey.values()]
}

export type SearchSort = 'new' | 'posts'

/** 並べる: 新しい順(立った時刻)か、レス数の多い順 */
export function sortHits(list: readonly SearchHit[], sort: SearchSort): SearchHit[] {
  const v = (h: SearchHit) => (sort === 'new' ? (h.createdAt ?? 0) : (h.postCount ?? 0))
  return [...list].sort((a, b) => v(b) - v(a))
}
