// 画像のアップロード。設定の上げ先(uploadHost)に 1 枚ずつ上げる(スマホ版の data/Uploader.kt と同じ)。
// 上げたファイルは公開される。EXIF もそのまま残るので、描き直して取り除いてから上げる。
// どの置き場も、そのサイトが公開している API だけを使う(サイトの画面を自動で操作しない。規約で禁じられている):
// - Pixhost(既定。https://api.pixhost.to/ の API v2。鍵なし。規約 7 条が API からの利用を認め、削除も API にある)。画像だけ・10MB まで
// - tadaup(ただのうｐろだ。https://tadaup.jp/api/ の公開 API。鍵は仕様ページで配られている共通のもの。画像・動画・音声 100MB まで。削除はページで)
// - imgbb(https://api.imgbb.com)は利用者が登録した API キーで使う
// - imgur は API の Client-ID が今は発行できないので、ブラウザでアップロードの画面を開くだけ(ページの自動操作や枠に入れるのは規約で禁止)。上げたリンクは利用者が貼る
// 成人向けの画像は、Pixhost(content_type=1)・tadaup(r18=yes)の決まりでそう分類して上げる(adult)

import { fetch } from '@tauri-apps/plugin-http'
import { UPLOADER_UA as USER_AGENT } from './userAgent'
import { SCRUBBABLE_VIDEO, scrubVideoLocation } from '../utils/videoLocation'

const PIXHOST = 'https://api.pixhost.cc'
const TADAUP = 'https://tadaup.jp/wp-json/custom/v1/upload'
/** tadaup の API の仕様ページ(https://tadaup.jp/api/)で配られている共通の鍵(Basic 認証)。変わることがあるので、設定で書き換えられる */
export const TADAUP_DEFAULT_AUTH = 'API:AoLU ets7 2zh3 gvqc cTEe BHfp'
/** imgur のアップロードの画面(ブラウザで開くだけ) */
export const IMGUR_UPLOAD_PAGE = 'https://imgur.com/upload'
const IMGBB = 'https://api.imgbb.com/1/upload'
/**
 * plugin-http は送る中身を数値の配列(JSON)にして Rust 側へ渡すので、大きすぎると固まる。アプリ側では 50MB までにする
 */
const MAX_BYTES = 50 * 1024 * 1024
/** Pixhost は 1 枚 10MB まで。超える画像(と動画)は tadaup に回す */
export const PIXHOST_MAX_BYTES = 10 * 1024 * 1024

/** 描き直して EXIF(撮影場所など)を取り除ける形式。GIF は描き直すとアニメが崩れるので外す */
const REENCODE = new Set(['image/jpeg', 'image/png', 'image/webp'])
/** 描き直さずにそのまま上げる画像(撮影場所などの情報を持たない。GIF は描き直すとアニメが崩れる) */
const PASS_THROUGH = new Set(['image/gif', 'image/bmp', 'image/svg+xml'])

/** 上げる前に確かめる。だめなら理由を返す */
function checkUpload(file: File): string | undefined {
  if (!/^(image|video)\//.test(file.type)) return '画像か動画だけを上げられます'
  if (file.size > MAX_BYTES) return 'このアプリから上げられるのは 50MB までです'
  return undefined
}

/** 上げ終わった画像(アップロード履歴に残す)。deleteUrl は置き場から消すための URL(uploadDeletion を参照) */
export interface UploadedFile {
  url: string
  name: string
  size: number
  withAccount: boolean
  hash?: string
  deleteUrl?: string
}

export interface UploadOptions {
  /** 長い辺がこれを超える画像は縮小する(px)。0 なら縮小しない */
  maxDimension: number
  /** 上げ先(設定 uploadHost) */
  host?: UploadHost
  /** imgbb の API キー(なければ imgbb は使わない) */
  imgbbApiKey?: string
  /** tadaup の鍵(user:password)。空なら仕様ページの共通の鍵 */
  tadaupAuth?: string
  /** 成人向けの画像として上げる(Pixhost の content_type=1・tadaup の r18=yes) */
  adult?: boolean
}

/**
 * 上げ先。どれも API で上げる。既定は ただのうｐろだ(鍵なし・動画も・国内)。
 * Pixhost に上げられないもの(動画・10MB 超)は tadaup に回す(routeHost)
 */
export type UploadHost = 'pixhost' | 'tadaup' | 'imgur' | 'imgbb'
export interface UploadHostDef {
  key: UploadHost
  name: string
  note: string
  /** 登録するキーの設定(なければ登録なしで上げられる) */
  setting?: 'imgbbApiKey'
  settingName?: string
  /** API ではなく、ブラウザでこのページを開くだけの上げ先(imgur)。上げたリンクは利用者が貼る */
  openPage?: string
}
/** 設定に出す上げ先(スマホ版の設定と同じ並び・言葉) */
export const UPLOAD_HOSTS: UploadHostDef[] = [
  { key: 'tadaup', name: 'ただのうｐろだ(tadaup)', note: '登録なし。画像・動画(100MB まで)。国内。削除はページで(削除パスをコピーして開く)' },
  { key: 'pixhost', name: 'Pixhost', note: '登録なし。画像だけ(10MB まで)。消えない。アプリから消せる。動画はただのうｐろだへ' },
  { key: 'imgur', name: 'imgur', openPage: IMGUR_UPLOAD_PAGE, note: 'ブラウザでアップロードの画面を開くだけ。上げたら出てきたリンクを本文に貼る(API の登録が今はできないため)' },
  { key: 'imgbb', name: 'imgbb', setting: 'imgbbApiKey', settingName: 'API キー', note: 'API キーを登録して使う。画像だけ。削除はページで' },
]
export const DEFAULT_UPLOAD_HOST: UploadHost = 'tadaup'
/** 今はない上げ先(catbox・サイトの画面で上げるもの・自動・0x0.st・uguu.se)の保存値は、既定に読み替える */
export function migrateUploadHost(v: string | undefined): UploadHost {
  if (UPLOAD_HOSTS.some((h) => h.key === v)) return v as UploadHost
  return DEFAULT_UPLOAD_HOST
}
/** API で上げるときに、登録が要るのにまだ登録していなければ、その理由 */
export function uploadHostProblem(host: UploadHost, o: { imgbbApiKey?: string }): string | undefined {
  if (host === 'imgbb' && !o.imgbbApiKey?.trim()) return 'imgbb の API キーが登録されていません(設定 → 画像のアップロード)'
  return undefined
}

/**
 * このファイルを実際に上げる置き場。Pixhost は画像だけ・10MB までなので、動画と大きい画像は tadaup に回す。
 * 上げた画像の大きさ(縮めたあと)で決めるので、prepare のあとに呼ぶ
 */
export function routeHost(host: UploadHost, type: string, size: number): UploadHost {
  if (host === 'pixhost' && (type.startsWith('video/') || size > PIXHOST_MAX_BYTES)) return 'tadaup'
  return host
}

/**
 * 画像を描き直す。EXIF などは描き直すと付かなくなり、大きすぎる画像はついでに縮める。
 * 描き直す必要がなければ(EXIF を残してよく、縮める必要もない)元のファイルのまま返す
 */
async function prepare(file: File, o: UploadOptions): Promise<Blob> {
  // 動画(MP4・MOV)は描き直せないので、moov の中の撮影場所だけを 0 に塗る
  if (SCRUBBABLE_VIDEO.has(file.type)) {
    const r = scrubVideoLocation(new Uint8Array(await file.arrayBuffer()))
    return r.found > 0 ? new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: file.type }) : file
  }
  // 描き直さずにそのまま上げてよい形式(場所などの情報を持たないもの)と、ほかの動画
  if (PASS_THROUGH.has(file.type) || file.type.startsWith('video/')) return file
  // HEIC・AVIF・TIFF など: 描けるなら JPEG に描き直す(EXIF の撮影場所が付いたまま上げないように)。描けなければ上げない
  const convert = !REENCODE.has(file.type)
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('この形式の画像は、撮影場所などを取り除けないので上げられません。JPEG か PNG にしてから上げてください')
  })
  const long = Math.max(bitmap.width, bitmap.height)
  const scale = o.maxDimension > 0 && long > o.maxDimension ? o.maxDimension / long : 1
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return canvas.convertToBlob({ type: convert ? 'image/jpeg' : file.type, quality: 0.9 })
}

/**
 * multipart/form-data の中身を自分で組み立てる。Android の plugin-http に FormData をそのまま渡すと、
 * 区切り(boundary)の付いた Content-Type が届かず、置き場が中身を読めないことがある
 */
async function multipart(fields: [string, string][], file: { name: string; fileName: string; type: string; data: Blob }) {
  const boundary = `----bbs-browser-${crypto.randomUUID()}`
  const enc = new TextEncoder()
  const quote = (v: string) => v.replace(/["\r\n]/g, '_')
  const parts: Uint8Array[] = []
  for (const [k, v] of fields) parts.push(enc.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`))
  parts.push(
    enc.encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${quote(file.fileName)}"\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
    ),
  )
  parts.push(new Uint8Array(await file.data.arrayBuffer()))
  parts.push(enc.encode(`\r\n--${boundary}--\r\n`))
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    bytes.set(p, at)
    at += p.length
  }
  return { bytes, contentType: `multipart/form-data; boundary=${boundary}` }
}

/** 上げた結果。host は上げ先の名前(知らせに出す) */
export interface UploadResult {
  url: string
  host: string
  /** 実際に上げた上げ先(routeHost で回したとき、設定と違う) */
  hostKey: UploadHost
  /** 置き場から消すための URL(uploadDeletion を参照)。返さない置き場は、置き場では消せない */
  deleteUrl?: string
}

/** 置き場の返事を、人に分かる言葉にする(スマホ版の Uploader.explain と同じ) */
function explainUploadError(status: number, text: string): string {
  const t = text.slice(0, 200)
  if (/paused/i.test(t) && /storage/i.test(t)) return `今は受け付けを止めています(置き場の不具合。「${t}」)`
  if (status === 413 || /too large/i.test(t)) return 'ファイルが大きすぎます'
  if (status === 414) return 'この形式の画像は受け付けません'
  if (status === 429) return '続けて上げすぎました。少し待ってから上げてください'
  if (status >= 500) return `置き場が落ちています(HTTP ${status})`
  if (!t) return `HTTP ${status}`
  if (t.startsWith('<')) return `受け付けませんでした(HTTP ${status})`
  return `${t}(HTTP ${status})`
}

/** multipart で送る。つながらなければ Error */
async function send(endpoint: string, fields: [string, string][], fileField: string, body: Blob, file: File, headers?: Record<string, string>): Promise<Response> {
  const { bytes, contentType } = await multipart(fields, { name: fileField, fileName: file.name || 'image', type: body.type || file.type, data: body })
  try {
    return await fetch(endpoint, { method: 'POST', body: bytes, headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': contentType, ...headers } })
  } catch (e) {
    throw new Error(`つながりませんでした(${e instanceof Error ? e.message : String(e)})`)
  }
}

/** JSON で返事をする置き場に上げる。pick で返事から URL を取り出す。だめなら、返事の文面から理由を作る */
async function postJsonTo(
  endpoint: string,
  fields: [string, string][],
  fileField: string,
  body: Blob,
  file: File,
  headers: Record<string, string>,
  pick: (j: unknown) => string | undefined,
  errorOf: (j: unknown) => string | undefined,
  /** 返事から、消すための URL を取り出す */
  pickDelete?: (j: unknown) => string | undefined,
  /** 返事から URL を取り出したあとに、本文に入れる URL へ直す(Pixhost: ページ → 画像そのもの) */
  resolve?: (url: string, j: unknown) => Promise<string>,
): Promise<{ url: string; deleteUrl?: string }> {
  const res = await send(endpoint, fields, fileField, body, file, headers)
  const text = await res.text()
  let j: unknown
  try {
    j = JSON.parse(text)
  } catch {
    j = undefined
  }
  const url = j !== undefined ? pick(j) : undefined
  if (res.ok && url?.startsWith('https://')) {
    const deleteUrl = j !== undefined ? pickDelete?.(j) : undefined
    return { url: resolve ? await resolve(url, j) : url, deleteUrl: deleteUrl?.startsWith('https://') ? deleteUrl : undefined }
  }
  if (res.status === 401 || res.status === 403) throw new Error(`鍵が通りませんでした(${(j !== undefined && errorOf(j)) || `HTTP ${res.status}`})`)
  throw new Error(explainUploadError(res.status, (j !== undefined && errorOf(j)) || text))
}

/** Pixhost の画像のページ(show_url)の形 */
const PIXHOST_SHOW = /^https:\/\/(?:www\.)?(pixhost\.(?:to|cc)|pixho\.st)\/show\/(.+)$/
/**
 * Pixhost の画像そのものの URL。API はページ(show_url)とサムネイル(th_url)を返し、画像そのものは返さないので、
 * ページを 1 回読んで(ブラウザで開くのと同じ GET)、その中の「img<数字>.pixhost.<ドメイン>/images/<同じ道>」を拾う。
 * 読めなければ、サムネイルの決まった形(t1 → img1、thumbs → images)から作る。どちらもだめならページの URL のまま
 */
export async function pixhostImageUrl(showUrl: string, thUrl: string | undefined, get: (url: string) => Promise<string | undefined> = getText): Promise<string> {
  const m = PIXHOST_SHOW.exec(showUrl)
  if (!m) return showUrl
  const path = m[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(String.raw`https://img\d+\.(?:pixhost\.(?:to|cc)|pixho\.st)/images/${path}`)
  const html = await get(showUrl)
  const found = html ? re.exec(html)?.[0] : undefined
  if (found) return found
  const fromThumb = thUrl?.replace(/^https:\/\/t(\d+)\.((?:pixhost\.(?:to|cc)|pixho\.st))\/thumbs\//, 'https://img$1.$2/images/')
  return fromThumb && fromThumb !== thUrl ? fromThumb : showUrl
}

async function getText(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    return res.ok ? await res.text() : undefined
  } catch {
    return undefined
  }
}

/** tadaup の削除パス(削除はページで。開くときにこれをコピーする)。乱数の英数字 */
function newDeletePass(): string {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const buf = new Uint8Array(16)
  crypto.getRandomValues(buf)
  return [...buf].map((b) => chars[b % chars.length]).join('')
}

/**
 * 上げて、ファイルの URL と上げ先を返す。
 * 上げた URL が本当に画像を返すかは、呼ぶ側(useMediaInput)が確かめる
 */
export async function uploadMedia(file: File, options: UploadOptions): Promise<UploadResult> {
  const problem = checkUpload(file)
  if (problem) throw new Error(problem)
  const body = await prepare(file, options)
  // 形式を変えたら(HEIC → JPEG)、名前と形式も合わせる(置き場が拡張子で見分けることがある)
  if (body.type && body.type !== file.type) {
    // 拡張子は、描き直した形から(WebKit は WebP を描けず PNG になることがある)
    const ext = body.type === 'image/png' ? 'png' : body.type === 'image/webp' ? 'webp' : 'jpg'
    file = new File([body], `${(file.name || 'image').replace(/\.[^.]*$/, '')}.${ext}`, { type: body.type })
  }
  const imgbbKey = options.imgbbApiKey?.trim()
  const adult = !!options.adult
  type J = {
    data?: { link?: string; url?: string; delete_url?: string; deletehash?: string; error?: string | { message?: string } }
    error?: string | { message?: string }
    show_url?: string
    th_url?: string
    manage_url?: string
    success?: boolean
    post_id?: string
    message?: string
  }
  const all: { key: UploadHost; host: string; up: () => Promise<{ url: string; deleteUrl?: string }> }[] = [
    {
      key: 'pixhost',
      host: 'Pixhost',
      up: () => {
        if (!file.type.startsWith('image/')) return Promise.reject(new Error('Pixhost に上げられるのは画像だけです'))
        if (body.size > PIXHOST_MAX_BYTES) return Promise.reject(new Error('Pixhost に上げられるのは 10MB までです'))
        // API v2(https://api.pixhost.to/)。content_type は 0(一般)/ 1(成人向け)。include_manage_url=1 で消すための URL(manage_url)が返る
        return postJsonTo(
          `${PIXHOST}/images`,
          [
            ['content_type', adult ? '1' : '0'],
            ['include_manage_url', '1'],
          ],
          'img',
          body,
          file,
          {},
          (j) => (j as J).show_url,
          (j) => (j as J).message,
          (j) => (j as J).manage_url,
          (url, j) => pixhostImageUrl(url, (j as J).th_url),
        )
      },
    },
    {
      key: 'tadaup',
      host: 'ただのうｐろだ',
      up: () => {
        // 公開 API(https://tadaup.jp/api/)。Basic 認証の鍵は仕様ページで配られている共通のもの。r18 は yes / no。
        // delete_pass を付けて上げ、消すときは投稿ページ(post_id)でそのパスを入れる(削除の API はまだない)
        // 鍵は WordPress の application password(空白入り)。そのまま user:password を base64 にする
        const auth = options.tadaupAuth?.trim() || TADAUP_DEFAULT_AUTH
        const pass = newDeletePass()
        return postJsonTo(
          TADAUP,
          [
            ['r18', adult ? 'yes' : 'no'],
            ['delete_pass', pass],
          ],
          'file[]',
          body,
          file,
          { Authorization: `Basic ${btoa(auth)}` },
          (j) => {
            const u = (j as { url?: unknown }).url
            return typeof u === 'string' ? u : Array.isArray(u) && typeof u[0] === 'string' ? u[0] : undefined
          },
          (j) => (j as J).message,
          (j) => {
            const page = (j as J).post_id
            return typeof page === 'string' && page.startsWith('https://') ? `${page}#delete_pass=${pass}` : undefined
          },
        )
      },
    },
    {
      key: 'imgur',
      host: 'imgur',
      // ブラウザで開くだけの上げ先。ここへは来ない(useMediaInput が先にページを開く)
      up: () => Promise.reject(new Error('imgur はブラウザのアップロードの画面で上げます(上げたリンクを本文に貼ってください)')),
    },
    {
      key: 'imgbb',
      host: 'imgbb',
      up: () => {
        if (!imgbbKey) return Promise.reject(new Error('API キーが設定されていません(設定 → 画像のアップロード)'))
        if (!file.type.startsWith('image/')) return Promise.reject(new Error('imgbb に上げられるのは画像だけです'))
        // imgbb の API(https://api.imgbb.com/)。返事の data.url が画像の URL、data.delete_url が消すためのページ(API では消せない)
        return postJsonTo(
          `${IMGBB}?key=${encodeURIComponent(imgbbKey)}`,
          [],
          'image',
          body,
          file,
          {},
          (j) => (j as J).data?.url,
          (j) => {
            const e = (j as J).error
            return typeof e === 'string' ? e : e?.message
          },
          (j) => (j as J).data?.delete_url,
        )
      },
    },
  ]
  const host = routeHost(options.host ?? DEFAULT_UPLOAD_HOST, file.type, body.size)
  const t = all.find((h) => h.key === host)!
  try {
    return { ...(await t.up()), host: t.host, hostKey: t.key }
  } catch (e) {
    throw new Error(`${t.host}: ${e instanceof Error ? e.message : String(e)}`)
  }
}

/**
 * 上げた画像を置き場から消す手立て(履歴の deleteUrl から)。
 * - api: アプリから消せる(Pixhost の manage_url・imgur の deletehash。どちらも公式の API)
 * - page: 置き場の削除ページを開いて消す(imgbb の delete_url・tadaup の投稿ページ。tadaup は削除パスを一緒に渡す)
 */
export type UploadDeletion = { kind: 'api'; host: 'Pixhost' } | { kind: 'page'; host: string; url: string; pass?: string }
/** Pixhost のドメイン(manage_url の形は公開されていないので、Pixhost のどのドメインでも「最後の区切りがトークン」として扱う) */
const PIXHOST_HOST = /^https:\/\/(?:[a-z0-9-]+\.)*(?:pixhost\.(?:to|cc)|pixho\.st)\//
export function uploadDeletion(deleteUrl: string | undefined): UploadDeletion | undefined {
  if (!deleteUrl) return undefined
  // Pixhost の delete_url は上げたときの manage_url だけなので、Pixhost のドメインならアプリから消せる
  if (PIXHOST_HOST.test(deleteUrl)) return { kind: 'api', host: 'Pixhost' }
  // 前の版で imgur の API に上げたもの(deletehash)は、Client-ID がもう発行できないので消せない
  if (/^https:\/\/api\.imgur\.com\//.test(deleteUrl)) return undefined
  const tadaup = /^(https:\/\/tadaup\.jp\/[^#]*)#delete_pass=([^&#]+)$/.exec(deleteUrl)
  if (tadaup) return { kind: 'page', host: 'ただのうｐろだ', url: tadaup[1], pass: tadaup[2] }
  if (/^https:\/\/ibb\.co\//.test(deleteUrl)) return { kind: 'page', host: 'imgbb', url: deleteUrl }
  return { kind: 'page', host: '置き場', url: deleteUrl }
}

/**
 * 置き場から消す(uploadDeletion が api のもの)。
 * Pixhost: POST /management/{token}/delete(トークンは manage_url の最後の区切り。消すと失効する)
 */
export async function deleteUpload(deleteUrl: string): Promise<void> {
  const d = uploadDeletion(deleteUrl)
  if (d?.kind !== 'api') throw new Error('この置き場は、削除ページで消します')
  let res: Response
  try {
    // トークンは manage_url の最後の区切り(? や # の前)
    const token = deleteUrl.split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop()!
    res = await fetch(`${PIXHOST}/management/${encodeURIComponent(token)}/delete`, { method: 'POST', headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
  } catch (e) {
    throw new Error(`つながりませんでした(${e instanceof Error ? e.message : String(e)})`)
  }
  // 410 は「もう消えている(か鍵が失効している)」。消えた扱いにして履歴から外せるようにする
  if (res.ok || res.status === 410) return
  if (res.status === 404) throw new Error('置き場に見つかりません(もう消えているか、消すための鍵が違います)')
  throw new Error(`消せませんでした(HTTP ${res.status})`)
}
