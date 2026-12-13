import { describe, expect, it } from 'vitest'
import { archiveServicesFor, edgeArchiveSearch, isSameSearch, isSearchPageOf, kakologSearch, searchServicesFor } from '../src/services'

describe('連携: スレタイの検索', () => {
  it('ff5ch は 5ch の板だけ', () => {
    expect(searchServicesFor('https://eagle.5ch.io/livejupiter/').map((s) => s.id)).toEqual(['ff5ch', 'kakolog'])
    expect(searchServicesFor('https://hayabusa9.5ch.net/news/').map((s) => s.id)).toEqual(['ff5ch', 'kakolog'])
    expect(searchServicesFor('https://bbs.eddibb.cc/liveedge/').map((s) => s.id)).not.toContain('ff5ch')
    expect(searchServicesFor('https://mercury.bbspink.com/x/')).toEqual([])
    expect(searchServicesFor('https://evil5ch.io/x/')).toEqual([])
    expect(searchServicesFor(undefined)).toEqual([])
  })
  it('検索の URL', () => {
    expect(searchServicesFor('https://eagle.5ch.io/livejupiter/')[0].searchUrl(' なんJ 実況 ', 'https://eagle.5ch.io/livejupiter/')).toBe('https://ff5ch.syoboi.jp/?q=%E3%81%AA%E3%82%93J%20%E5%AE%9F%E6%B3%81')
  })
})

describe('連携: エッヂの過去ログ', () => {
  it('liveedge の板だけ。過去ログを探せるのはエッヂの過去ログだけ', () => {
    expect(searchServicesFor('https://bbs.eddibb.cc/liveedge/').map((s) => s.id)).toEqual(['eddiarchive'])
    expect(searchServicesFor('https://bbs.eddibb.cc/test/read.cgi/liveedge/1745188904/').map((s) => s.id)).toEqual(['eddiarchive'])
    expect(searchServicesFor('https://bbs.eddibb.cc/other/')).toEqual([])
    expect(archiveServicesFor('https://bbs.eddibb.cc/liveedge/').map((s) => s.id)).toEqual(['eddiarchive'])
    expect(archiveServicesFor('https://eagle.5ch.io/livejupiter/').map((s) => s.id)).toEqual(['kakolog'])
  })
  it('検索の URL', () => {
    expect(archiveServicesFor('https://bbs.eddibb.cc/liveedge/')[0].searchUrl('なんJ', 'https://bbs.eddibb.cc/liveedge/')).toBe('https://eddiarchive3rd.boy.jp/?keyword=%E3%81%AA%E3%82%93J')
  })
})

describe('連携: kakolog.info', () => {
  it('開いている板(スレの URL からも)の過去ログを探す', () => {
    const k = archiveServicesFor('https://viper.5ch.io/news4vip/')[0]
    expect(k.id).toBe('kakolog')
    expect(k.searchUrl('てｓｔ', 'https://viper.5ch.io/news4vip/')).toBe('https://kakolog.info/search?q=%E3%81%A6%EF%BD%93%EF%BD%94&board=news4vip')
    expect(k.searchUrl('a', 'https://viper.5ch.io/test/read.cgi/news4vip/1234567890/')).toBe('https://kakolog.info/search?q=a&board=news4vip')
  })
})

describe('ff5ch の RSS', () => {
  it('スレタイ・レス数・URL・日時・板の名前を読む', async () => {
    const { parseFf5chRss } = await import('../src/services')
    const xml = `<?xml version="1.0"?><rss><channel><title>x</title>
      <item><title>るるさんいる？  (4)</title><guid isPermaLink="true">http://fate.5ch.io/test/read.cgi/kaidan/1694308589/</guid><pubDate>Sun, 10 Sep 2023 10:16:29 +0900</pubDate><category>創作怪談</category></item>
      <item><title>A &amp; B</title><guid>https://kizuna.5ch.io/test/read.cgi/juice/1/</guid></item>
      <item><title>変なの</title><guid>https://example.com/x</guid></item>
    </channel></rss>`
    expect(parseFf5chRss(xml)).toEqual([
      { url: 'https://fate.5ch.io/test/read.cgi/kaidan/1694308589/', title: 'るるさんいる？', postCount: 4, createdAt: Date.parse('Sun, 10 Sep 2023 10:16:29 +0900'), boardName: '創作怪談' },
      { url: 'https://kizuna.5ch.io/test/read.cgi/juice/1/', title: 'A & B' },
    ])
  })
})

describe('最後に見ていた検索のページ', () => {
  it('同じサイトで、板を持つ検索なら同じ板のものだけ', () => {
    const vip = 'https://mi.5ch.io/news4vip/'
    expect(isSearchPageOf(kakologSearch, 'https://kakolog.info/search?q=a&board=news4vip&page=3', vip)).toBe(true)
    expect(isSearchPageOf(kakologSearch, 'https://kakolog.info/search?q=a&board=livejupiter', vip)).toBe(false)
    expect(isSearchPageOf(kakologSearch, 'https://example.com/search?board=news4vip', vip)).toBe(false)
    expect(isSearchPageOf(edgeArchiveSearch, 'https://eddiarchive3rd.boy.jp/?keyword=a&paged=2', 'https://bbs.eddibb.cc/liveedge/')).toBe(true)
    expect(isSearchPageOf(edgeArchiveSearch, 'not a url', 'https://bbs.eddibb.cc/liveedge/')).toBe(false)
    // 同じサイトでも、検索のページでないもの(過去ログのスレそのもの)は覚えない
    expect(isSearchPageOf(edgeArchiveSearch, 'https://eddiarchive3rd.boy.jp/archives/12345', 'https://bbs.eddibb.cc/liveedge/')).toBe(false)
  })
  it('同じ言葉で探したときのページ(ページ送り・絞り込みは足されていてよい)', () => {
    const vip = 'https://mi.5ch.io/news4vip/'
    expect(isSameSearch(kakologSearch, 'https://kakolog.info/search?q=%E7%8C%AB&board=news4vip&page=3&min=100', '猫', vip)).toBe(true)
    expect(isSameSearch(kakologSearch, 'https://kakolog.info/search?q=%E7%8A%AC&board=news4vip&page=3', '猫', vip)).toBe(false)
    expect(isSameSearch(edgeArchiveSearch, 'https://eddiarchive3rd.boy.jp/?keyword=a+b&paged=2', ' a b ', 'https://bbs.eddibb.cc/liveedge/')).toBe(true)
  })
})

describe('ff5ch の RSS の文字', () => {
  it('範囲外の数の参照で全体が落ちない・16 進も戻す・CDATA は二重に戻さない', async () => {
    const { parseFf5chRss } = await import('../src/services')
    const item = (title: string) => `<item><title>${title} (3)</title><guid>https://a.5ch.net/test/read.cgi/b/1/</guid></item>`
    expect(parseFf5chRss(`<rss>${item('a&#99999999;b')}${item('&#x1F600;')}${item('<![CDATA[x &amp;lt; y]]>')}</rss>`).map((h) => h.title)).toEqual(['a&#99999999;b', '😀', 'x &amp;lt; y'])
  })
})

