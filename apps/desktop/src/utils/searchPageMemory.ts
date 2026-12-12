// 外部の検索の窓(過去ログなど)で、最後に見ていた検索のページ(検索先 × 板ごと)。
// ︙ の「過去ログを探す」を言葉なしで開いたとき・前と同じ言葉で探したときは、ここのページを開き直す(言葉・ページ送り・サイトの絞り込みがそのまま)。
// この端末だけの便利なので localStorage に置く(読めなければ覚えていないのと同じ)
import { isSameSearch, isSearchPageOf, type SearchService } from '@bbs-browser/connectors'

const KEY = 'obb-search-page-memory'
/** 覚える数の上限(古いものから捨てる) */
const MAX = 50

function load(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

const keyOf = (serviceId: string, boardUrl: string) => `${serviceId} ${boardUrl}`

/** 覚えたページ。いまの検索の URL の形に合わなければ(サイトが変わったなど)使わない */
export function rememberedSearchPage(service: SearchService, boardUrl: string): string | undefined {
  const url = load()[keyOf(service.id, boardUrl)]
  return url && isSearchPageOf(service, url, boardUrl) ? url : undefined
}

/**
 * 検索の窓で開く URL。言葉なし(︙ から)は覚えたページの続き。言葉ありは、前と同じ言葉なら前に見ていたページ(スレを見て、もう一度「探す」を押したとき)、
 * 違う言葉なら新しく探す
 */
export function searchPageUrl(service: SearchService, query: string, boardUrl: string): string {
  const q = query.trim()
  const saved = rememberedSearchPage(service, boardUrl)
  if (saved && (!q || isSameSearch(service, saved, q, boardUrl))) return saved
  return service.searchUrl(q, boardUrl)
}

/** 見ているページを覚える(その検索先の、その板の検索のページだけ) */
export function rememberSearchPage(service: SearchService, boardUrl: string, url: string): void {
  if (!isSearchPageOf(service, url, boardUrl)) return
  const all = load()
  const k = keyOf(service.id, boardUrl)
  if (all[k] === url) return
  delete all[k]
  all[k] = url
  const keys = Object.keys(all)
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX))) delete all[old]
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // 書けなければ覚えない
  }
}
