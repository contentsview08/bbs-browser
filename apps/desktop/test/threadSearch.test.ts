import { describe, expect, it } from 'vitest'
import { boardsOfHits, filterHits, hitBoardKey, hitKey, mergeHits, searchSourcesOf, siteLabel, sortHits, splitThreadUrl, type SearchHit } from '../src/utils/threadSearch'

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
  it('勢い順(1 日あたりのレス数。分からないものは後ろ)', () => {
    const day = 86_400_000
    const h = (key: string, createdAt?: number, postCount?: number): SearchHit => ({ key, title: key, site: '5ch', createdAt, postCount })
    // a: 2 日で 100(50/日)、b: 半日で 40(80/日)、c: 時刻なし
    expect(sortHits([h('a', 0, 100), h('b', 1.5 * day, 40), h('c', undefined, 999)], 'speed', 2 * day).map((x) => x.key)).toEqual(['b', 'a', 'c'])
  })
  it('古い順(時刻の分からないものは後ろ)', () => {
    const h = (key: string, createdAt?: number): SearchHit => ({ key, title: key, site: '5ch', createdAt })
    expect(sortHits([h('a', 2), h('b'), h('c', 1)], 'old').map((x) => x.key)).toEqual(['c', 'a', 'b'])
  })
  it('板とレス数の下限で絞る', () => {
    const h = (key: string, boardName: string, postCount?: number, site = '5ch'): SearchHit => ({ key, title: key, site, boardName, postCount })
    const list = [h('a', 'VIP', 5), h('b', 'VIP', 500), h('c', 'なんJ', 100), h('d', 'VIP', undefined, 'エッヂ'), h('e', 'なんJ')]
    expect(boardsOfHits(list).map((b) => [b.site, b.name, b.count])).toEqual([
      ['5ch', 'VIP', 2],
      ['5ch', 'なんJ', 2],
      ['エッヂ', 'VIP', 1],
    ])
    expect(filterHits(list, { board: hitBoardKey(list[0]), minPosts: 0 }).map((x) => x.key)).toEqual(['a', 'b'])
    // レス数の分からないものは、下限を決めたら外す
    expect(filterHits(list, { board: '', minPosts: 100 }).map((x) => x.key)).toEqual(['b', 'c'])
    expect(filterHits(list, { board: '', minPosts: 0 })).toHaveLength(5)
  })
})
