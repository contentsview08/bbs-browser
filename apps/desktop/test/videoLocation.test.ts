import { describe, expect, it } from 'vitest'
import { scrubVideoLocation } from '../src/utils/videoLocation'

/** 箱を作る */
function box(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length)
  new DataView(out.buffer).setUint32(0, out.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(body, 8)
  return out
}
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0))
  let at = 0
  for (const x of a) (out.set(x, at), (at += x.length))
  return out
}

describe('動画の撮影場所を消す', () => {
  it('moov の中の ISO 6709 の数字を 0 に塗り、長さは変えない。mdat の中は触らない', () => {
    const loc = '+35.6812+139.7671+040.000/'
    const mdat = box('mdat', ascii(`xx${loc}xx`))
    const moov = box('moov', box('udta', box('\xa9xyz', ascii(`\0\x12\x15\xc7${loc}`))))
    const file = cat(box('ftyp', ascii('isom')), mdat, moov)
    const r = scrubVideoLocation(file)
    expect(r.found).toBe(1)
    expect(r.bytes.length).toBe(file.length)
    const text = String.fromCharCode(...r.bytes)
    expect(text).toContain('+00.0000+000.0000+000.000/')
    expect(text).toContain(`xx${loc}xx`)
  })
  it('場所がない・moov がないときは元のまま', () => {
    const file = cat(box('ftyp', ascii('isom')), box('moov', ascii('nothing')))
    expect(scrubVideoLocation(file)).toEqual({ bytes: file, found: 0 })
    const bad = ascii('not a video')
    expect(scrubVideoLocation(bad).found).toBe(0)
  })
})
