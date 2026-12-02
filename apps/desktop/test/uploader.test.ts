// 画像の置き場(host/uploader.ts)の、通信をしない部分: 上げ先の振り分け・置き場から消す手立て・Pixhost の画像そのものの URL
import { describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn()
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: fetchMock }))

const { routeHost, uploadDeletion, pixhostImageUrl, migrateUploadHost, PIXHOST_MAX_BYTES } = await import('../src/host/uploader')

describe('上げ先の振り分け', () => {
  it('Pixhost は画像だけ 10MB まで。動画と大きい画像は ただのうｐろだ へ', () => {
    expect(routeHost('pixhost', 'image/jpeg', 1000)).toBe('pixhost')
    expect(routeHost('pixhost', 'image/jpeg', PIXHOST_MAX_BYTES)).toBe('pixhost')
    expect(routeHost('pixhost', 'image/jpeg', PIXHOST_MAX_BYTES + 1)).toBe('tadaup')
    expect(routeHost('pixhost', 'video/mp4', 1000)).toBe('tadaup')
  })
  it('ほかの上げ先はそのまま(鍵のある置き場を勝手に替えない)', () => {
    expect(routeHost('imgur', 'video/mp4', 1000)).toBe('imgur')
    expect(routeHost('imgbb', 'image/png', PIXHOST_MAX_BYTES * 3)).toBe('imgbb')
    expect(routeHost('tadaup', 'image/png', 1)).toBe('tadaup')
  })
  it('今はない上げ先の保存値は既定(ただのうｐろだ)に', () => {
    for (const v of ['catbox', 'imgur-web', 'imgbox-web', 'imgbb-web', '0x0', undefined]) expect(migrateUploadHost(v)).toBe('tadaup')
    expect(migrateUploadHost('pixhost')).toBe('pixhost')
    expect(migrateUploadHost('imgur')).toBe('imgur')
  })
})

describe('置き場から消す手立て', () => {
  it('Pixhost の manage_url は API で消せる', () => {
    expect(uploadDeletion('https://api.pixhost.cc/management/AbC123xyz')).toEqual({ kind: 'api', host: 'Pixhost' })
    expect(uploadDeletion('https://api.pixhost.to/management/AbC123xyz/')).toEqual({ kind: 'api', host: 'Pixhost' })
    // manage_url の形は公開されていないので、Pixhost のどのドメインでも API で消す
    expect(uploadDeletion('https://pixhost.cc/manage/AbC123xyz')).toEqual({ kind: 'api', host: 'Pixhost' })
    // 前の版で imgur の API に上げたもの(deletehash)は、Client-ID がもう発行できないので消せない
    expect(uploadDeletion('https://api.imgur.com/3/image/d3l3t3h4sh')).toBeUndefined()
  })
  it('ただのうｐろだ は投稿ページと削除パス、imgbb は削除ページ', () => {
    expect(uploadDeletion('https://tadaup.jp/022112141821995/#delete_pass=k9Qm2xWp')).toEqual({ kind: 'page', host: 'ただのうｐろだ', url: 'https://tadaup.jp/022112141821995/', pass: 'k9Qm2xWp' })
    expect(uploadDeletion('https://ibb.co/abc/def')).toEqual({ kind: 'page', host: 'imgbb', url: 'https://ibb.co/abc/def' })
  })
  it('なければ消せない', () => {
    expect(uploadDeletion(undefined)).toBeUndefined()
    expect(uploadDeletion('')).toBeUndefined()
  })
})

describe('Pixhost の画像そのものの URL', () => {
  const show = 'https://pixhost.cc/show/8582/563_image.jpg'
  const th = 'https://t1.pixhost.cc/thumbs/8582/563_image.jpg'
  it('ページの中の img*.pixhost.*/images/<同じ道> を拾う', async () => {
    const html = '<img src="https://img1.pixhost.cc/images/8582/563_image.jpg" alt=""> <a href="https://img9.pixhost.cc/images/1/other.jpg">'
    expect(await pixhostImageUrl(show, th, async () => html)).toBe('https://img1.pixhost.cc/images/8582/563_image.jpg')
  })
  it('ページを読めなければサムネイルの形から作る(t1 → img1、thumbs → images)', async () => {
    expect(await pixhostImageUrl(show, th, async () => undefined)).toBe('https://img1.pixhost.cc/images/8582/563_image.jpg')
  })
  it('どちらもだめならページの URL のまま。Pixhost 以外の URL は触らない', async () => {
    expect(await pixhostImageUrl(show, undefined, async () => '<html></html>')).toBe(show)
    expect(await pixhostImageUrl('https://example.com/show/1/a.jpg', th, async () => '')).toBe('https://example.com/show/1/a.jpg')
  })
  it('道に正規表現の記号があっても壊れない', async () => {
    const s = 'https://pixhost.cc/show/1/a+b(1).jpg'
    const html = '<img src="https://img2.pixhost.cc/images/1/a+b(1).jpg">'
    expect(await pixhostImageUrl(s, undefined, async () => html)).toBe('https://img2.pixhost.cc/images/1/a+b(1).jpg')
  })
})
