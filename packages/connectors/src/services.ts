// 外部のサイトとの連携(bbs-suite/docs/folders-and-services.md)。掲示板ごとに、別の人が作った検索・過去ログなどの仕組みとつなぐ。
// 画面は「いまの板で使える連携」を並べるだけにし、どの掲示板でどの連携が使えるかは、ここの定義(appliesTo)だけで決める
// (5ch でしか意味のない UI を、画面に直に書かないため)。スマホ版の bbs/Services.kt と同じ決まり。
// 外部のサイトへは、本人が押したときだけ通信する(裏で取りに行かない)。

/**
 * つなぎ方。browser: URL をブラウザで開く / capture: アプリの中で開き、サイトの外へのリンク(スレ・板)を押したらアプリで開く /
 * search: アプリのスレ検索の画面で、結果をアプリの一覧で出す(RSS など、サイトが用意した読み取りの口があるもの)
 */
export type ServiceOpen = 'browser' | 'capture' | 'search'

/** スレタイの検索(板の中のスレッド検索の最後に「〇〇で探す」として並べる) */
export interface SearchService {
  id: string
  /** 行に出す名前(「5ch 全体で探す」)。「「〇〇」を〜」「このスレを〜」に続ける */
  label: string
  /** 出どころの名前(小さく添える。「ff5ch」) */
  source: string
  /** この板で使えるか */
  appliesTo: (boardUrl: string) => boolean
  /** 言葉(と、いまの板の URL)から、検索の結果のページの URL */
  searchUrl: (query: string, boardUrl: string) => string
  open: ServiceOpen
  /** 過去ログを探せる(読めないスレ(dat 落ちで過去ログもない・404)の画面に「過去ログで探す」として、スレタイで出す) */
  archive?: boolean
}

/** 5ch の板か(5ch.net・5ch.io。bbspink は ff5ch の対象ではない) */
const is5ch = (url: string) => {
  try {
    return /(^|\.)5ch\.(net|io)$/.test(new URL(url).hostname)
  } catch {
    return false
  }
}

/** ff5ch(ff5ch.syoboi.jp): 5ch のスレタイ検索。ChMate でも使われている個人のサービス。規約の記載はないので、相手のページをそのまま開くだけにする */
export const ff5chSearch: SearchService = {
  id: 'ff5ch',
  label: '5ch 全体で探す',
  source: 'ff5ch',
  appliesTo: is5ch,
  searchUrl: (q) => `https://ff5ch.syoboi.jp/?q=${encodeURIComponent(q.trim())}`,
  // サイトが RSS(?alt=rss)を用意しているので、アプリのスレ検索の画面で結果を出す
  open: 'search',
}

/** エッヂ(bbs.eddibb.cc)の liveedge の板か */
const isEdgeLive = (url: string) => {
  try {
    const u = new URL(url)
    return u.hostname === 'bbs.eddibb.cc' && /^\/(test\/read\.cgi\/)?liveedge(\/|$)/.test(u.pathname)
  } catch {
    return false
  }
}

/**
 * エッヂの過去ログ(eddiarchive3rd.boy.jp): liveedge のスレタイの検索。結果のリンクは bbs.eddibb.cc のスレへ直につながる。
 * robots.txt が検索の結果の自動の読み取りを断っているので、アプリの一覧には取り込まず、検索の窓で本人が開いて見るだけにする
 */
export const edgeArchiveSearch: SearchService = {
  id: 'eddiarchive',
  label: 'エッヂの過去ログで探す',
  source: 'エッヂの過去ログ',
  appliesTo: isEdgeLive,
  searchUrl: (q) => `https://eddiarchive3rd.boy.jp/?keyword=${encodeURIComponent(q.trim())}`,
  open: 'capture',
  archive: true,
}

/** 5ch の板の名前(URL の板の部分。スレの URL なら read.cgi の次) */
export function boardDirOf(url: string): string | undefined {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean)
    const i = parts.indexOf('read.cgi')
    return (i >= 0 ? parts[i + 1] : parts[0]) || undefined
  } catch {
    return undefined
  }
}

/**
 * kakolog.info: 5ch の過去ログの検索。板を指定して探せる(board=板の名前)ので、開いている板の過去ログを探す。
 * 結果のスレのリンクは 5ch のスレへの外部リンク。robots.txt が /search の自動の読み取りを断っているので、検索の窓で本人が開いて見るだけにする
 */
export const kakologSearch: SearchService = {
  id: 'kakolog',
  label: 'この板の過去ログで探す',
  source: 'kakolog.info',
  appliesTo: (url) => is5ch(url) && boardDirOf(url) !== undefined,
  searchUrl: (q, boardUrl) => {
    const params = new URLSearchParams({ q: q.trim() })
    const board = boardDirOf(boardUrl)
    if (board) params.set('board', board)
    return `https://kakolog.info/search?${params.toString()}`
  },
  open: 'capture',
  archive: true,
}

export const SEARCH_SERVICES: SearchService[] = [ff5chSearch, kakologSearch, edgeArchiveSearch]

/**
 * 覚えておいた URL が、この検索先の、この板の検索のページか(最後に見ていた検索のページを開き直してよいか)。
 * 同じサイト(origin)で、検索の URL の形の欄(言葉・板など)が全部あるもの。板を持つ形なら(kakolog.info の board)同じ板のもの。
 * 同じサイトの別のページ(過去ログのスレそのものなど)は検索のページではない。サイトのドメインが変わっていたら使わない
 */
export function isSearchPageOf(service: SearchService, url: string, boardUrl: string): boolean {
  try {
    const u = new URL(url)
    const t = new URL(service.searchUrl('x', boardUrl))
    if (u.origin !== t.origin) return false
    if (![...t.searchParams.keys()].every((k) => u.searchParams.has(k))) return false
    const board = t.searchParams.get('board')
    return board === null || u.searchParams.get('board') === board
  } catch {
    return false
  }
}

/**
 * 覚えておいた URL が、同じ言葉で探したときのページか(検索の URL の形に入る言葉・板の値が全部同じ。ページ送りやサイトの絞り込みは足されていてよい)。
 * 同じ言葉で探し直したときは、前に見ていたページ(ページ送り・絞り込みの続き)をそのまま開く
 */
export function isSameSearch(service: SearchService, url: string, query: string, boardUrl: string): boolean {
  if (!isSearchPageOf(service, url, boardUrl)) return false
  try {
    const u = new URL(url)
    const t = new URL(service.searchUrl(query, boardUrl))
    return [...t.searchParams].every(([k, v]) => u.searchParams.get(k)?.trim() === v.trim())
  } catch {
    return false
  }
}

/** この板で使えるスレタイの検索 */
export function searchServicesFor(boardUrl: string | undefined): SearchService[] {
  return boardUrl ? SEARCH_SERVICES.filter((s) => s.appliesTo(boardUrl)) : []
}

/** この板のスレの過去ログを探せるもの(読めないスレの画面に出す) */
export function archiveServicesFor(boardUrl: string | undefined): SearchService[] {
  return searchServicesFor(boardUrl).filter((s) => s.archive)
}

/** 5ch 全体のスレタイ検索の 1 件(ff5ch の RSS から) */
export interface Ff5chHit {
  /** スレの URL(read.cgi) */
  url: string
  title: string
  /** レス数(スレタイの後ろの「(数)」) */
  postCount?: number
  /** 立った時刻(ミリ秒) */
  createdAt?: number
  /** 板の名前 */
  boardName?: string
}

/** ff5ch の RSS の URL(サイトが用意している読み取りの口) */
export const ff5chRssUrl = (q: string) => `https://ff5ch.syoboi.jp/?q=${encodeURIComponent(q.trim())}&alt=rss`

const XML_NAMED: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }

/** 文字参照を 1 回だけ戻す(&amp;lt; を < にしない)。数の参照が文字の範囲を外れていたら、そのまま残す(1 件のせいで全部が読めなくならないように) */
const decodeEntities = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (all, e: string) => {
    if (e[0] !== '#') return XML_NAMED[e.toLowerCase()] ?? all
    const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
    return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all
  })

/** XML の文字を戻す。CDATA の中は書いたまま(文字参照を戻さない) */
const unescapeXml = (s: string) =>
  s
    .split(/(<!\[CDATA\[[\s\S]*?\]\]>)/)
    .map((part) => (part.startsWith('<![CDATA[') ? part.slice(9, -3) : decodeEntities(part)))
    .join('')

/** ff5ch の RSS を読む(スマホ版の Services.parseFf5chRss と同じ)。スレの URL は https に */
export function parseFf5chRss(xml: string): Ff5chHit[] {
  const out: Ff5chHit[] = []
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1]
    const tag = (name: string) => {
      const t = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(item)?.[1]
      return t === undefined ? undefined : unescapeXml(t).trim()
    }
    const link = tag('guid') ?? tag('link')
    if (!link || !/^https?:\/\/[^/]+\/test\/read\.cgi\//.test(link)) continue
    const rawTitle = tag('title') ?? ''
    const count = /\((\d+)\)\s*$/.exec(rawTitle)
    const date = tag('pubDate')
    const at = date ? Date.parse(date) : NaN
    out.push({
      url: link.replace(/^http:\/\//, 'https://'),
      title: count ? rawTitle.slice(0, count.index).trim() : rawTitle,
      ...(count && { postCount: Number(count[1]) }),
      ...(!Number.isNaN(at) && { createdAt: at }),
      ...(tag('category') && { boardName: tag('category') }),
    })
  }
  return out
}

/** 5ch 全体のスレタイ検索(ff5ch の RSS)。押したときだけ呼ぶ。取れなければ Error */
export async function searchFf5ch(query: string, ctx: { http: { get(url: string): Promise<{ status: number; body: Uint8Array }> }; decode(b: Uint8Array, e: 'utf-8'): string }): Promise<Ff5chHit[]> {
  const res = await ctx.http.get(ff5chRssUrl(query))
  if (res.status !== 200) throw new Error(`5ch 全体の検索(ff5ch)に失敗しました(${res.status})`)
  return parseFf5chRss(ctx.decode(res.body, 'utf-8'))
}
