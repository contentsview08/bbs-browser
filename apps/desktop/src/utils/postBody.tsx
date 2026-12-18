// レス本文の解析と描画。本文はコネクタの段階でプレーンテキストになっているので、
// ここではアンカー(>>1)と URL だけを見つけて部品に分ける(HTML としては扱わない)。

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { shortWatchoi, watchoiOf } from './watchoi'
import { normalizeUrl, trimUrlEnd, URL_PATTERN } from './urlFind'
import { buildPostTree, type PostTree } from './postTree'
import { allConnectors, type Post } from '@bbs-browser/connectors'

/**
 * 同じ本文を何度も解析しないよう、結果を本文ごとに覚えておく(レスの描き直しやタブの作り直しのたびに解析しない)。
 * 多くなりすぎたら捨てて覚え直す
 */
function memoByText<T>(fn: (text: string) => T): (text: string) => T {
  const cache = new Map<string, T>()
  return (text) => {
    let v = cache.get(text)
    if (v === undefined) {
      if (cache.size > 20_000) cache.clear()
      v = fn(text)
      cache.set(text, v)
    }
    return v
  }
}

/*
 * 本文のアンカー・URL・ID を見つける式。スマホ版の bbs/PostBody.kt と同じ決まりで、正は packages/conformance の JSON。
 * - アンカーは >>1 のほか、>1、>>1-3、>>1,2,5、>>1-3,8 も拾う(m[1] に番号の並びが入る)。
 *   ふたばの書き方の >No.12345 と、> のない No.1442072291(6 桁以上。「No.1」のようなふつうの文は拾わない)も拾う。
 *   番号は 10 桁まで拾う(4chan などは板全体の通し番号)。どのレスを指すかは AnchorResolver で決める(2ch は 5 桁まで)。
 *   > 1 つのものは、「2>1」のような式を拾わないよう、前が英数字や記号のときは除く。
 * - URL は m[2]。決まりは utils/urlFind.ts(スキームが崩れたもの・ないものも拾い、https を補う)。
 *   末尾の句読点・対応のない閉じかっこは bodyMatches で落とす。
 * - 本文の中の「ID:xxxx」(英数字や記号の並び)も拾い、押すとその ID のレスを出す(m[3])
 */
const TOKEN = new RegExp(
  String.raw`(?:(?:>>|＞＞|(?<![\w>＞=-])[>＞])(?:[NnＮｎ][OoＯｏ][.．])?|(?<![A-Za-z0-9])No\.(?=\d{6,10}(?!\d)))(\d{1,10}(?:-\d{1,10})?(?:[,，]\d{1,10}(?:-\d{1,10})?)*)(?!\d)` +
    `|(${URL_PATTERN})` +
    String.raw`|(?<![A-Za-z0-9])ID[:：]([!#-;=?-~]+)`,
  'g',
)

/** 本文の TOKEN の当たり。URL は末尾の句読点・閉じかっこを落とした形にする(落とした文字はただの文字) */
function* bodyMatches(text: string): Generator<RegExpExecArray> {
  for (const m of text.matchAll(TOKEN)) {
    const url = m[2] && trimUrlEnd(m[2])
    if (!m[2] || url === m[2]) yield m
    else if (url) yield Object.assign([url, undefined, url, undefined], { index: m.index, input: text }) as unknown as RegExpExecArray
  }
}

/** 範囲アンカーは広げすぎない(>>1-1000 で全レスに数が付くのを防ぐ) */
const MAX_RANGE = 10

function expand(from: number, to: number | undefined): number[] {
  if (to === undefined || to < from || to - from >= MAX_RANGE) return [from]
  return Array.from({ length: to - from + 1 }, (_, i) => from + i)
}

/** 1 つのアンカーで指せる数の上限(>>1,2,3,… と並べすぎたもの) */
const MAX_LIST = 30

/** アンカーの番号の並び("98-100,105")を、番号の一覧にする */
function expandList(list: string): number[] {
  const nos: number[] = []
  for (const part of list.split(/[,，]/)) {
    const [from, to] = part.split('-')
    for (const n of expand(Number(from), to ? Number(to) : undefined)) if (!nos.includes(n)) nos.push(n)
  }
  return nos.slice(0, MAX_LIST)
}

export const anchorsIn = memoByText(function anchorsIn(text: string): number[] {
  const nums: number[] = []
  for (const m of bodyMatches(text)) {
    if (m[1]) nums.push(...expandList(m[1]))
  }
  return nums
})

/**
 * アンカーの番号を、スレの中のレス(Post.no)に読み替えるもの。指すレスがなければ undefined。
 * 掲示板ごとに違う: 2ch はアンカーの番号がそのまま no(5 桁まで)、4chan などは板の本当の番号(Post.ref)
 */
export type AnchorResolver = (n: number) => number | undefined

/** 2ch など: アンカーの番号がそのままスレの中の番号。6 桁以上は、昔からアンカーとして扱わない */
export const sameNo: AnchorResolver = (n) => (n <= 99999 ? n : undefined)

/** スレのレスから、アンカーの読み替えを作る。target が 'ref' なら板の本当の番号(Post.ref)から no へ */
export function makeAnchorResolver(posts: Post[], target: 'no' | 'ref' = 'no'): AnchorResolver {
  if (target !== 'ref') return sameNo
  const map = new Map<number, number>()
  for (const p of posts) if (p.ref !== undefined) map.set(p.ref, p.no)
  return (n) => map.get(n)
}

/** 本文のアンカーが指すレスの番号(no)。読み替えられないものは除く */
export function anchorTargets(text: string, resolve: AnchorResolver = sameNo): number[] {
  const out: number[] = []
  for (const n of anchorsIn(text)) {
    const no = resolve(n)
    if (no !== undefined) out.push(no)
  }
  return out
}

/**
 * 文章で引用する掲示板(ふたば)の、引用元のつながり。レス番号 → (引用した行の文章 → 引用元のレス番号)。
 * 「>前のレスの文章」の行ごとに、それより前のレスを新しい方から見て、その文章を含むレス(または画像のファイル名)を探す。
 * 「>>前のレスの引用」は、前のレスの引用の行(「>前のレスの文章」)を含むレスにつなぐ
 */
export type QuoteLinks = Map<number, Map<string, number>>

/** 引用の行(「>」で始まり、アンカー(>12)だけの行ではないもの)なら、引用した文章 */
export function quotedText(line: string): string | undefined {
  const m = /^[>＞](.+)$/.exec(line.trim())
  // アンカーだけの行(>12、>>12、>No.12345)は引用の文ではない
  if (!m || /^[>＞]?(?:[NnＮｎ][OoＯｏ][.．])?\d+$/.test(m[1].trim())) return undefined
  return m[1].trim() || undefined
}

export function quoteLinksOf(posts: Post[]): QuoteLinks {
  const out: QuoteLinks = new Map()
  const lines = posts.map((p) => p.body.split('\n').map((l) => l.trim()))
  for (let i = 0; i < posts.length; i++) {
    let links: Map<string, number> | undefined
    for (const line of lines[i]) {
      const q = quotedText(line)
      if (!q || links?.has(line)) continue
      // まずは、引用の行ではない所にその文があるレス(書いた利用者)を探す。同じ文を引用しただけのレスにつながないように。
      // 見つからなければ(「>>」で引用の引用をしている など)、引用の行も含めて探す
      const find = (ownTextOnly: boolean) => {
        for (let j = i - 1; j >= 0; j--) {
          const hit = lines[j].some(
            (l) =>
              // 画像のファイル名の引用(「>1792224836232.jpg」)は、その画像を貼ったレス
              (l.includes(q) || (/^https?:\/\//.test(l) && l.endsWith(`/${q}`))) &&
              // ほとんどの行は上で外れるので、正規表現を使う引用の判定は後で
              (ownTextOnly ? quotedText(l) === undefined : true),
          )
          if (hit) return posts[j].no
        }
        return undefined
      }
      const src = find(true) ?? find(false)
      if (src !== undefined) (links ??= new Map()).set(line, src)
    }
    if (links) out.set(posts[i].no, links)
  }
  return out
}

/** レスが指すレスの番号(アンカーと、文章の引用の元)。重ならないようにまとめる */
export function targetsOfPost(p: Post, resolve: AnchorResolver = sameNo, quotes?: QuoteLinks): number[] {
  const nums = anchorTargets(p.body, resolve)
  const q = quotes?.get(p.no)
  return q ? [...new Set([...nums, ...q.values()])] : nums
}

/**
 * スレのツリー(ツリー表示とアンカーツリーで共通の組み立て。決まりは utils/postTree.ts の buildPostTree)。
 * アンカー先は本文に出てきた順(文章の引用の元はその後ろ)
 */
export function postTreeOf(posts: Post[], resolve: AnchorResolver = sameNo, quotes: QuoteLinks | undefined, o: { maxDepth: number; isGone?: (no: number) => boolean; freshFrom?: number }): PostTree {
  const byNo = new Map(posts.map((p) => [p.no, p]))
  return buildPostTree(
    posts.map((p) => p.no),
    (no) => targetsOfPost(byNo.get(no)!, resolve, quotes),
    o,
  )
}

/** レス番号 → そのレスへのアンカーの数(自分自身へのアンカーは数えない) */
export function countAnchors(posts: Post[], resolve: AnchorResolver = sameNo, quotes?: QuoteLinks): Map<number, number> {
  const counts = new Map<number, number>()
  for (const p of posts) {
    for (const n of new Set(targetsOfPost(p, resolve, quotes))) {
      if (n !== p.no) counts.set(n, (counts.get(n) ?? 0) + 1)
    }
  }
  return counts
}

/**
 * 人気の判定(色・絞り込み・ミニマップ)に使う被アンカー数。見せる数は countAnchors のまま。
 * - 同じ人(ID。なければワッチョイ)から何度アンカーを付けられても 1 と数える
 * - アンカー先を書いた本人(同じ ID・ワッチョイ)からのアンカーは数えない(自分のレスに自分で返しているだけ)
 * - ID もワッチョイもないレスは、別の人として 1 つずつ数える
 */
export function countHeat(posts: Post[], resolve: AnchorResolver = sameNo, quotes?: QuoteLinks): Map<number, number> {
  const authorOf = (p: Post): string | undefined => p.id || watchoiOf(p.name)
  const byNo = new Map(posts.map((p) => [p.no, p]))
  const seen = new Map<number, Set<string>>()
  const counts = new Map<number, number>()
  for (const p of posts) {
    const who = authorOf(p)
    for (const n of new Set(targetsOfPost(p, resolve, quotes))) {
      if (n === p.no) continue
      const target = byNo.get(n)
      if (who !== undefined && target && authorOf(target) === who) continue
      const key = who ?? `#${p.no}`
      let s = seen.get(n)
      if (!s) seen.set(n, (s = new Set()))
      if (s.has(key)) continue
      s.add(key)
      counts.set(n, (counts.get(n) ?? 0) + 1)
    }
  }
  return counts
}

/** ID → そのスレでの書き込み数 */
export function countIds(posts: Post[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const p of posts) if (p.id) counts.set(p.id, (counts.get(p.id) ?? 0) + 1)
  return counts
}

/** レスごとの、その ID の何回目の書き込みか(レス番号 → 1 から)。ID の後ろに (2/3) と出す */
export function idOrdinals(posts: Post[]): Map<number, number> {
  const seen = new Map<string, number>()
  const out = new Map<number, number>()
  for (const p of posts) {
    if (!p.id) continue
    const n = (seen.get(p.id) ?? 0) + 1
    seen.set(p.id, n)
    out.set(p.no, n)
  }
  return out
}

/** 半角スペース・タブ・全角スペースが 5 つ以上続いていれば AA とみなす */
export function looksLikeAA(text: string): boolean {
  return /[ \t　]{5,}/.test(text)
}

/** 書き込み数・被アンカー数の色 */
export function heatClass(count: number): string {
  if (count >= 7) return 'text-c-heat-very-hot font-bold'
  if (count >= 5) return 'text-c-heat-hot font-bold'
  if (count >= 3) return 'text-c-heat-warm'
  return ''
}

/** 人気の色の CSS 変数(heatClass と同じ段階)。帯など、字の色以外に使う。3 件より少なければ null */
export function heatVar(count: number): string | null {
  if (count >= 7) return 'var(--c-heat-very-hot)'
  if (count >= 5) return 'var(--c-heat-hot)'
  if (count >= 3) return 'var(--c-heat-warm)'
  return null
}

/** 画像として扱う URL(拡張子で判定) */
const IMAGE_URL = /\.(?:jpe?g|png|gif|webp|avif)(?:[?#][^\s]*)?$/i

/**
 * 拡張子がなくても画像だと分かる(または画像に読み替えられる)サイトの決まり。
 * 読み替えた先が画像でなかったときは、サムネイルの読み込みに失敗して出ないだけなので、試しに読んでよい
 */
const IMAGE_RULES: { test: RegExp; to: (m: RegExpExecArray) => string }[] = [
  // imgur の画像ページ(imgur.com/abcd123)は、i.imgur.com/abcd123.jpg で画像そのものが取れる
  { test: /^https?:\/\/(?:i\.|m\.)?imgur\.com\/([A-Za-z0-9]{5,8})$/, to: (m) => `https://i.imgur.com/${m[1]}.jpg` },
  // X(Twitter)の画像は ?format=jpg のように拡張子を後ろに付ける
  { test: /^https?:\/\/pbs\.twimg\.com\/media\/[^?\s]+\?(?:.*&)?format=(?:jpg|jpeg|png|webp)/, to: (m) => m[0] },
]

/** 画像として出す URL に読み替える。画像でなければ undefined */
export function toImageUrl(url: string): string | undefined {
  if (IMAGE_URL.test(url)) return url
  for (const rule of IMAGE_RULES) {
    const m = rule.test.exec(url)
    if (m) return rule.to(m)
  }
  return undefined
}

/** 本文の URL を、開ける形に直して出てきた順に */
function* urlTokens(text: string): Generator<string> {
  for (const m of bodyMatches(text)) if (m[2]) yield normalizeUrl(m[2])
}

export const imageUrlsIn = memoByText(function imageUrlsIn(text: string): string[] {
  const urls: string[] = []
  for (const url of urlTokens(text)) {
    const img = toImageUrl(url)
    if (img) urls.push(img)
  }
  return urls
})

/** 動画のファイル(mp4 など)の URL。WebView でそのまま再生できる形式 */
const VIDEO_FILE_URL = /\.(?:mp4|m4v|webm|mov)(?:[?#][^\s]*)?$/i

export function isVideoFileUrl(url: string): boolean {
  return VIDEO_FILE_URL.test(url)
}

/** 本文の中の動画ファイルの URL(サムネイルを出し、押すとビューアーで再生する) */
export const videoFileUrlsIn = memoByText(function videoFileUrlsIn(text: string): string[] {
  const urls: string[] = []
  for (const url of urlTokens(text)) if (isVideoFileUrl(url) && !urls.includes(url)) urls.push(url)
  return urls
})

/** 画像でも動画でもないリンク(埋め込みのカードを出す候補) */
export const linkUrlsIn = memoByText(function linkUrlsIn(text: string): string[] {
  const urls: string[] = []
  for (const url of urlTokens(text)) if (!toImageUrl(url) && !YOUTUBE_URL.test(url) && !isVideoFileUrl(url) && !urls.includes(url)) urls.push(url)
  return urls
})

/** 本文の URL をすべて(開ける形に直して、出てきた順に) */
export function urlsIn(text: string): string[] {
  return [...urlTokens(text)]
}

/** 本文の中で URL として扱う文字の並び(見つけたままの形。共通のケースで、どこまでをリンクにするかを確かめる) */
export function urlSpansIn(text: string): string[] {
  return [...bodyMatches(text)].flatMap((m) => (m[2] ? [m[2]] : []))
}

/** 本文の中の「ID:xxxx」の ID */
export function idsIn(text: string): string[] {
  const ids: string[] = []
  for (const m of bodyMatches(text)) if (m[3]) ids.push(m[3])
  return ids
}

/** リンクのカードに出す URL。アプリの中で開くスレの URL はカードにしない(スマホ版と同じ) */
export function cardUrlsIn(text: string): string[] {
  return linkUrlsIn(text).filter((url) => !isAppThreadUrl(url))
}

/** レスの見せ方の設定(スレ表示のオン・オフ) */
export interface DisplayOptions {
  /** ワッチョイを短く出す(utils/watchoi の shortWatchoi) */
  watchoiShort?: boolean
  /** 板の既定の名前(SETTING.TXT の BBS_NONAME_NAME) */
  nonameName?: string
  /** 板の既定の名前のほかに、名無しとみなす名前(板ごとの設定) */
  extraNonames?: string[]
  omitNoname: boolean
  /** 空行を整える(3 行以上続く空行は 1 行にまとめ、文末の空行は消す) */
  tidyBlankLines: boolean
  /**
   * 本文からアイコン(5ch の BE アイコンなど)を取り出す。掲示板ごとの書き方なので、コネクタが持っている。
   * 返す body はアイコンの部分を除いた本文
   */
  splitIcon?: (body: string) => { icon?: string; body: string }
}

/** 本文の見せ方: 3 行以上続く空行は 1 行にまとめ、文末の空行は消す */
export function displayBody(body: string, o: DisplayOptions): string {
  if (!o.tidyBlankLines) return body
  return body.replace(/\n[ \t\u3000]*(?:\n[ \t\u3000]*){3,}/g, '\n\n').replace(/[\s\u3000]+$/, '')
}

/** 名前の、トリップ・キャップ(◆・★・◇ から後ろ)を除いた頭の部分 */
export function nameHead(name: string): string {
  return name.split(/[◆★◇]/)[0].trim()
}

/** 一番多い名前が名無しとみなせる、レスに占める割合と、数えるのに要るレスの数 */
const COMMON_NAME_RATIO = 0.3
const COMMON_NAME_MIN_POSTS = 10

/**
 * スレで一番多い名前(名無し)。板の既定の名前(setting.txt)を使っていない掲示板が多いので、スレの中で数えて決める。
 * トリップ・キャップを除いた頭で数え、10 件以上のスレでレスの 3 割以上を占めるときだけ。なければ undefined
 */
export function mostCommonName(posts: { name: string }[]): string | undefined {
  if (posts.length < COMMON_NAME_MIN_POSTS) return undefined
  const counts = new Map<string, number>()
  for (const p of posts) {
    const h = nameHead(p.name)
    if (h) counts.set(h, (counts.get(h) ?? 0) + 1)
  }
  let best: string | undefined
  let n = 0
  for (const [name, c] of counts) if (c > n) [best, n] = [name, c]
  return best && n >= posts.length * COMMON_NAME_RATIO ? best : undefined
}

/** 名前の見せ方: 板の既定の名前で始まるなら、その部分を省く(後ろのトリップなどは残す) */
export function displayName(name: string, o: DisplayOptions): string {
  if (!o.omitNoname) return o.watchoiShort ? shortWatchoi(name) : name
  // 長い名前から当てる(「名無しさん」と「名無しさん@実況」のように、片方がもう片方の頭のとき)
  const nonames = [o.nonameName, ...(o.extraNonames ?? [])].filter((n): n is string => !!n).sort((a, b) => b.length - a.length)
  const hit = nonames.find((n) => name.startsWith(n))
  const shown = hit ? name.slice(hit.length).trim() : name
  return o.watchoiShort ? shortWatchoi(shown) : shown
}

const YOUTUBE_URL = /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch|shorts|live)|youtu\.be\/)/i

const youtubeIdOf = (url: string) => /(?:v=|youtu\.be\/|shorts\/|live\/)([\w-]{6,})/.exec(url)?.[1]

/** 本文の YouTube の動画(ID と元の URL)。サムネイルに使う */
export const youtubeLinksIn = memoByText(function youtubeLinksIn(text: string): { id: string; url: string }[] {
  const links: { id: string; url: string }[] = []
  for (const url of urlTokens(text)) {
    if (!YOUTUBE_URL.test(url)) continue
    const id = youtubeIdOf(url)
    if (id && !links.some((l) => l.id === id)) links.push({ id, url })
  }
  return links
})

/** レスのサムネイルに出すもの(画像・動画のファイル・YouTube) */
export type MediaItem = { kind: 'image'; url: string } | { kind: 'video'; url: string } | { kind: 'youtube'; url: string; id: string }

/**
 * 本文の画像・動画のファイル・YouTube を、本文に出てくる順に。
 * 選び方は imageUrlsIn・videoFileUrlsIn・youtubeLinksIn と同じ(画像は同じものも並べ、動画と YouTube は 1 つにまとめる)
 */
export const mediaIn = memoByText(function mediaIn(text: string): MediaItem[] {
  const out: MediaItem[] = []
  const seen = new Set<string>()
  for (const url of urlTokens(text)) {
    const img = toImageUrl(url)
    if (img) {
      out.push({ kind: 'image', url: img })
    } else if (isVideoFileUrl(url)) {
      if (!seen.has(url)) out.push({ kind: 'video', url })
      seen.add(url)
    } else if (YOUTUBE_URL.test(url)) {
      const id = youtubeIdOf(url)
      if (id && !seen.has(`yt:${id}`)) out.push({ kind: 'youtube', url, id })
      if (id) seen.add(`yt:${id}`)
    }
  }
  return out
})

/**
 * YouTube の URL を、埋め込みのプレーヤーの URL にする。YouTube でなければ undefined。
 * 再生を始める位置(t=90、t=1m30s、start=90)があれば、そこから再生する
 */
export function youtubeEmbedUrl(url: string): string | undefined {
  if (!YOUTUBE_URL.test(url)) return undefined
  const id = youtubeIdOf(url)
  if (!id) return undefined
  const t = /[?&#](?:t|start)=([\dhms]+)/.exec(url)?.[1]
  let start = 0
  if (t) {
    if (/^\d+$/.test(t)) start = Number(t)
    else for (const [, n, u] of t.matchAll(/(\d+)([hms])/g)) start += Number(n) * (u === 'h' ? 3600 : u === 'm' ? 60 : 1)
  }
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start > 0 ? `&start=${start}` : ''}`
}

/** 本文の YouTube の動画の ID(書き込み欄のサムネイルに使う) */
export function youtubeIdsIn(text: string): string[] {
  return youtubeLinksIn(text).map((l) => l.id)
}

/** 本文に YouTube の URL があるか(ミニマップの動画の印に使う) */
const hasYoutube = memoByText(function hasYoutube(text: string): boolean {
  for (const url of urlTokens(text)) if (YOUTUBE_URL.test(url)) return true
  return false
})

/** 動画(YouTube か動画のファイル)を含むか。「動画」の絞り込みと縮図に使う */
export function hasVideo(text: string): boolean {
  return hasYoutube(text) || videoFileUrlsIn(text).length > 0
}

/** アプリ(専ブラ)で開けるスレの URL か。本文のリンクを緑にするのと、押したときにアプリで開くかの判断に使う */
export const isAppThreadUrl = memoByText((url) => allConnectors().some((c) => c.isThreadUrl?.(url) ?? false))
/**
 * 板の URL かもしれない形か(スレの URL ではなく、どれかのコネクタが扱える形)。形だけでは分からない(youtu.be/xxx も同じ形)ので、
 * 開く前に resolve でスレ一覧が読めるかを確かめる。ファイルらしい URL(最後に . のあるもの。subject.txt を除く)は板としない。スマホ版の bbs/UrlRoute.kt と同じ
 */
export const isAppBoardUrl = memoByText((url) => {
  if (isAppThreadUrl(url)) return false
  let last: string | undefined
  try {
    last = new URL(url).pathname.split('/').filter(Boolean).at(-1)
  } catch {
    return false
  }
  if (!last || (last.includes('.') && last !== 'subject.txt')) return false
  return allConnectors().some((c) => c.canHandle(url))
})

export interface BodyHandlers {
  /** 画像の札を押したとき。URL を本文に広げる */
  onExpandImages?: () => void
  /** アンカーを押した(via='click')、またはマウスを乗せた(via='hover') */
  onAnchor: (nos: number[], el: HTMLElement, via: 'click' | 'hover') => void
  /** アンカーからマウスが離れた(ホバーで開く前に離れたら取り消す) */
  onAnchorLeave?: () => void
  onUrl: (url: string) => void
  /** 本文の中の「ID:xxxx」を押した */
  onId?: (id: string, el: HTMLElement) => void
  /** アンカーの番号をスレの中の番号に読み替える(なければ 2ch と同じ)。どのレスも指さないアンカーは、ただの文字にする */
  toNo?: AnchorResolver
  /** URL の見せ方(なければ、そのまま出す) */
  urls?: UrlDisplay
}

/** 本文の URL の見せ方。どれも見せ方だけで、押したときに開くのは元の URL */
export interface UrlDisplay {
  /** https:// を外し、長い URL の途中を「…」で省く */
  shorten: boolean
  /** 画像の URL は「画像」の札にする(サムネイルが下に出るので、長い URL を出さない) */
  omitImages: boolean
  /** 続いて並んだ画像の URL(間が空白・改行だけ)を、1 つにまとめる */
  collapseImageRuns: boolean
}

/** URL の短い見せ方: https:// と www. を外し、長ければ後ろを「…」にする */
export function shortUrl(url: string, max = 36): string {
  const s = url.replace(/^h?ttps?:\/\//i, '').replace(/^www\./i, '')
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

/**
 * 検索の語(normalizeForSearch した語)に当たる所を、元の文字の位置で返す(重なりはまとめる)。
 * 元の文字を 1 字ずつそろえて、そろえた文字列の位置から元の位置へ戻す(全角→半角などで長さが変わっても、元の字を正しく囲める)
 */
export function highlightRanges(text: string, terms: readonly string[]): [number, number][] {
  if (terms.length === 0 || !text) return []
  const map: number[] = []
  let norm = ''
  for (let i = 0; i < text.length; i++) {
    const n = normalizeForSearch(text[i])
    for (let j = 0; j < n.length; j++) map.push(i)
    norm += n
  }
  const found: [number, number][] = []
  for (const t of terms) {
    if (!t) continue
    let at = norm.indexOf(t)
    while (at >= 0) {
      found.push([map[at], map[at + t.length - 1] + 1])
      at = norm.indexOf(t, at + t.length)
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  for (const r of found) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push([r[0], r[1]])
  }
  return out
}

/** 文字の中の検索の語を <mark> で囲む(スレ内検索の見た目。語がなければそのまま) */
export function highlightNodes(text: string, terms: readonly string[] | undefined, keyPrefix: string): ReactNode[] {
  if (!terms || terms.length === 0) return [text]
  const ranges = highlightRanges(text, terms)
  if (ranges.length === 0) return [text]
  const parts: ReactNode[] = []
  let last = 0
  for (const [s, e] of ranges) {
    if (s > last) parts.push(text.slice(last, s))
    parts.push(
      <mark key={`${keyPrefix}h${s}`} className="search-hit">
        {text.slice(s, e)}
      </mark>,
    )
    last = e
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

/**
 * 本文を描く。quotes があれば(文章で引用する掲示板)、「>文章」の行を緑の引用にし、引用元が分かれば押せるようにする
 * (押す・乗せると、アンカーと同じく引用元をポップアップで出す)。highlight はスレ内検索の語(当たる所を <mark> で囲む)
 */
export function renderBody(text: string, handlers: BodyHandlers, quotes?: Map<string, number>, highlight?: readonly string[]): ReactNode[] {
  if (!quotes) return renderTokens(text, handlers, '', highlight)
  const parts: ReactNode[] = []
  text.split('\n').forEach((line, i) => {
    if (i > 0) parts.push('\n')
    if (quotedText(line) === undefined) return void parts.push(...renderTokens(line, handlers, `${i}:`, highlight))
    const no = quotes.get(line.trim())
    parts.push(
      no === undefined ? (
        <span key={`q${i}`} className="text-mark-new">
          {highlightNodes(line, highlight, `q${i}`)}
        </span>
      ) : (
        <span
          key={`q${i}`}
          className="text-mark-new hover:underline cursor-pointer"
          title={`引用元のレスを出す`}
          {...pressProps((el) => handlers.onAnchor([no], el, 'click'))}
          onMouseEnter={(e) => handlers.onAnchor([no], e.currentTarget, 'hover')}
          onMouseLeave={handlers.onAnchorLeave}
        >
          {highlightNodes(line, highlight, `q${i}`)}
        </span>
      ),
    )
  })
  return parts
}

/** 本文の中の押せる文字の props。Tab で選んだものは Enter で開く(押したのと同じ) */
function pressProps(press: (el: HTMLElement) => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick: (e: MouseEvent<HTMLElement>) => {
      e.stopPropagation()
      press(e.currentTarget)
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      press(e.currentTarget)
    },
  }
}

function renderTokens(text: string, handlers: BodyHandlers, keyPrefix: string, highlight?: readonly string[]): ReactNode[] {
  const parts: ReactNode[] = []
  let last = 0
  const ud = handlers.urls
  const matches = [...bodyMatches(text)]
  // ふつうの文字(リンク・アンカー・ID 以外)だけ、検索の語を囲む
  const plain = (s: string, key: string) => parts.push(...highlightNodes(s, highlight, key))
  for (let mi = 0; mi < matches.length; mi++) {
    const m = matches[mi]
    const start = m.index
    if (start < last) continue // まとめた画像の URL の、2 つ目から先
    if (start > last) plain(text.slice(last, start), `${keyPrefix}p${last}`)
    // 画像の URL: 札にする・続いたものをまとめる(設定)
    if (m[2] && ud && (ud.omitImages || ud.collapseImageRuns) && toImageUrl(normalizeUrl(m[2]))) {
      const run = [normalizeUrl(m[2])]
      let end = start + m[0].length
      if (ud.collapseImageRuns) {
        for (let j = mi + 1; j < matches.length; j++) {
          const n = matches[j]
          if (!n[2] || !toImageUrl(normalizeUrl(n[2])) || text.slice(end, n.index).trim() !== '') break
          run.push(normalizeUrl(n[2]))
          end = n.index + n[0].length
        }
      }
      if (run.length > 1 || ud.omitImages) {
        const first = run[0]
        parts.push(
          <a
            key={keyPrefix + start}
            href={first}
            className="inline-flex items-center gap-0.5 px-1.5 rounded bg-c-surface2 text-c-link-image hover:underline align-baseline text-[0.9em] leading-snug"
            title={handlers.onExpandImages ? `押すと URL を表示\n${run.join('\n')}` : run.join('\n')}
            // 選んでコピーしたときは、短くした札ではなく元の URL を写す(utils/copyFullUrls)
            data-copy={text.slice(start, end)}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              // 札は URL を本文に広げる(広げた URL はブラウザで開く。画像はサムネイルから見る)
              if (handlers.onExpandImages) handlers.onExpandImages()
              else handlers.onUrl(first)
            }}
          >
            <span className="material-symbols-outlined text-[1.1em] leading-none">image</span>
            {ud.omitImages ? '画像' : ud.shorten ? shortUrl(first) : first}
            {run.length > 1 && <span className="tabular-nums">{ud.omitImages ? ` ×${run.length}` : ` ほか ${run.length - 1} 件`}</span>}
          </a>,
        )
        last = end
        continue
      }
    }
    if (m[1]) {
      const resolve = handlers.toNo ?? sameNo
      const nos = expandList(m[1]).map(resolve).filter((n): n is number => n !== undefined)
      if (nos.length === 0) {
        plain(m[0], `${keyPrefix}p${start}`)
        last = start + m[0].length
        continue
      }
      parts.push(
        <span
          key={keyPrefix + start}
          className="text-c-link hover:underline cursor-pointer"
          {...pressProps((el) => handlers.onAnchor(nos, el, 'click'))}
          onMouseEnter={(e) => handlers.onAnchor(nos, e.currentTarget, 'hover')}
          onMouseLeave={handlers.onAnchorLeave}
        >
          {m[0]}
        </span>,
      )
    } else if (m[3]) {
      const id = m[3]
      parts.push(
        <span
          key={keyPrefix + start}
          className="text-c-link hover:underline cursor-pointer"
          {...pressProps((el) => handlers.onId?.(id, el))}
        >
          {m[0]}
        </span>,
      )
    } else {
      const url = normalizeUrl(m[2])
      parts.push(
        <a
          key={keyPrefix + start}
          href={url}
          className={`hover:underline break-all ${
            toImageUrl(url) ? 'text-c-link-image' : YOUTUBE_URL.test(url) ? 'text-[#ff3344]' : isAppThreadUrl(url) ? 'text-mark-new' : 'text-c-link'
          }`}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            handlers.onUrl(url)
          }}
          title={ud?.shorten ? url : undefined}
          data-copy={ud?.shorten ? m[0] : undefined}
        >
          {ud?.shorten ? shortUrl(url) : m[0]}
        </a>,
      )
    }
    last = start + m[0].length
  }
  if (last < text.length) plain(text.slice(last), `${keyPrefix}p${last}`)
  return parts
}

/** リンク(画像・動画以外の URL)があるか */
export function hasLink(text: string): boolean {
  return linkUrlsIn(text).length > 0
}

/** 検索用に揃える: 全角半角(NFKC)・大文字小文字・カタカナとひらがなの違いを無視する */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

/**
 * Discord・LINE 風: 本文の頭のアンカー(>>12)を省く(返信元を頭の上に出しているので、同じことを 2 度書かない)。
 * 空の行を飛ばした最初の行の、頭にあるものだけ。範囲や並び(>>1-3、>>1,2)は情報が減るので残す
 */
export function dropLeadingAnchor(body: string): string {
  const m = /^(?:[ \t　]*\n)*[ \t　]*(?:>>|＞＞)[0-9０-９]+(?![0-9０-９,，\-－ー〜~、])[ \t　]*/.exec(body)
  if (!m) return body
  // アンカーだけの行なら、その行と、続く空の行も除く
  return body.slice(m[0].length).replace(/^\n(?:[ \t　]*\n)*/, '')
}
