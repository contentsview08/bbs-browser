import { describe, expect, it } from 'vitest'
import { fabShown, fabSlotsFor, foldMenuActions, migrateBarLayout, moreMenuActions, openSub, resolvePlacements } from '../src/utils/toolbar'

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

  it('一番下へは、PC もスマホも既定で右下に浮かせる。先頭へは ︙ の中(PC でも使える)', () => {
    expect(resolvePlacements('thread', undefined).bottom).toBe('fabBottomRight')
    expect(resolvePlacements('thread', undefined, true).bottom).toBe('fabBottomRight')
    expect(resolvePlacements('thread', { thread: { search: 'footer' } }).bottom).toBe('fabBottomRight')
    expect(resolvePlacements('thread', undefined).top).toBe('menu')
    expect(resolvePlacements('thread', undefined, true).top).toBe('menu')
  })

  it('試しの版の jumpBottom は保存してあっても無視する', () => {
    const p = resolvePlacements('thread', { thread: { jumpBottom: 'header' } as Record<string, never> })
    expect(p.jumpBottom).toBeUndefined()
    expect(p.bottom).toBe('fabBottomRight')
  })

  it('浮かせるボタンの置き場所にも置ける・帯や ︙ にも動かせる', () => {
    const p = resolvePlacements('thread', { thread: { search: 'fabTopLeft', refresh: 'fabBottomRightUp', gallery: 'fabTopCenter', bottom: 'header' } })
    expect(p.search).toBe('fabTopLeft')
    expect(p.refresh).toBe('fabBottomRightUp')
    expect(p.gallery).toBe('fabTopCenter')
    expect(p.bottom).toBe('header')
  })

  it('置けない所(スマホの真ん中・スレ一覧の浮かせるボタン)は既定に戻す', () => {
    const m = resolvePlacements('thread', { thread: { bottom: 'fabBottomCenter', search: 'fabTopCenter', refresh: 'fabTopRight' } }, true)
    expect(m.bottom).toBe('fabBottomRight')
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
  const actions = [{ id: 'search' }, { id: 'top' }, { id: 'bottom' }, { id: 'refresh' }]
  it('先頭へ・一番下へは、︙ の中に置いたときだけ ︙ に出す。ほかは置き場所に関係なく出す', () => {
    expect(ids(moreMenuActions('thread', actions, resolvePlacements('thread', undefined)))).toEqual(['search', 'top', 'refresh'])
    expect(ids(moreMenuActions('thread', actions, resolvePlacements('thread', { thread: { top: 'fabTopLeft', bottom: 'menu', refresh: 'fabTopRight' } })))).toEqual(['search', 'bottom', 'refresh'])
    expect(ids(moreMenuActions('thread', actions, resolvePlacements('thread', { thread: { bottom: 'footer' } })))).toEqual(['search', 'top', 'refresh'])
  })
})

describe('migrateBarLayout(一番下へを右下に浮かせる既定への読み替え)', () => {
  it('帯に置いていた一番下へはそのまま(右下には出ない)', () => {
    for (const bar of ['headerStart', 'header', 'footerStart', 'footer'] as const) {
      const m = migrateBarLayout({ thread: { bottom: bar } })
      expect(resolvePlacements('thread', m, true).bottom).toBe(bar)
      expect(resolvePlacements('thread', m).bottom).toBe(bar)
    }
  })
  it('︙ の中(前の既定)に置いていた・保存がないときは右下', () => {
    expect(resolvePlacements('thread', migrateBarLayout({ thread: { bottom: 'menu', search: 'footer' } }), true)).toMatchObject({ bottom: 'fabBottomRight', search: 'footer' })
    expect(resolvePlacements('thread', migrateBarLayout({ thread: { search: 'footer' } }), true).bottom).toBe('fabBottomRight')
    expect(resolvePlacements('thread', migrateBarLayout({}), true).bottom).toBe('fabBottomRight')
  })
  it('試しの版の jumpBottom を消し、スレ一覧・ほかの操作は変えない', () => {
    expect(migrateBarLayout({ thread: { jumpBottom: 'fabTopLeft', top: 'menu' } as Record<string, never>, list: { top: 'menu', refresh: 'header' } })).toEqual({
      thread: { top: 'menu' },
      list: { top: 'menu', refresh: 'header' },
    })
  })
  it('読み替えたあとに ︙ へ戻したものは、そのまま ︙(読み替えは 1 度だけ)', () => {
    const once = migrateBarLayout({ thread: { bottom: 'menu' } })
    const chosen = { thread: { ...once.thread, bottom: 'menu' as const } }
    expect(resolvePlacements('thread', chosen).bottom).toBe('menu')
  })
})

describe('fabShown', () => {
  it('先頭へは先頭にいないとき、一番下へは一番下にいないときだけ。ほかはいつも', () => {
    expect(fabShown('top', { top: false, bottom: true })).toBe(false)
    expect(fabShown('top', { top: true, bottom: false })).toBe(true)
    expect(fabShown('bottom', { top: true, bottom: false })).toBe(false)
    expect(fabShown('bottom', { top: false, bottom: true })).toBe(true)
    expect(fabShown('search', { top: false, bottom: false })).toBe(true)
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
