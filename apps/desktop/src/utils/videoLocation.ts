// 動画(MP4・MOV)の撮影場所を消す。iPhone・Android のカメラは、moov の中(©xyz・com.apple.quicktime.location.ISO6709)に
// 「+35.6812+139.7671+040.000/」の形(ISO 6709)で場所を書く。数字を同じ長さの 0 に塗るので、箱の大きさも並びも変わらない
// (スマホのアプリの data/VideoLocation.kt と同じ決まり)

/** ISO 6709 の座標(緯度・経度・あれば高さ。最後は /) */
const ISO6709 = /[+-]\d{2}(?:\.\d+)?[+-]\d{3}(?:\.\d+)?(?:[+-]\d+(?:\.\d+)?)?(?:CRS[^/]{0,32})?\//g

/** 上の階の箱(moov)の位置を探す。見つからなければ undefined */
function moovRange(b: Uint8Array): [number, number] | undefined {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let at = 0
  while (at + 8 <= b.length) {
    let size = view.getUint32(at)
    let header = 8
    if (size === 1) {
      if (at + 16 > b.length) return undefined
      const big = view.getBigUint64(at + 8)
      if (big > BigInt(b.length)) return undefined
      size = Number(big)
      header = 16
    } else if (size === 0) size = b.length - at
    if (size < header) return undefined
    const type = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7])
    if (type === 'moov') return [at + header, Math.min(b.length, at + size)]
    at += size
  }
  return undefined
}

/** 動画の撮影場所を 0 に塗った写しを返す。場所がなければ元のまま(同じ配列)。数えた件数も返す */
export function scrubVideoLocation(b: Uint8Array): { bytes: Uint8Array; found: number } {
  const range = moovRange(b)
  if (!range) return { bytes: b, found: 0 }
  const [from, to] = range
  // 1 バイト 1 文字で読む(位置がそのままバイトの位置になる)
  let text = ''
  for (let i = from; i < to; i += 8192) text += String.fromCharCode(...b.subarray(i, Math.min(to, i + 8192)))
  let out: Uint8Array | undefined
  let found = 0
  for (const m of text.matchAll(ISO6709)) {
    out ??= b.slice()
    found++
    for (let i = 0; i < m[0].length; i++) {
      const c = m[0].charCodeAt(i)
      if (c >= 0x30 && c <= 0x39) out[from + m.index + i] = 0x30
    }
  }
  return { bytes: out ?? b, found }
}

/** 撮影場所を消せる動画の形式 */
export const SCRUBBABLE_VIDEO = new Set(['video/mp4', 'video/quicktime', 'video/3gpp', 'video/x-m4v'])
