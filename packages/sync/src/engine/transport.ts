// 置き場との通信の口(HTTP の要求と応答の形)と、置き場(remote.ts の SyncRemote)が返す値の形。
// 実物の HTTP は差し替えで渡す。リダイレクトは実装が断る(トークンが別の先へ渡らないように)。
// 前は自前の同期サーバーの API(SyncApi)もここにあったが、置き場は Google ドライブだけになった(docs/sync-drive.md 7.4)
import type { SqlStatement } from './tables'

export interface SyncRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  url: string
  headers: Record<string, string>
  body?: string
  /** 読みながら数えて、超えたら打ち切る */
  maxBytes: number
  /** 要求の全体の上限 */
  timeoutMs: number
  /** 無通信がこれだけ続いたら打ち切る */
  idleTimeoutMs: number
}

export interface SyncResponse {
  status: number
  headers?: Record<string, string>
  body: string
}

/** 応答が上限を超えた。通信の失敗と分ける(オフラインに見せない) */
export class SyncResponseTooLarge extends Error {}

/** 実装はリダイレクトをたどらず Cookie を持たない。通信できないときは例外を投げる */
export interface SyncTransport {
  send(req: SyncRequest): Promise<SyncResponse>
}

export type SyncFailureKind = 'bad_code' | 'network' | 'redirect' | 'too_large' | 'bad_response' | 'no_progress' | 'http'

export class SyncApiError extends Error {
  constructor(readonly kind: SyncFailureKind, readonly status = 0, readonly code = '', readonly detail: Record<string, unknown> | null = null) {
    super(code ? `${kind}:${code}` : kind)
    this.name = 'SyncApiError'
  }
}

export interface ChangesPage {
  records: Record<string, unknown>[]
  head: number
  more: boolean
  epoch: string
  gc_floor: number
  /** 読んだ分と同じバッチで書く、置き場の続きの控え(Drive の token など)。書き終える前に落ちたら次も同じ所から読む */
  commit?: SqlStatement[]
  /** 開く前に捨てたもの(bad_counts の理由) */
  bad?: string[]
}

export interface PushResult {
  record_id: string
  status: number
  version?: number
  record?: Record<string, unknown>
}

export interface PushResponse {
  results: PushResult[]
  epoch: string
  gc_floor: number
}

export interface HeadResult {
  /** 304 なら null */
  version: number | null
  epoch?: string
  gc_floor?: number
}
