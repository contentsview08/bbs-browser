// 外部のサイトとの連携(bbs-suite/docs/folders-and-services.md)。掲示板ごとに、別の人が作った検索・過去ログなどの仕組みとつなぐ。
// 画面は「いまの板で使える連携」を並べるだけにし、どの掲示板でどの連携が使えるかは、ここの定義(appliesTo)だけで決める
// (5ch でしか意味のない UI を、画面に直に書かないため)。スマホ版の bbs/Services.kt と同じ決まり。
// 外部のサイトへは、本人が押したときだけ通信する(裏で取りに行かない)。

/** つなぎ方。browser: URL をブラウザで開く / capture: アプリの中で開き、サイトの外へのリンク(スレ・板)を押したらアプリで開く */
export type ServiceOpen = 'browser' | 'capture'

/** スレタイの検索(板の中のスレッド検索の最後に「〇〇で探す」として並べる) */
export interface SearchService {
  id: string
  /** 行に出す名前(「5ch 全体で探す」) */
  label: string
  /** 出どころの名前(小さく添える。「ff5ch」) */
  source: string
  /** この板で使えるか */
  appliesTo: (boardUrl: string) => boolean
  /** 言葉から、検索の結果のページの URL */
  searchUrl: (query: string) => string
  open: ServiceOpen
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
  open: 'capture',
}

export const SEARCH_SERVICES: SearchService[] = [ff5chSearch]

/** この板で使えるスレタイの検索 */
export function searchServicesFor(boardUrl: string | undefined): SearchService[] {
  return boardUrl ? SEARCH_SERVICES.filter((s) => s.appliesTo(boardUrl)) : []
}
