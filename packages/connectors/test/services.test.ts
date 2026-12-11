import { describe, expect, it } from 'vitest'
import { searchServicesFor } from '../src/services'

describe('連携: スレタイの検索', () => {
  it('ff5ch は 5ch の板だけ', () => {
    expect(searchServicesFor('https://eagle.5ch.io/livejupiter/').map((s) => s.id)).toEqual(['ff5ch'])
    expect(searchServicesFor('https://hayabusa9.5ch.net/news/').map((s) => s.id)).toEqual(['ff5ch'])
    expect(searchServicesFor('https://bbs.eddibb.cc/liveedge/')).toEqual([])
    expect(searchServicesFor('https://mercury.bbspink.com/x/')).toEqual([])
    expect(searchServicesFor('https://evil5ch.io/x/')).toEqual([])
    expect(searchServicesFor(undefined)).toEqual([])
  })
  it('検索の URL', () => {
    expect(searchServicesFor('https://eagle.5ch.io/livejupiter/')[0].searchUrl(' なんJ 実況 ')).toBe('https://ff5ch.syoboi.jp/?q=%E3%81%AA%E3%82%93J%20%E5%AE%9F%E6%B3%81')
  })
})
