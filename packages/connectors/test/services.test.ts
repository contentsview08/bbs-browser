import { describe, expect, it } from 'vitest'
import { archiveServicesFor, searchServicesFor } from '../src/services'

describe('連携: スレタイの検索', () => {
  it('ff5ch は 5ch の板だけ', () => {
    expect(searchServicesFor('https://eagle.5ch.io/livejupiter/').map((s) => s.id)).toEqual(['ff5ch'])
    expect(searchServicesFor('https://hayabusa9.5ch.net/news/').map((s) => s.id)).toEqual(['ff5ch'])
    expect(searchServicesFor('https://bbs.eddibb.cc/liveedge/').map((s) => s.id)).not.toContain('ff5ch')
    expect(searchServicesFor('https://mercury.bbspink.com/x/')).toEqual([])
    expect(searchServicesFor('https://evil5ch.io/x/')).toEqual([])
    expect(searchServicesFor(undefined)).toEqual([])
  })
  it('検索の URL', () => {
    expect(searchServicesFor('https://eagle.5ch.io/livejupiter/')[0].searchUrl(' なんJ 実況 ')).toBe('https://ff5ch.syoboi.jp/?q=%E3%81%AA%E3%82%93J%20%E5%AE%9F%E6%B3%81')
  })
})

describe('連携: エッヂの過去ログ', () => {
  it('liveedge の板だけ。過去ログを探せるのはエッヂの過去ログだけ', () => {
    expect(searchServicesFor('https://bbs.eddibb.cc/liveedge/').map((s) => s.id)).toEqual(['eddiarchive'])
    expect(searchServicesFor('https://bbs.eddibb.cc/test/read.cgi/liveedge/1745188904/').map((s) => s.id)).toEqual(['eddiarchive'])
    expect(searchServicesFor('https://bbs.eddibb.cc/other/')).toEqual([])
    expect(archiveServicesFor('https://bbs.eddibb.cc/liveedge/').map((s) => s.id)).toEqual(['eddiarchive'])
    expect(archiveServicesFor('https://eagle.5ch.io/livejupiter/')).toEqual([])
  })
  it('検索の URL', () => {
    expect(archiveServicesFor('https://bbs.eddibb.cc/liveedge/')[0].searchUrl('なんJ')).toBe('https://eddiarchive3rd.boy.jp/?keyword=%E3%81%AA%E3%82%93J')
  })
})
