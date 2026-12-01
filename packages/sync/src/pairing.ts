// 端末を足すコード(docs/sync-drive.md 5.5)。obb2.<K の Base64URL>.<更新用のトークンの UTF-8 の Base64URL>。QR もコピー用のコードも同じ文字列。
// 前の同期サーバーのコード(obb1)は読まず、見分けて案内だけ出す
import { fromBase64Url, fromUtf8, toBase64Url, utf8 } from './bytes'
import { KEY_BYTES } from './keys'
import { SyncApiError } from './engine/transport'

/** 前の同期サーバーのコード(obb1)か。読んだら、サーバーの同期は終わった案内(server_code)を出す */
export function isServerPairingCode(code: string): boolean {
  return code.trim().startsWith('obb1.')
}

// メールは入れない(読んだ端末が Google に聞いて確かめる)
const DRIVE_PREFIX = 'obb2'
/** Google の更新用のトークンは 100 文字ほど。QR に収まる長さで切る */
const REFRESH_TOKEN_MAX = 512

export interface DrivePairingCode {
  k: Uint8Array
  refreshToken: string
}

const refreshTokenOk = (t: string) => t.length > 0 && t.length <= REFRESH_TOKEN_MAX && /^[\x21-\x7e]+$/.test(t)

export function encodeDrivePairingCode(c: DrivePairingCode): string {
  if (c.k.length !== KEY_BYTES || !refreshTokenOk(c.refreshToken)) throw new SyncApiError('bad_code')
  return [DRIVE_PREFIX, toBase64Url(c.k), toBase64Url(utf8(c.refreshToken))].join('.')
}

/** 形だけを確かめる。トークンが使えるかは Google に聞くまで分からない */
export function parseDrivePairingCode(code: string): DrivePairingCode {
  const parts = code.trim().split('.')
  if (parts.length !== 3 || parts[0] !== DRIVE_PREFIX) throw new SyncApiError('bad_code')
  try {
    const k = fromBase64Url(parts[1])
    const refreshToken = fromUtf8(fromBase64Url(parts[2]))
    if (k.length !== KEY_BYTES || !refreshTokenOk(refreshToken)) throw new SyncApiError('bad_code')
    return { k, refreshToken }
  } catch {
    throw new SyncApiError('bad_code')
  }
}
