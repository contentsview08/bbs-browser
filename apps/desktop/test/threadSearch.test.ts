import { describe, expect, it } from 'vitest'
import { hitKey, mergeHits, searchSourcesOf, siteLabel, sortHits, splitThreadUrl, type SearchHit } from '../src/utils/threadSearch'

describe('スレ検索の結果をまとめる', () => {
  it('同じスレは 1 つに(板のサーバー・http と https・5ch.net と 5ch.io の違いは見ない)', () => {
    expect(hitKey('https://mi.5ch.io/news4vip/', '1')).toBe(hitKey('http://viper.5ch.net/news4vip/', '1'))
    expect(hitKey('https://mi.5ch.io/news4vip/', '1')).not.toBe(hitKey('https://mi.5ch.io/news4vip/', '2'))
    expect(hitKey('https://bbs.eddibb.cc/liveedge/', '1')).not.toBe(hitKey('https://mi.5ch.io/liveedge/', '1'))
  })
  it('まとめるとき、開くためのスレ・板の名前・大きい方のレス数を寄せる', () => {
    const t = { connectorId: '2ch-compat', boardUrl: 'https://mi.5ch.io/news4vip/', key: '1', title: 'スレ', postCount: 10 } as never
    const a: SearchHit = { key: 'k', title: 'スレ', thread: t, site: '5ch', postCount: 10 }
    const b: SearchHit = { key: 'k', title: 'スレ', url: 'https://viper.5ch.io/test/read.cgi/news4vip/1/', boardName: 'ニュー速VIP', site: '5ch', postCount: 12, createdAt: 5 }
    expect(mergeHits([a], [b])).toEqual([{ ...a, url: b.url, boardName: 'ニュー速VIP', postCount: 12, createdAt: 5 }])
  })
  it('並べ方・範囲・URL の読み方・サイトの名前', () => {
    const h = (key: string, createdAt: number, postCount: number): SearchHit => ({ key, title: key, site: '5ch', createdAt, postCount })
    expect(sortHits([h('a', 1, 9), h('b', 2, 1)], 'new').map((x) => x.key)).toEqual(['b', 'a'])
    expect(sortHits([h('a', 1, 9), h('b', 2, 1)], 'posts').map((x) => x.key)).toEqual(['a', 'b'])
    expect(searchSourcesOf(['ff5ch', 'nanika'])).toEqual(['ff5ch'])
    expect(searchSourcesOf([])).toEqual(['favorites'])
    expect(splitThreadUrl('https://fate.5ch.io/test/read.cgi/kaidan/1694308589/')).toEqual({ boardUrl: 'https://fate.5ch.io/kaidan/', key: '1694308589' })
    expect(siteLabel('https://bbs.eddibb.cc/liveedge/')).toBe('エッヂ')
    expect(siteLabel('https://mi.5ch.io/news4vip/')).toBe('5ch')
  })
})
