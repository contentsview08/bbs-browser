// スレタイなどを言葉で探すときの、語の切り方と当て方(スマホのアプリの data/Search.kt の searchTerms・matchesTerms と同じ決まり):
// 空白で区切った語を全部含むものが当たる。全角・半角、大文字・小文字、かなの違いは normalizeForSearch でならす
import { normalizeForSearch } from './postBody'

/** 入力を語に切る(空白区切り。空なら []) */
export function searchTerms(query: string): string[] {
  return normalizeForSearch(query.trim()).split(/\s+/).filter(Boolean)
}

/** text が語を全部含むか(語がなければ true) */
export function matchesTerms(text: string, terms: string[]): boolean {
  if (terms.length === 0) return true
  const hay = normalizeForSearch(text)
  return terms.every((t) => hay.includes(t))
}
