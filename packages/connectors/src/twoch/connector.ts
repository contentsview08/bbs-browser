// 2ch 互換コネクタ(標準コネクタ)。5ch・eddist などを読む。

import type {
  Board,
  BoardInfo,
  Connector,
  ConnectorContext,
  Encoding,
  FetchPostsResult,
  HttpResponse,
  LoginResult,
  PostInput,
  PostResult,
  ThreadSummary,
} from '../types'
import { POST_FAILED, parseBbsCgiResponse, parseConfirmForm, parseBbsMenuHtml, parseBbsMenuJson, parseDat,
  kakoHtmlToDat, parseSubjectTxt, splitAuthorId } from './parse'
import { createdAtOfKey, parseKeyValue } from '../common'
import { encodeShiftJisForm, shiftJisByteLength } from '../sjis'
import { declaredCharset, detectEncoding, encodeUtf8Form } from '../encoding'
import { getConditional } from '../conditional'
import { gunzip, isGzip } from '../gzip'

/** dat 差分取得の続き */
interface DatCursor {
  /** 読み終えたバイト数(最後の改行まで) */
  bytes: number
  postCount: number
  lastModified?: string
  /** 過去ログから取った(中身はもう変わらないので、次からは取りに行かない) */
  kako?: boolean
}

const ID = '2ch-compat'
const LF = 0x0a

/**
 * 5ch は 5ch.net から 5ch.io へ移った。5ch.net への POST は、リダイレクトで本文のない GET に変わって書き込めないので、
 * 初めから 5ch.io へ送る。5ch・bbspink は https に揃える(http のままだと別の板として覚えてしまう)
 */
export function to5chIo(url: string): string {
  return url
    .replace(/^https?:\/\/((?:[a-z0-9]+\.)?)5ch\.net(?=[/?#]|$)/, (_, sub: string) => `https://${sub}5ch.io`)
    .replace(/^http:\/\/((?:[a-z0-9]+\.)?(?:5ch\.io|bbspink\.com))(?=[/?#]|$)/, 'https://$1')
}

/**
 * dat 落ちしたスレの過去ログの dat の置き場の候補。先にあるものから試す。
 * - 5ch・bbspink: 板/oyster/キーの頭 4 桁/キー.dat(2026-10 時点でログインなしで取れる)を先に
 * - 2ch 互換で一般的な過去ログ倉庫: 10 桁のキーは 板/kako/頭 4 桁/頭 5 桁/キー、9 桁は 板/kako/頭 3 桁/キー。
 *   dat.gz か dat のどちらかがあるので、両方を試す(エッヂは .dat だけ。2026-11 に確かめた)
 * それ以外の桁のキーは、置き場の決まりが分からないので kako を試さない
 */
export function kakoDatUrls(boardUrl: string, key: string): string[] {
  const base = to5chIo(boardUrl).replace(/\/?$/, '/')
  const out: string[] = []
  const host = new URL(base).hostname
  if (/(?:^|\.)(?:5ch\.io|5ch\.net|bbspink\.com)$/.test(host)) out.push(`${base}oyster/${key.slice(0, 4)}/${key}.dat`)
  // 5ch の板のサーバーの kako(古い過去ログ倉庫)は、もう置かれていない(2026-12 に確かめた)。試さずに、過去ログの閲覧のページ(kako.5ch.io)へ進む
  if (/(?:^|\.)5ch\.(?:io|net)$/.test(host)) return out
  const dir = /^\d{10}$/.test(key) ? `${key.slice(0, 4)}/${key.slice(0, 5)}/` : /^\d{9}$/.test(key) ? `${key.slice(0, 3)}/` : undefined
  if (dir) out.push(`${base}kako/${dir}${key}.dat.gz`, `${base}kako/${dir}${key}.dat`)
  return out
}

/** 読み取ったバイト列の文字コード。切り詰めた本文は body で渡す */
function encodingOf(res: HttpResponse, body: Uint8Array = res.body): Encoding {
  return detectEncoding(body, res.headers['content-type'])
}

/** 板が UTF-8 か。読んだ本文から覚える(書き込みをその板の文字コードで送るため) */
const utf8Boards = new Map<string, boolean>()
const boardKey = (boardUrl: string) => to5chIo(boardUrl).replace(/^https?:\/\//, '').replace(/\/?$/, '/')

/**
 * 板の文字コードを覚える。応答の Content-Type(か HTML の meta)の charset を先に見る。本文が ASCII だけで宣言もないときは
 * 手がかりがないので覚えない。本文に日本語があるときは中身の形で決め、宣言は矛盾しないときの裏付けにする(detectEncoding と同じ順)
 */
function rememberBoardEncoding(boardUrl: string, res: HttpResponse, body: Uint8Array = res.body): void {
  const contentType = res.headers['content-type']
  const hasJapanese = body.some((c) => c >= 0x80)
  if (!hasJapanese && !declaredCharset(body, contentType)) return
  utf8Boards.set(boardKey(boardUrl), detectEncoding(body, contentType) === 'utf-8')
}

/** 書き込む前に、板が UTF-8 かを確かめる。まだ分からなければ SETTING.TXT を 1 度だけ見る。読めなければ Shift_JIS で送る */
async function isUtf8Board(postUrl: string, bbs: string | undefined, ctx: ConnectorContext): Promise<boolean> {
  if (!bbs) return false
  const boardUrl = postUrl.replace(/test\/bbs\.cgi.*$/, `${bbs}/`)
  const key = boardKey(boardUrl)
  const known = utf8Boards.get(key)
  if (known !== undefined) return known
  try {
    const res = await ctx.http.get(`${boardUrl}SETTING.TXT`)
    if (res.status >= 200 && res.status < 300) rememberBoardEncoding(boardUrl, res)
  } catch {
    // 確かめられなくても書き込みは止めない
  }
  if (!utf8Boards.has(key)) utf8Boards.set(key, false)
  return utf8Boards.get(key) === true
}

/** dat の形か。最初の行に区切りの <> がある */
const looksLikeDat = (text: string) => text.split('\n').find((l) => l.trim() !== '')?.includes('<>') === true

function ensureOk(res: HttpResponse, url: string): void {
  if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}: ${url}`)
}

function datUrl(thread: ThreadSummary): string {
  return `${to5chIo(thread.boardUrl)}dat/${thread.key}.dat`
}

/** dat の応答が、同じホスト・同じパスへの移動(301・303・307・308。http → https など)なら、その行き先。ほかは undefined */
export function datMovedTo(url: string, status: number, location: string | undefined): string | undefined {
  if (![301, 303, 307, 308].includes(status) || !location) return undefined
  try {
    const from = new URL(url)
    const to = new URL(location, url)
    return to.hostname === from.hostname && to.pathname === from.pathname && to.href !== from.href && /^https?:$/.test(to.protocol) ? to.href : undefined
  } catch {
    return undefined
  }
}

/** 5ch のスレの、過去ログの閲覧のページの URL(5ch でなければ undefined) */
export function kakoReadCgiUrl(boardUrl: string, key: string): string | undefined {
  try {
    const u = new URL(boardUrl)
    if (!/(^|\.)5ch\.(net|io)$/.test(u.hostname)) return undefined
    const board = u.pathname.split('/').filter(Boolean).at(-1)
    return board ? `https://kako.5ch.io/test/read.cgi/${board}/${key}/` : undefined
  } catch {
    return undefined
  }
}

/**
 * 確認画面のフォームの送り先。元の書き込み先と同じオリジン(スキーム・ホスト・ポート)のときだけ使う。
 * 違えば元の書き込み先へ送る(悪い板が別の掲示板への書き込みを確認させ、その掲示板の Cookie 付きで任意の本文を書かせるのを防ぐ)
 */
export function confirmTarget(url: string, action: string | undefined): string {
  if (!action) return url
  try {
    const to = new URL(action, url)
    return to.origin === new URL(url).origin ? to.href : url
  } catch {
    return url
  }
}

/** 書き込みの中身(板・スレ・本文・名前・メール・スレタイ)は、確認画面の隠し項目で書き換えさせない。ほかの隠し項目は足す */
const CONFIRM_PROTECTED = ['bbs', 'key', 'MESSAGE', 'FROM', 'mail', 'subject']
export function confirmFields(fields: Record<string, string>, hidden: Record<string, string>): Record<string, string> {
  const out = { ...fields, ...hidden }
  for (const k of CONFIRM_PROTECTED) {
    if (k in fields) out[k] = fields[k]
    else delete out[k]
  }
  return out
}

/**
 * bbs.cgi へ送って応答を読み分ける(書き込み・スレ立て・書き込み確認の承諾で共通)。
 * 5ch の初めての書き込みでは「書き込み確認」が返る。利用規約への承諾なので勝手には送り直さず、
 * 確認画面のフォームの項目と送り先を添えて返す。承諾されたら submitConfirm で送る
 */
async function sendBbsCgi(
  url: string,
  fields: Record<string, string>,
  referer: string,
  ctx: ConnectorContext,
  excludeCookies: string[] = [],
): Promise<PostResult> {
  url = to5chIo(url)
  referer = to5chIo(referer)
  const form = (await isUtf8Board(url, fields.bbs, ctx)) ? encodeUtf8Form(fields) : encodeShiftJisForm(fields)
  const res = await ctx.http.post(url, form, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: referer },
    excludeCookies,
  })
  const html = ctx.decode(res.body, encodingOf(res))
  const r = parseBbsCgiResponse(html)
  if (r.status === 'confirm') {
    const confirmForm = parseConfirmForm(html)
    return {
      status: 'confirm',
      message: r.message,
      html,
      confirm: {
        url: confirmTarget(url, confirmForm.action),
        fields: confirmFields(fields, confirmForm.hidden),
        referer,
        excludeCookies,
      },
    }
  }
  if (r.status === 'ok') {
    // eddist は書き込んだレスの番号を x-resnum で返す
    const n = Number(res.headers['x-resnum'])
    return Number.isInteger(n) && n > 0 ? { ...r, resNumber: n } : r
  }
  if (r.status === 'error' && res.status >= 400 && r.message === POST_FAILED) return { status: 'error', message: `HTTP ${res.status}`, html }
  return { ...r, html }
}

/** subject.txt の中身がスレ一覧の形か(空の板もある)。エラーのページなどを、空のスレ一覧と取り違えないため */
export function looksLikeSubject(text: string): boolean {
  const first = text.split('\n').find((l) => l.trim() !== '')
  return first === undefined || /^\d+\.(?:dat|cgi)<>/.test(first)
}

/**
 * 板が本当にあるかを、スレ一覧(subject.txt)を取って確かめる。なければ理由を付けて投げる
 * (形だけ板の URL に見えるものを、空の板として開いてしまわないように)
 */
async function ensureBoard(boardUrl: string, ctx: ConnectorContext): Promise<void> {
  const url = `${boardUrl}subject.txt`
  let res: HttpResponse
  try {
    res = await ctx.http.get(url)
  } catch (e) {
    throw new Error(`板に届きません(${e instanceof Error ? e.message : String(e)})`)
  }
  if (res.status === 404) throw new Error('板が見つかりません(HTTP 404)')
  if (res.status < 200 || res.status >= 300) throw new Error(`板を開けません(HTTP ${res.status})`)
  if (!looksLikeSubject(ctx.decode(res.body, encodingOf(res))))
    throw new Error('掲示板の板ではないようです(スレ一覧の形ではありません)')
}

/** SETTING.TXT を読む。取れなくても困らない情報なので、失敗したら空で返す */
async function readSettingTxt(boardUrl: string, ctx: ConnectorContext): Promise<BoardInfo> {
  try {
    const res = await ctx.http.get(`${to5chIo(boardUrl)}SETTING.TXT`)
    if (res.status < 200 || res.status >= 300) return {}
    rememberBoardEncoding(boardUrl, res)
    const s = parseKeyValue(ctx.decode(res.body, encodingOf(res)))
    const num = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : undefined)
    const lineNumber = num(s.BBS_LINE_NUMBER)
    return {
      title: s.BBS_TITLE || undefined,
      nonameName: s.BBS_NONAME_NAME || undefined,
      limits: {
        messageBytes: num(s.BBS_MESSAGE_COUNT),
        // 5ch(2ch 互換)の本文の行数の上限は BBS_LINE_NUMBER の 2 倍
        lines: lineNumber === undefined ? undefined : lineNumber * 2,
        nameBytes: num(s.BBS_NAME_COUNT),
        mailBytes: num(s.BBS_MAIL_COUNT),
        subjectBytes: num(s.BBS_SUBJECT_COUNT),
      },
    }
  } catch {
    return {}
  }
}

/** 板の URL から、板名と書き込み先・スレの URL を作る。板の前に道があれば(https://host/bbs/板/)、test はその下にある */
export function boardPathOf(boardUrl: string): { bbs: string; postUrl: string; threadUrl: (key: string) => string } {
  const u = new URL(to5chIo(boardUrl))
  const parts = u.pathname.split('/').filter(Boolean)
  const bbs = parts.pop() ?? ''
  const root = [u.origin, ...parts].join('/')
  return { bbs, postUrl: `${root}/test/bbs.cgi`, threadUrl: (key) => `${root}/test/read.cgi/${bbs}/${key}/` }
}

function threadWebUrl(thread: ThreadSummary): string {
  return boardPathOf(thread.boardUrl).threadUrl(thread.key)
}

/** これより先の日時は、スレが立った時刻としては信用しない */
const FUTURE_TOLERANCE_MS = 24 * 60 * 60 * 1000

/**
 * スレが立った日時。5ch のお知らせスレ(9240230830 など)は番号がわざと未来になっていて、勢いの計算が狂うので、未来の日時は「不明」にする
 */
export function createdAtOf(key: string, now = Date.now()): Date | undefined {
  return isAnnouncementKey(key, now) ? undefined : createdAtOfKey(key)
}

/** 立てた人の ID が付いたスレ一覧(subject-metadent.txt)がある掲示板(エッヂ) */
const hasAuthorSubject = (boardUrl: string) => /^https?:\/\/[^/]*eddibb\.cc\//.test(boardUrl)

/**
 * subject-metadent.txt が読めなかった板と、その時刻。しばらくは subject.txt だけを読む
 * (前は毎回 metadent を試してから subject.txt を読み、一覧 1 回が 2 リクエストになっていた)
 */
const metaFailedAt = new Map<string, number>()
const META_RETRY_MS = 60 * 60 * 1000

/** スレ一覧のファイルを読む。条件付きで取り、変わっていなければ前の本文。boardUrl を渡すと、ないときに「板が見つかりません」と分かる言葉で断る */
async function readSubject(url: string, ctx: ConnectorContext, boardUrl?: string): Promise<string> {
  const res = await getConditional(url, ctx)
  if (res.status === 404) throw new Error(`板が見つかりません(HTTP 404): ${boardUrl ?? url}`)
  ensureOk(res, url)
  const text = ctx.decode(res.body, encodingOf(res))
  rememberBoardEncoding(url.replace(/[^/]*$/, ''), res)
  if (!looksLikeSubject(text)) throw new Error(`スレ一覧を読めませんでした(掲示板の板ではないかもしれません): ${boardUrl ?? url}`)
  return text
}

/** お知らせスレの番号。10 桁で、日時にするとずっと先(番号がわざと未来になっている。9240230830 など) */
export function isAnnouncementKey(key: string, now = Date.now()): boolean {
  const date = createdAtOfKey(key)
  return date !== undefined && date.getTime() > now + FUTURE_TOLERANCE_MS
}

// スレの URL。/test/read.cgi/ の前に道(ディレクトリ)があってもよい(https://host/bbs/test/read.cgi/板/キー なら、板は https://host/bbs/板/)
const THREAD_URL = /^(https?:\/\/[^/?#]+(?:\/[^?#]*?)?)\/test\/read\.cgi\/([^/?#]+)\/(\d+)/
/**
 * 5ch・bbspink のスマホ向けの見え方(itest)。本当の板は「サーバー名.ドメイン/板/」にある。
 * - スレ: https://itest.bbspink.com/mercury/test/read.cgi/avideo/1788606033(サーバー名が道に入っている。ないこともある)
 * - 板: https://itest.bbspink.com/subback/avideo(サーバー名は入っていないので、そのページから探す)
 */
const ITEST_THREAD = /^https?:\/\/itest\.(5ch\.net|5ch\.io|bbspink\.com)\/(?:([a-z0-9]+)\/)?test\/read\.cgi\/([^/?#]+)\/(\d+)/
const ITEST_BOARD = /^https?:\/\/itest\.(5ch\.net|5ch\.io|bbspink\.com)\/subback\/([^/?#]+)/
/**
 * 5ch・bbspink の過去ログの閲覧の場所(kako.5ch.io/test/read.cgi/板/キー/)。本当のサーバー名がないので、itest と同じく板のページから探す
 * (過去ログの検索サイトの結果がこの形。そのまま板として確かめると「板がない」となり、開けなかった)
 */
const KAKO_THREAD = /^https?:\/\/kako\.(5ch\.net|5ch\.io|bbspink\.com)\/test\/read\.cgi\/([^/?#]+)\/(\d+)/
const BOARD_URL = /^(https?:\/\/[^/]+)\/([^/?#]+)\/?(?:subject\.txt)?(?:[?#].*)?$/

/** 通信なしで分かる URL の解釈。スマホ版の bbs/UrlRoute.kt と同じ決まりで、正は packages/conformance/url.json */
export type TwoChRoute =
  | { kind: 'thread'; boardUrl: string; key: string }
  | { kind: 'board'; boardUrl: string }
  /** itest でサーバー名が URL にないもの。板のページから探す(serverOf)。kako: 過去ログの閲覧の URL から来た(dat 落ちしたスレ) */
  | { kind: 'itest'; domain: string; board: string; key?: string; kako?: true }

/** 板・スレの URL の形を読む。板が本当にあるかは、このあとスレ一覧を取って確かめる。形が合わなければ null */
export function routeTwoChUrl(rawUrl: string): TwoChRoute | null {
  const url = to5chIo(rawUrl.trim())
  const it = ITEST_THREAD.exec(url)
  if (it) {
    const [, domain, server, board, key] = it
    return server ? { kind: 'thread', boardUrl: `https://${server}.${domain}/${board}/`, key } : { kind: 'itest', domain, board, key }
  }
  const ib = ITEST_BOARD.exec(url)
  if (ib) return { kind: 'itest', domain: ib[1], board: ib[2] }
  const kk = KAKO_THREAD.exec(url)
  if (kk) return { kind: 'itest', domain: kk[1], board: kk[2], key: kk[3], kako: true }
  const t = THREAD_URL.exec(url)
  if (t) return t[2] === 'test' ? null : { kind: 'thread', boardUrl: `${t[1]}/${t[2]}/`, key: t[3] }
  const b = BOARD_URL.exec(url)
  // 最後に . のあるものはファイルで、板ではない(a.html など)
  if (!b || b[2] === 'test' || b[2].includes('.')) return null
  return { kind: 'board', boardUrl: `${b[1]}/${b[2]}/` }
}

/** 正規表現に文字列をそのまま入れるためのエスケープ */
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** itest の板のページから、その板のあるサーバー(mercury.bbspink.com など)を探す */
/** 分かった板のサーバー(ドメイン/板 → サーバーと時刻)。itest に何度も聞かない。板が引っ越すことがあるので 30 分まで */
const serverCache = new Map<string, { host: string; at: number }>()
const SERVER_CACHE_MS = 30 * 60 * 1000

/**
 * 板の本当のサーバー。覚えたもの → (dat 落ちしたスレのときだけ)手元の板の一覧 → itest の順に探す。
 * 手元の一覧は、板が引っ越す前の古い URL のことがあるので、dat 落ちしたスレ(過去ログの閲覧の URL から来たもの)のときだけ使う。
 * 古いサーバーでも、oyster が外れるだけで、最後の過去ログの閲覧のページは板の名前だけで読める。生きているスレは毎回 itest に聞く
 */
async function serverOf(domain: string, board: string, ctx: ConnectorContext, opts: { archived?: boolean } = {}): Promise<string> {
  const key = `${domain}/${board}`
  const cached = serverCache.get(key)
  if (cached && Date.now() - cached.at < SERVER_CACHE_MS) return cached.host
  const known = opts.archived ? ((await ctx.boardUrlsByDir?.(board).catch(() => [] as string[])) ?? []) : []
  for (const u of known) {
    try {
      const h = new URL(u).hostname
      // 手元の一覧から分かったものは覚えない(古いかもしれないので、生きているスレのときに使わないように)
      if (h.endsWith(`.${domain}`) && !h.startsWith('itest.') && !h.startsWith('kako.')) return h
    } catch {
      // 読めない URL は飛ばす
    }
  }
  const host = await serverOfItest(domain, board, ctx)
  serverCache.set(key, { host, at: Date.now() })
  return host
}

async function serverOfItest(domain: string, board: string, ctx: ConnectorContext): Promise<string> {
  const page = `https://itest.${domain}/subback/${board}`
  const res = await ctx.http.get(page)
  ensureOk(res, page)
  // 板の名前は URL から来るので、正規表現の記号が入っていてもそのままの文字として探す
  const re = new RegExp(`https?://([a-z0-9]+)\\.${escapeRegExp(domain)}/${escapeRegExp(board)}/`)
  const m = re.exec(ctx.decode(res.body, 'utf-8'))
  if (!m || m[1] === 'itest') throw new Error(`板のサーバーが分かりませんでした: ${page}`)
  return `${m[1]}.${domain}`
}

/** 最後の改行までを切り出す(書き込み途中の行を読まないため) */
function completeLines(body: Uint8Array): Uint8Array {
  const last = body.lastIndexOf(LF)
  return last < 0 ? body.subarray(0, 0) : body.subarray(0, last + 1)
}

/**
 * 5ch の BE のログイン画面(https://be.5ch.io/ のフォーム)。2026-10 時点で mail・pass・login を /log に送る作り。
 * 成功すると DMDM・MDMD の Cookie が .5ch.io に渡り、以後 5ch の板への書き込みに自動で付く
 */
const BE_LOGIN_URL = 'https://be.5ch.io/log'
/** BE にログインしたときに受け取る Cookie。BE を使わない書き込みでは外す */
const BE_COOKIES = ['DMDM', 'MDMD']

/** 書き込みで外す Cookie。BE を使うと言われていなければ、BE の Cookie を外す */
function excludedCookies(input: PostInput): string[] {
  return input.accounts?.includes('be') ? [] : BE_COOKIES
}

/**
 * BE にログインできたかを、返ってきたページで見分ける。
 * ログイン画面(パスワードの欄)がまた出ていれば失敗、出ていなければ成功とみなす
 */
export function beLoginSucceeded(status: number, html: string): LoginResult {
  if (status >= 400) return { ok: false, message: `BE のサーバーが応答しません(HTTP ${status})` }
  if (/<input[^>]+name=["']?pass["'\s>]/i.test(html))
    return { ok: false, message: 'ログインできませんでした。メールアドレスとパスワードを確かめてください' }
  return { ok: true, message: 'BE にログインしました' }
}

/** BE のアイコンを置いているドメイン。名前だけを許す(ポートや user@ の付いたものは当たらない) */
const BE_ICON_HOST = /^(?:[a-z0-9-]+\.)*(?:5ch\.io|5ch\.net|2ch\.net|bbspink\.com)$/i

/**
 * BE のアイコン。5ch では BE でログインして書き込むと、本文の 1 行目に「sssp://img.5ch.io/ico/nida.gif」のような
 * アイコンの場所が入る(sssp は https の読み替え)。1 行目にあれば、その画像の URL と、その行を除いた本文を返す
 */
export function splitBeIcon(body: string): { icon?: string; body: string } {
  const m = /^\s*sssp:\/\/(([^\s/]+)\/\S+\.(?:gif|png|jpe?g|webp))[ \t\u3000]*(?:\n|$)/i.exec(body)
  // アイコンはレスを出しただけで読みに行くので、本文に書けるだけのほかのホストへは送らない
  if (!m || !BE_ICON_HOST.test(m[2])) return { body }
  return { icon: `https://${m[1]}`, body: body.slice(m[0].length) }
}

/** したらばは専用のコネクタで読む */
const isShitaraba = (url: string) => /^https?:\/\/jbbs\.(?:shitaraba\.net|livedoor\.jp)\//.test(url)

export const twoChConnector: Connector = {
  id: ID,
  name: '2ch 互換',
  maxPosts: 1000,

  canHandle(url) {
    if (isShitaraba(url)) return false
    return THREAD_URL.test(url) || BOARD_URL.test(url) || ITEST_BOARD.test(url) || /\/bbsmenu\.(html|json)$/.test(url)
  },

  isThreadUrl(url) {
    return !isShitaraba(url) && THREAD_URL.test(url)
  },

  canonicalBoardUrl: to5chIo,

  splitPostIcon: splitBeIcon,

  async boardInfo(board, ctx) {
    return readSettingTxt(board.url, ctx)
  },

  async resolveUrl(rawUrl, ctx) {
    let route = routeTwoChUrl(rawUrl)
    if (route?.kind === 'itest') {
      const host = await serverOf(route.domain, route.board, ctx, { archived: route.kako })
      const boardUrl = `https://${host}/${route.board}/`
      route = route.key ? { kind: 'thread', boardUrl, key: route.key } : { kind: 'board', boardUrl }
    }
    if (!route) return null
    const { boardUrl } = route
    await ensureBoard(boardUrl, ctx)

    // 板名は SETTING.TXT の BBS_TITLE。取れなければディレクトリ名で代用する
    const name = (await readSettingTxt(boardUrl, ctx)).title || new URL(boardUrl).pathname.split('/').filter(Boolean).at(-1)!

    const board: Board = { connectorId: ID, url: boardUrl, name }
    if (route.kind !== 'thread') return { board }
    const { key } = route
    return {
      board,
      thread: { connectorId: ID, boardUrl, key, title: '', postCount: 0, order: 0, createdAt: createdAtOf(key) },
    }
  },

  async listBoards(site, ctx) {
    const res = await ctx.http.get(site.menuUrl)
    ensureOk(res, site.menuUrl)
    const isJson = site.menuUrl.split('?')[0].endsWith('.json')
    const text = ctx.decode(res.body, isJson ? 'utf-8' : encodingOf(res))
    const parsed = isJson ? parseBbsMenuJson(text) : parseBbsMenuHtml(text)
    return parsed.map((b): Board => ({ connectorId: ID, ...b, url: to5chIo(b.url) }))
  },

  async listThreads(board, ctx) {
    // エッヂは、スレタイの後ろに立てた人の ID が付いたスレ一覧(subject-metadent.txt)も出している。読めればそちらを使う
    const base = to5chIo(board.url)
    const tryMeta = hasAuthorSubject(board.url) && Date.now() - (metaFailedAt.get(base) ?? 0) >= META_RETRY_MS
    const meta = tryMeta
      ? await readSubject(`${base}subject-metadent.txt`, ctx).catch(() => {
          metaFailedAt.set(base, Date.now())
          return undefined
        })
      : undefined
    const text = meta ?? (await readSubject(`${base}subject.txt`, ctx, board.url))
    return parseSubjectTxt(text).map((e, order): ThreadSummary => {
      // スレタイの後ろの角かっこは、立てた人(エッヂの ID・BE 番号・ほかの板の名前や ID)
      const { title, authorId } = splitAuthorId(e.title)
      return {
        connectorId: ID,
        boardUrl: board.url,
        key: e.key,
        title,
        postCount: e.postCount,
        order,
        createdAt: createdAtOf(e.key),
        ...(isAnnouncementKey(e.key) && { announcement: true }),
        ...(authorId && { authorId }),
      }
    })
  },

  async fetchPosts(thread, rawCursor, ctx): Promise<FetchPostsResult> {
    const url = datUrl(thread)
    const cursor = rawCursor as DatCursor | null

    // 過去ログから取ったスレは、もう変わらないので取りに行かない
    if (cursor?.kako) return { status: 'notModified', posts: [], cursor, archived: true }

    /** dat 落ちしたとき。過去ログがあればそこから全部取り、なければ dat 落ちとだけ返す */
    const archived = async (): Promise<FetchPostsResult> => {
      for (const kako of kakoDatUrls(thread.boardUrl, thread.key)) {
        const res = await ctx.http.get(kako, { noRedirect: true })
        if (res.status !== 200 || res.body.length === 0) continue
        // dat.gz は gzip のまま届くことも、Content-Encoding で解かれて届くこともあるので、頭のバイトで見分ける
        const raw = isGzip(res.body) ? await gunzip(res.body) : res.body
        if (!raw) continue
        const body = completeLines(raw)
        const text = ctx.decode(body, encodingOf(res, body))
        const { posts, title } = looksLikeDat(text) ? parseDat(text) : { posts: [], title: undefined }
        if (posts.length > 0)
          return {
            status: cursor ? 'reset' : 'updated',
            posts,
            title,
            archived: true,
            cursor: { bytes: body.length, postCount: posts.length, kako: true } satisfies DatCursor,
          }
      }
      // 5ch: dat がどこにもない古いスレは、過去ログの閲覧のページ(kako.5ch.io)の HTML から読む(5ch は古いスレの dat を置かなくなった)
      const kakoPage = kakoReadCgiUrl(thread.boardUrl, thread.key)
      if (kakoPage) {
        const res = await ctx.http.get(kakoPage).catch(() => undefined)
        if (res && res.status === 200 && res.body.length > 0) {
          const dat = kakoHtmlToDat(ctx.decode(res.body, encodingOf(res)))
          const { posts, title } = dat ? parseDat(dat) : { posts: [], title: undefined }
          if (posts.length > 0)
            return { status: cursor ? 'reset' : 'updated', posts, title, archived: true, cursor: { bytes: 0, postCount: posts.length, kako: true } satisfies DatCursor }
        }
      }
      return { status: 'archived', posts: [], cursor }
    }

    // dat 落ちを 302 で知らせる板があるので、dat はリダイレクトをたどらずに取る(スマホ版と同じ)。
    // 同じホスト・同じパスへの移動(http → https など)だけは 1 度たどり、ほかの 3xx は dat 落ちと同じに扱う(前はエラーになった)
    const getDat = async (headers?: Record<string, string>) => {
      const res = await ctx.http.get(url, { ...(headers && { headers }), noRedirect: true })
      const moved = datMovedTo(url, res.status, res.headers['location'])
      return moved ? ctx.http.get(moved, { ...(headers && { headers }), noRedirect: true }) : res
    }
    const fetchAll = async (): Promise<FetchPostsResult> => {
      const res = await getDat()
      if (res.status === 404 || (res.status >= 300 && res.status < 400 && res.status !== 304)) return archived()
      ensureOk(res, url)
      const body = completeLines(res.body)
      const text = ctx.decode(body, encodingOf(res, body))
      // 200 で返るエラーのページをレスとして読むと、手元のログを置き換えてしまう
      if (text.trim() !== '' && !looksLikeDat(text)) {
        if (cursor) return { status: 'notModified', posts: [], cursor }
        throw new Error(`スレを読めませんでした: ${url}`)
      }
      rememberBoardEncoding(thread.boardUrl, res, body)
      const { posts, title } = parseDat(text)
      // 空か改行なしの本文で置き換えると、手元のログが全部消える
      if (cursor && posts.length === 0) return { status: 'notModified', posts: [], cursor }
      return {
        status: cursor ? 'reset' : 'updated',
        posts,
        title,
        cursor: { bytes: body.length, postCount: posts.length, lastModified: res.headers['last-modified'] } satisfies DatCursor,
      }
    }

    if (!cursor || cursor.bytes === 0) return fetchAll()

    // 1 バイト手前から取り、その 1 バイトが改行であることで「前回までの内容が変わっていない」と確かめる
    // 差分は圧縮しないで(gzip だとバイトの位置がずれる。OkHttp も Range のときは頼まない)
    const headers: Record<string, string> = { Range: `bytes=${cursor.bytes - 1}-`, 'Accept-Encoding': 'identity' }
    if (cursor.lastModified) headers['If-Modified-Since'] = cursor.lastModified
    const res = await getDat(headers)

    if (res.status === 304) return { status: 'notModified', posts: [], cursor }
    if (res.status === 404 || (res.status >= 300 && res.status < 400)) return archived()
    // 416 はファイルが縮んだ(あぼーん等)、200 はサーバーが Range を無視した
    if (res.status === 416 || res.status === 200) return fetchAll()
    if (res.status !== 206) ensureOk(res, url)
    if (res.body[0] !== LF) return fetchAll()

    const added = completeLines(res.body.subarray(1))
    const { posts } = parseDat(ctx.decode(added, encodingOf(res, added)), cursor.postCount + 1)
    return {
      status: 'updated',
      posts,
      cursor: {
        bytes: cursor.bytes + added.length,
        postCount: cursor.postCount + posts.length,
        lastModified: res.headers['last-modified'] ?? cursor.lastModified,
      } satisfies DatCursor,
    }
  },

  async createPost(thread, input, ctx) {
    const { bbs, postUrl } = boardPathOf(thread.boardUrl)
    return sendBbsCgi(
      postUrl,
      {
        bbs,
        key: thread.key,
        time: String(Math.floor(Date.now() / 1000)),
        FROM: input.name,
        mail: input.mail,
        MESSAGE: input.body,
        submit: '書き込む',
      },
      // 5ch はスレの URL を Referer に求める
      threadWebUrl(thread),
      ctx,
      excludedCookies(input),
    )
  },

  async createThread(board, input, ctx) {
    const { bbs, postUrl } = boardPathOf(board.url)
    return sendBbsCgi(
      postUrl,
      {
        bbs,
        subject: input.title,
        time: String(Math.floor(Date.now() / 1000)),
        FROM: input.name,
        mail: input.mail,
        MESSAGE: input.body,
        submit: '新規スレッド作成',
      },
      board.url,
      ctx,
      excludedCookies(input),
    )
  },

  submitConfirm(confirm, ctx) {
    return sendBbsCgi(confirm.url, confirm.fields, confirm.referer, ctx, confirm.excludeCookies)
  },

  postByteLength: shiftJisByteLength,

  accounts: [{ id: 'be', name: 'BE', site: '5ch', registerUrl: 'https://be.5ch.io/', hosts: ['5ch.io', '5ch.net', 'bbspink.com'] }],

  async login(accountId, credential, ctx) {
    if (accountId !== 'be') return { ok: false, message: `知らないアカウントです(${accountId})` }
    const body = new URLSearchParams({ mail: credential.user, pass: credential.password, login: '' }).toString()
    const res = await ctx.http.post(BE_LOGIN_URL, body, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: 'https://be.5ch.io/' },
    })
    return beLoginSucceeded(res.status, ctx.decode(res.body, encodingOf(res)))
  },

  threadWebUrl,
}
