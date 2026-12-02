// 上げた画像の引き当て(部品に DB を渡して回さなくて済むように、ここに置く):
// - 「同じ画像ならもう一度上げない」: App が DB(アップロード履歴の hash 列)を結び付け、useMediaInput が上げる前に引く
// - 「自分が上げた画像か(置き場から消す URL)」: App が履歴を写しておき、サムネイルの右クリック(PostArticle)が同期で引く

let lookup: ((hash: string) => Promise<string | undefined>) | undefined

/** App が DB を開いたら結び付ける(閉じたら undefined) */
export function setUploadLookup(fn: typeof lookup) {
  lookup = fn
}

/** 同じ中身の画像を前に上げていれば、その URL */
export async function lookupUploaded(hash: string): Promise<string | undefined> {
  try {
    return await lookup?.(hash)
  } catch {
    return undefined
  }
}

/** ファイルの中身の SHA-256(16 進)。読めなければ undefined */
export async function hashFile(file: File): Promise<string | undefined> {
  try {
    const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return undefined
  }
}

/** 自分が上げた画像(URL → 置き場から消す URL)。App が履歴を読んで写し、上げた・消したときに写し直す */
let own = new Map<string, string | undefined>()
export function setOwnUploads(list: { url: string; deleteUrl?: string }[]) {
  own = new Map(list.map((u) => [u.url, u.deleteUrl]))
}
/** 自分が上げた画像なら true(消す URL がなくても) */
export function isOwnUpload(url: string): boolean {
  return own.has(url)
}
/** 自分が上げた画像の、置き場から消す URL(なければ undefined) */
export function ownUploadDeleteUrl(url: string): string | undefined {
  return own.get(url)
}
