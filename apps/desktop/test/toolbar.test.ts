import { describe, expect, it } from 'vitest'
import { fabSlotsFor, foldMenuActions, moreMenuActions, openSub, resolvePlacements } from '../src/utils/toolbar'

describe('resolvePlacements', () => {
  it('何も変えていなければ既定の置き場所', () => {
    const p = resolvePlacements('thread', undefined)
    expect(p.search).toBe('header')
    expect(p.findNext).toBe('menu')
  })

  it('変えたものだけ上書きし、ほかは既定のまま', () => {
    const p = resolvePlacements('list', { list: { refresh: 'footer' } })
    expect(p.refresh).toBe('footer')
    expect(p.search).toBe('header')
  })

  it('いちばん下へは、PC もスマホも既定で右下に浮かせる(配置を保存してあっても)', () => {
    expect(resolvePlacements('thread', undefined).jumpBottom).toBe('fabBottomRight')
    expect(resolvePlacements('thread', undefined, true).jumpBottom).toBe('fabBottomRight')
    expect(resolvePlacements('thread', { thread: { search: 'footer' } }).jumpBottom).toBe('fabBottomRight')
  })

  it('浮かせるボタンの置き場所にも置ける・帯や ︙ にも動かせる', () => {
    const p = resolvePlacements('thread', { thread: { search: 'fabTopLeft', refresh: 'fabBottomRightUp', gallery: 'fabTopCenter', jumpBottom: 'header' } })
    expect(p.search).toBe('fabTopLeft')
    expect(p.refresh).toBe('fabBottomRightUp')
    expect(p.gallery).toBe('fabTopCenter')
    expect(p.jumpBottom).toBe('header')
  })

  it('置けない所(スマホの真ん中・スレ一覧の浮かせるボタン)は既定に戻す', () => {
    const m = resolvePlacements('thread', { thread: { jumpBottom: 'fabBottomCenter', search: 'fabTopCenter', refresh: 'fabTopRight' } }, true)
    expect(m.jumpBottom).toBe('fabBottomRight')
    expect(m.search).toBe('header')
    expect(m.refresh).toBe('fabTopRight')
    expect(resolvePlacements('list', { list: { refresh: 'fabBottomRight' } }).refresh).toBe('footer')
  })
})

describe('fabSlotsFor', () => {
  it('PC は 8 か所、スマホは真ん中を除いた 6 か所、スレ一覧はなし', () => {
    expect(fabSlotsFor('thread', false)).toHaveLength(8)
    expect(fabSlotsFor('thread', true)).toEqual(['fabTopLeft', 'fabTopRight', 'fabBottomLeftUp', 'fabBottomRightUp', 'fabBottomLeft', 'fabBottomRight'])
    expect(fabSlotsFor('list', false)).toEqual([])
  })
})

describe('moreMenuActions', () => {
  const ids = (list: { id: string }[]) => list.map((a) => a.id)
  const actions = [{ id: 'search' }, { id: 'jumpBottom' }, { id: 'refresh' }]
  it('いちばん下へは、︙ の中に置いたときだけ ︙ に出す。ほかは置き場所に関係なく出す', () => {
    expect(ids(moreMenuActions('thread', actions, resolvePlacements('thread', undefined)))).toEqual(['search', 'refresh'])
    expect(ids(moreMenuActions('thread', actions, resolvePlacements('thread', { thread: { jumpBottom: 'menu', refresh: 'fabTopRight' } })))).toEqual(['search', 'jumpBottom', 'refresh'])
  })
})

describe('foldMenuActions', () => {
  type A = { id: string; children?: A[] }
  const fold = (area: 'thread' | 'list', ids: string[]) =>
    foldMenuActions<A>(area, ids.map((id) => ({ id })), (f, members) => ({ id: f.id, children: members }))
  const shape = (list: A[]) => list.map((a) => (a.children ? `${a.id}(${a.children.map((c) => c.id).join(',')})` : a.id))

  it('まとまりは最初の操作の場所に置く', () => {
    expect(shape(fold('thread', ['search', 'replyToggle', 'gallery', 'replyLayout', 'delete']))).toEqual(['search', 'replyMenu(replyToggle,replyLayout)', 'gallery', 'delete'])
  })

  it('1 つしかないまとまりは作らない', () => {
    expect(shape(fold('thread', ['copyUrl', 'delete']))).toEqual(['copyUrl', 'delete'])
  })

  it('文字の大きさは、表示スタイルがあれば並べない', () => {
    expect(shape(fold('list', ['style', 'fontSize']))).toEqual(['style'])
    expect(shape(fold('list', ['fontSize']))).toEqual(['fontSize'])
  })
})

describe('openSub', () => {
  const items = [{ label: 'A', children: [{ label: 'B', children: [] }] }, { label: 'C' }]
  it('道をたどって親を引く', () => {
    expect(openSub(items, [])).toBeUndefined()
    expect(openSub(items, ['A'])?.label).toBe('A')
    expect(openSub(items, ['A', 'B'])?.label).toBe('B')
  })
  it('なくなった項目は大項目へ戻す', () => {
    expect(openSub(items, ['A', 'Z'])).toBeUndefined()
  })
})
