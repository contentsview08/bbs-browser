// 2ch 互換形式(bbsmenu / subject.txt / dat)のパーサー。通信はしない純粋な関数だけを置く。

import { decodeEntities, htmlToText } from '../html'
import type { Post } from '../types'

export interface MenuBoard {
  url: string
  name: string
  category?: string
}

/** 板の URL の形(https://host/dir/)をしているものだけを板とみなす */
function isBoardUrl(url: string): boolean {
  return /^https?:\/\/[^/]+\/[^/?#]+\/$/.test(url)
}

/** 5ch の bbsmenu.json */
export function parseBbsMenuJson(text: string): MenuBoard[] {
  const json = JSON.parse(text) as {
    menu_list?: { category_content?: { url: string; board_name: string; category_name?: string }[] }[]
  }
  const boards: MenuBoard[] = []
  for (const cat of json.menu_list ?? []) {
    for (const b of cat.category_content ?? []) {
      if (isBoardUrl(b.url)) boards.push({ url: b.url, name: b.board_name, category: b.category_name })
    }
  }
  return distinctByUrl(boards)
}

/** 同じ板が 2 つのカテゴリに載っていても 1 つにする(先に出た方。スマホ版の distinctBy と同じ) */
function distinctByUrl(boards: MenuBoard[]): MenuBoard[] {
  const seen = new Set<string>()
  return boards.filter((b) => !seen.has(b.url) && !!seen.add(b.url))
}

/** 一般的な bbsmenu.html。<B>カテゴリ</B> の後に <A HREF=板URL>板名</A> が並ぶ形 */
export function parseBbsMenuHtml(html: string): MenuBoard[] {
  const boards: MenuBoard[] = []
  let category: string | undefined
  const re = /<b>([^<]+)<\/b>|<a\s+href=["']?([^"'\s>]+)["']?[^>]*>([^<]+)<\/a>/gi
  for (const m of html.matchAll(re)) {
    if (m[1] !== undefined) {
      category = decodeEntities(m[1].trim())
      continue
    }
    const url = m[2]
    if (category && isBoardUrl(url)) boards.push({ url, name: decodeEntities(m[3].trim()), category })
  }
  return distinctByUrl(boards)
}

export interface SubjectEntry {
  key: string
  title: string
  postCount: number
}

/** subject.txt の 1 行 = `1789358916.dat<>スレタイ (323)`。したらば系の `.cgi,` も受ける */
export function parseSubjectTxt(text: string): SubjectEntry[] {
  const entries: SubjectEntry[] = []
  // 同じスレが 2 行ある板がある。先の行(上の位置)を残す(スマホ版と同じ)
  const seen = new Set<string>()
  for (const line of text.split('\n')) {
    const m = /^(\d+)\.(?:dat<>|cgi,)(.*)\((\d+)\)\s*$/.exec(line.trimEnd())
    if (!m || seen.has(m[1])) continue
    seen.add(m[1])
    entries.push({ key: m[1], title: decodeEntities(m[2].trim()), postCount: Number(m[3]) })
  }
  return entries
}

/**
 * subject.txt の 1 行は「スレタイ [立てた人の ID] (レス数)」。最後の角かっこ 1 つ(「[xxx]」「［xxx］」)を立てた人の ID とし、残りをスレタイにする
 * (スマホ版の TwoCh.kt と同じ決まり。試験は packages/conformance/subject-author.json)。
 * 中身は数字(BE の板)でも何でもただの ID の文字列なので、そのまま持つ。エッヂの「★」は印で、外さないとレスの ID と一致しない。
 * 「[転載禁止]」のような決まり文句・「©」で始まるもの・スレタイが角かっこだけのときは 5ch の飾りなので、スレタイのまま
 */
export function splitAuthorId(title: string): { title: string; authorId?: string } {
  const m = /\s*[[［]([^[\]［］]{1,32})[\]］]\s*$/.exec(title)
  if (!m) return { title }
  const inner = m[1].trim()
  if (!inner || inner.includes('転載') || inner.startsWith('©')) return { title }
  const rest = title.slice(0, m.index).trimEnd()
  // スレタイが角かっこだけのときは、取り出さない(スレタイが空になるので)
  if (!rest) return { title }
  const id = /^(\S{1,20})★$/.exec(inner)?.[1] ?? inner
  return { title: rest, authorId: id }
}

/**
 * dat の 1 行 = `名前<>メール<>日付 ID:xxx<>本文<>スレタイ`(スレタイは 1 行目だけ)。
 * 形が崩れた行(あぼーんなど)も番号がずれないよう、1 行 1 レスとして返す。
 */
export function parseDatLine(line: string, no: number): { post: Post; title?: string } {
  const f = line.split('<>')
  if (f.length < 4) {
    return { post: { no, name: '', mail: '', date: '', body: htmlToText(line) } }
  }
  const [name, mail, dateField, body, title] = f
  const idMatch = /\sID:(\S+)/.exec(dateField)
  const date = dateField.replace(/\s(?:ID|BE):\S+/g, '').trim()
  return {
    post: {
      no,
      name: htmlToText(name),
      mail: decodeEntities(mail),
      date,
      id: idMatch?.[1],
      body: htmlToText(body),
    },
    title: title !== undefined && title.trim() !== '' ? decodeEntities(title.trim()) : undefined,
  }
}

/** 複数行をまとめて読む。startNo は最初の行のレス番号 */
/**
 * 5ch の過去ログの閲覧のページ(kako.5ch.io/test/read.cgi/板/キー/ の HTML)を、dat と同じ形の行にする。
 * 5ch は古いスレの dat を置かなくなった(dat・oyster・kako のどれにもない)が、このページはスレを丸ごと出している(2026-12 に確かめた)。
 * レスは <div id="番号" ... class="clear post">。名前は .postusername の <b>、日付は <time class="date">、ID は .uid、本文は .post-content。
 * 本文のリンク(>>番号・URL)は文字だけにする(dat の本文と同じ)。抜けた番号はあぼーんの行で埋めて、番号をずらさない。読めなければ空
 */
export function kakoHtmlToDat(html: string): string {
  const title = /<title>([\s\S]*?)<\/title>/i.exec(html)?.[1].trim() ?? ''
  const starts = [...html.matchAll(/<div id="(\d+)"[^>]*class="clear post"/g)]
  const lines: string[] = []
  starts.forEach((m, i) => {
    const no = Number(m[1])
    const block = html.slice(m.index, starts[i + 1]?.index ?? html.length)
    const user = /<span class="postusername"[^>]*>([\s\S]*?)<\/span>/.exec(block)?.[1] ?? ''
    const mail = /href="mailto:([^"]*)"/.exec(user)?.[1] ?? ''
    const name = /<b>([\s\S]*)<\/b>/.exec(user)?.[1] ?? ''
    const date = /<time class="date"[^>]*>([\s\S]*?)<\/time>/.exec(block)?.[1].trim() ?? ''
    const id = /<button type="button" class="uid"[^>]*>(ID:[^<\s]*)/.exec(block)?.[1]
    const content = /<div class="post-content"[^>]*>([\s\S]*?)<\/div>/.exec(block)?.[1] ?? ''
    const body = content
      .replace(/<br\s*\/?>/gi, '<br>')
      .replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, '$1')
      .replace(/<(?!br>)[^>]+>/gi, '')
      .replace(/\s*<br>\s*/g, ' <br> ')
      .trim()
    // 抜けた番号(消されたレスなど)はあぼーんの行で埋める
    while (lines.length < no - 1) lines.push('あぼーん<>あぼーん<>あぼーん<>あぼーん<>')
    if (lines.length >= no) return
    lines.push(`${name}<>${mail}<>${[date, id].filter(Boolean).join(' ')}<>${body}<>${lines.length === 0 ? title : ''}`)
  })
  return lines.length > 0 ? lines.join('\n') + '\n' : ''
}

export function parseDat(text: string, startNo = 1): { posts: Post[]; title?: string } {
  const posts: Post[] = []
  let title: string | undefined
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  lines.forEach((line, i) => {
    const r = parseDatLine(line, startNo + i)
    posts.push(r.post)
    if (r.title && !title) title = r.title
  })
  return { posts, title }
}

export type BbsCgiResult =
  | { status: 'ok'; message: string }
  | { status: 'confirm'; message: string }
  | { status: 'auth'; message: string; url?: string; code?: string }
  | { status: 'error'; message: string }

/** 応答から理由を読み取れなかったときの言葉 */
export const POST_FAILED = '書き込めませんでした'

/**
 * bbs.cgi の応答を読み分ける。
 * - `<!-- 2ch_X:true -->` や「書きこみました」は成功
 * - `2ch_X:cookie`(や「書き込み確認」「承諾して書き込む」の文面)は 5ch の書き込み確認
 * - 本文に認証ページの URL があれば認証待ち(eddist: 「認証コード'xxx'を用いて…/auth-code」)
 * - それ以外はエラー。本文のテキストをそのまま理由として返す
 */
export function parseBbsCgiResponse(html: string): BbsCgiResult {
  const kind = /2ch_X:(\w+)/.exec(html)?.[1]
  const title = htmlToText(/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').trim()
  const bodyHtml = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html
  const message = htmlToText(bodyHtml.replace(/\r?\n/g, '')).replace(/\n{2,}/g, '\n').trim()

  if (kind === 'true' || (!kind && title.includes('書きこみました'))) return { status: 'ok', message: message || title }
  // 書き込み確認は、目印(2ch_X:cookie)がなくても、文面や承諾のボタンで見分ける
  if (kind === 'cookie' || /書き込み確認|書込確認|承諾して書き込む/.test(html)) return { status: 'confirm', message }

  const url = /https?:\/\/[^\s<>"']+/.exec(message)?.[0]
  if (url && /auth|認証|ユーザー登録/.test(message)) {
    const code = /認証コード'([^']+)'|再認証コード'([^']+)'/.exec(message)
    return { status: 'auth', message, url, code: code?.[1] ?? code?.[2] }
  }
  return { status: 'error', message: message || title || POST_FAILED }
}

/** タグの属性を読む(クォートあり・なし、並び順はばらばら) */
function attrsOf(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-zA-Z_:][-\w:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return attrs
}

/** タグの名前から閉じ > までに当たる形を作る。クォートの中の > では切らない(確認画面の本文の「>>1」が消えないように) */
const tagPattern = (name: string) => new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi')

/**
 * 5ch の「書き込み確認」のフォームから、送り直すときに含める隠し項目(hidden・名前つきの送信ボタン)と送り先を読む。
 * 隠し項目を付けずに同じ内容を送り直すと、確認画面が繰り返されることがある
 */
export function parseConfirmForm(html: string): { action?: string; hidden: Record<string, string> } {
  const form = tagPattern('form').exec(html)
  const action = form ? attrsOf(form[0]).action : undefined
  const hidden: Record<string, string> = {}
  for (const m of html.matchAll(tagPattern('input'))) {
    const a = attrsOf(m[0])
    const type = (a.type ?? '').toLowerCase()
    // 隠し項目に加えて、名前つきの送信ボタン(「上記全てを承諾して書き込む」)の値も、ブラウザで押したときと同じく送る
    if ((type === 'hidden' || type === 'submit') && a.name) hidden[a.name] = a.value ?? ''
  }
  return { action: action || undefined, hidden }
}
