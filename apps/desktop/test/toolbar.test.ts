import { describe, expect, it } from 'vitest'
import { barActionsFor, cleanFabStack, fabGrow, fabShown, fabStackOf, fabStackRows, fabSlotsFor, foldMenuActions, migrateBarLayout, migrateFabUp, moreMenuActions, openSub, orderBy, resolvePlacements, type BarLayout } from '../src/utils/toolbar'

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
    const p = resolvePlacements('thread', { thread: { search: 'fabTopLeft', refresh: 'fabBottomRight', gallery: 'fabTopCenter', bottom: 'header' } })
    expect(p.search).toBe('fabTopLeft')
    expect(p.refresh).toBe('fabBottomRight')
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

  it('試しの版の「下の隅の 1 つ上」は、同じ側の下の隅として読む', () => {
    const saved = { thread: { refresh: 'fabBottomRightUp', search: 'fabBottomLeftUp' } } as unknown as BarLayout
    expect(resolvePlacements('thread', saved)).toMatchObject({ refresh: 'fabBottomRight', search: 'fabBottomLeft' })
    expect(resolvePlacements('thread', saved, true)).toMatchObject({ refresh: 'fabBottomRight', search: 'fabBottomLeft' })
  })
})

describe('migrateFabUp(「下の隅の 1 つ上」を下の隅へ)', () => {
  const up = (rec: Record<string, string>) => ({ thread: rec }) as unknown as BarLayout
  /** その隅に積む順(並びの順に、隅から) */
  const stackOf = (layout: BarLayout, order: string[] | undefined, slot: string, mobile = false) => {
    const p = resolvePlacements('thread', layout, mobile)
    return orderBy(barActionsFor('thread', mobile), order).map((a) => a.id).filter((id) => p[id] === slot)
  }

  it('なければ何もしない', () => {
    expect(migrateFabUp({ thread: { search: 'fabTopLeft' } }, {}, false)).toBeUndefined()
    expect(migrateFabUp({}, {}, false)).toBeUndefined()
  })

  it('同じ側の下の隅へ移し、その隅にもとからあるボタンの上(並びの後ろ)に積む', () => {
    // 右下には既定の一番下へ(bottom)がある。refresh は並びでは bottom より後ろ、search・gallery は前
    const m = migrateFabUp(up({ search: 'fabBottomRightUp', gallery: 'fabBottomRightUp', refresh: 'fabBottomLeftUp', favorite: 'fabBottomLeft' }), {}, false)!
    expect(m.layout.thread).toEqual({ search: 'fabBottomRight', gallery: 'fabBottomRight', refresh: 'fabBottomLeft', favorite: 'fabBottomLeft' })
    expect(stackOf(m.layout, m.order.thread, 'fabBottomRight')).toEqual(['bottom', 'search', 'gallery'])
    expect(stackOf(m.layout, m.order.thread, 'fabBottomLeft')).toEqual(['favorite', 'refresh'])
    // 2 度目は何もしない
    expect(migrateFabUp(m.layout, m.order, false)).toBeUndefined()
  })

  it('隅が空なら、その隅の 1 つ目になる。並べ替えてあった順は保つ', () => {
    const m = migrateFabUp(up({ bottom: 'header', refresh: 'fabBottomRightUp', search: 'fabBottomRightUp' }), { thread: ['refresh', 'search'] }, true)!
    expect(stackOf(m.layout, m.order.thread, 'fabBottomRight', true)).toEqual(['refresh', 'search'])
    expect(resolvePlacements('thread', m.layout, true).bottom).toBe('header')
  })

  it('スマホだけ・PC だけの操作の並びは残す', () => {
    const m = migrateFabUp(up({ search: 'fabBottomRightUp' }), { thread: ['back', 'search', 'refresh'] }, false)!
    expect(m.order.thread).toContain('back')
  })
})

describe('fabSlotsFor', () => {
  it('PC は 6 か所(四隅・上下の真ん中)、スマホは四隅だけ、スレ一覧はなし', () => {
    expect(fabSlotsFor('thread', false)).toEqual(['fabTopLeft', 'fabTopCenter', 'fabTopRight', 'fabBottomLeft', 'fabBottomCenter', 'fabBottomRight'])
    expect(fabSlotsFor('thread', true)).toEqual(['fabTopLeft', 'fabTopRight', 'fabBottomLeft', 'fabBottomRight'])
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
  it('試しの版の jumpBottom は、その置き場を一番下へに引き継いで消す。スレ一覧・ほかの操作は変えない', () => {
    expect(migrateBarLayout({ thread: { jumpBottom: 'fabTopLeft', top: 'menu' } as Record<string, never>, list: { top: 'menu', refresh: 'header' } })).toEqual({
      thread: { bottom: 'fabTopLeft', top: 'menu' },
      list: { top: 'menu', refresh: 'header' },
    })
    // 一番下へをほかに置いていれば、そちらを残す
    expect(migrateBarLayout({ thread: { jumpBottom: 'fabTopLeft', bottom: 'footer' } as Record<string, never> }).thread).toEqual({ bottom: 'footer' })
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

describe('隅の積み方', () => {
  it('保存がなければ縦。スマホは横を保存してあっても縦', () => {
    expect(fabStackOf(undefined, 'fabTopRight', false)).toBe('vertical')
    expect(fabStackOf({ fabTopRight: 'horizontal' }, 'fabTopRight', false)).toBe('horizontal')
    expect(fabStackOf({ fabTopRight: 'horizontal' }, 'fabTopLeft', false)).toBe('vertical')
    expect(fabStackOf({ fabTopRight: 'horizontal' }, 'fabTopRight', true)).toBe('vertical')
  })

  it('隅から画面の真ん中へ向かって積む(縦は上下、横は左右)', () => {
    expect(fabGrow('fabBottomRight', 'vertical')).toBe('up')
    expect(fabGrow('fabBottomLeft', 'vertical')).toBe('up')
    expect(fabGrow('fabTopRight', 'vertical')).toBe('down')
    expect(fabGrow('fabTopLeft', 'vertical')).toBe('down')
    expect(fabGrow('fabBottomRight', 'horizontal')).toBe('left')
    expect(fabGrow('fabTopRight', 'horizontal')).toBe('left')
    expect(fabGrow('fabBottomLeft', 'horizontal')).toBe('right')
    expect(fabGrow('fabTopLeft', 'horizontal')).toBe('right')
  })

  it('真ん中のカプセルは向きなし(横に並べるだけ)', () => {
    expect(fabGrow('fabTopCenter', 'horizontal')).toBeUndefined()
    expect(fabGrow('fabBottomCenter', 'vertical')).toBeUndefined()
  })

  it('縦に取る段の数は、縦なら数のまま、横なら 1 段(なければ 0)', () => {
    expect(fabStackRows(3, 'vertical')).toBe(3)
    expect(fabStackRows(3, 'horizontal')).toBe(1)
    expect(fabStackRows(0, 'horizontal')).toBe(0)
  })

  it('読み込んだ値は、知っている隅と向きだけ残す', () => {
    expect(cleanFabStack({ fabTopRight: 'horizontal', fabBottomLeft: 'vertical', fabTopCenter: 'horizontal', fabTopLeft: 'diagonal', fabBottomRight: 1 })).toEqual({ fabTopRight: 'horizontal', fabBottomLeft: 'vertical' })
    expect(cleanFabStack(['horizontal'])).toEqual({})
    expect(cleanFabStack(null)).toEqual({})
  })
})
