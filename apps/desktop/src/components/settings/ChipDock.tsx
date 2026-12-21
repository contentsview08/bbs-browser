// 「箱に部品を掴んで入れる」設定の部品(ボタンの配置・レスとスレの操作バー・スレ一覧のタブで共通。スマホ版の ui/ChipDock.kt と同じ考え方)。
// 上に箱(1 つ以上)、下に「使えるもの」。部品をつかんで動かし、箱に落とすと入る(箱の中で動かす・別の箱へ・箱の外へ出すと外す)。
// 押すとメニュー(左へ・右へ・別の箱へ・外す / 箱に入れる)でも動かせる(キーボードやドラッグの苦手な人にも)。
// 部品の左に ⋮⋮ の印を付けて、つかめることが見て分かるようにする

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { isMobile } from '../../utils/platform'
import { FloatingMenu, menuPosAt, type MenuItem, type MenuPos } from '../PostMenu'

export interface DockItem {
  id: string
  name: string
  icon?: string
  /** 箱の中でも名前を出す(実際も名前の出るもの。スレ一覧のタブ) */
  showName?: boolean
}

export interface DockSpec {
  key: string
  label: string
  items: DockItem[]
  /** 箱の左に固定で出るもの(スレタイ・板名など)。あれば部品は右に寄る */
  leading?: string
  /** 箱の右に固定で出るもの */
  trailing?: string
  /** これより少なくは外せない */
  minItems?: number
  /**
   * 部品を積む向き(浮かせるボタンの隅)。up は 1 つ目を下にして上へ、down は 1 つ目を上にして下へ、
   * left は 1 つ目を右にして左へ、right は 1 つ目を左にして右へ。なければ横に並べる
   */
  stack?: 'up' | 'down' | 'left' | 'right'
  /** 箱の名前の横に出す小さなボタン(浮かせるボタンの隅の、縦に積む・横に積むの切り替え) */
  toggle?: { icon: string; title: string; onClick: () => void }
}

/** 縦に積む箱か */
const vertical = (dock: DockSpec) => dock.stack === 'up' || dock.stack === 'down'

interface Drag {
  item: DockItem
  from?: { dock: string; index: number }
  x: number
  y: number
}

/** つかんだと見なす動きの大きさ(px)。これより小さく離したら「押した」(メニュー) */
const DRAG_SLOP = 5
/** スマホ(Web のスマホ表示): 長押しでつかむ(すぐつかむとページのスクロールと区別できない) */
const LONG_PRESS_MS = 350

export function ChipDock(props: {
  docks: DockSpec[]
  palette: DockItem[]
  onPlace: (dock: string, id: string, index: number) => void
  onMove: (dock: string, from: number, to: number) => void
  onRemove: (dock: string, index: number) => void
  paletteTitle?: string
  /** 何もないときの「使えるもの」の文 */
  paletteEmpty?: string
  /** 箱の中の部品はアイコンだけ(実際のボタンと同じ幅で、設定の窓で折り返さない。名前はマウスを乗せると出る) */
  iconOnly?: boolean
  /**
   * 2 つの箱を 1 本の帯にまとめる(ヘッダー・フッター)。左の箱・真ん中(スレタイ・空き)・右の箱を 1 行に並べ、
   * 真ん中より左に落とせば左の箱、右なら右の箱に入る(実際の帯と同じ形)
   */
  bars?: { key: string; label: string; left: string; right: string; middle: string }[]
  /** item をその箱に入れてよいか(スレ一覧のタブはタブの箱にだけ、など) */
  allowIn?: (item: DockItem, dock: string) => boolean
  /**
   * 箱を実際の見た目の見本の中に描く(スマホ版の screenMock と同じ考え方)。
   * screen: 上の帯(1 つ目の帯)・帯でない箱(タブ)・中身・下の帯(2 つ目の帯)を 1 枚の画面の枠に。card: レス・スレの札の右上に箱
   */
  mock?: { kind: 'screen' | 'card'; content: string }
  /**
   * 画面の見本の中身の上に置く箱(スレ表示の浮かせるボタン)。row は上(0)・下(1)、col は左(0)・真ん中(1)・右(2)。
   * 見本(mock の screen)のときだけ描く
   */
  floats?: { key: string; row: 0 | 1; col: 0 | 1 | 2 }[]
}) {
  const [drag, setDrag] = useState<Drag>()
  const [menu, setMenu] = useState<{ pos: MenuPos; items: MenuItem[] }>()
  const rootRef = useRef<HTMLDivElement>(null)

  /** 指・マウスの位置の下にある箱と、そこで入る位置(並びの何番目か。横は左から、縦に積む箱は積む向きに数える) */
  const dropTarget = (d: Drag): { dock: DockSpec; index: number } | undefined => {
    const root = rootRef.current
    if (!root) return undefined
    const countLeftOf = (dock: DockSpec, box: HTMLElement) => {
      let index = 0
      box.querySelectorAll<HTMLElement>('[data-dock-index]').forEach((el) => {
        const i = Number(el.dataset.dockIndex)
        if (d.from?.dock === dock.key && i === d.from.index) return
        const c = el.getBoundingClientRect()
        const past =
          dock.stack === 'down' ? d.y > c.top + c.height / 2
          : dock.stack === 'up' ? d.y < c.top + c.height / 2
          : dock.stack === 'left' ? d.x < c.left + c.width / 2
          : d.x > c.left + c.width / 2
        if (past) index++
      })
      return index
    }
    // 帯: 真ん中より左なら左の箱、右なら右の箱
    for (const bar of props.bars ?? []) {
      const el = root.querySelector<HTMLElement>(`[data-bar="${bar.key}"]`)
      const gap = root.querySelector<HTMLElement>(`[data-gap="${bar.key}"]`)
      if (!el || !gap) continue
      const r = el.getBoundingClientRect()
      if (d.x < r.left - 12 || d.x > r.right + 12 || d.y < r.top - 12 || d.y > r.bottom + 12) continue
      const g = gap.getBoundingClientRect()
      const side = d.x < g.left + g.width / 2 ? bar.left : bar.right
      const dock = props.docks.find((x) => x.key === side)
      const box = root.querySelector<HTMLElement>(`[data-dock="${side}"]`)
      if (!dock || !box || (props.allowIn && !props.allowIn(d.item, dock.key))) continue
      return { dock, index: countLeftOf(dock, box) }
    }
    const inBar = new Set((props.bars ?? []).flatMap((b) => [b.left, b.right]))
    // 箱の中に入っているものを先に(浮かせるボタンの箱は間が狭く、少しはみ出しても当たる範囲が隣と重なる)
    for (const tol of [0, 12])
    for (const dock of props.docks) {
      if (inBar.has(dock.key) || (props.allowIn && !props.allowIn(d.item, dock.key))) continue
      const box = root.querySelector<HTMLElement>(`[data-dock="${dock.key}"]`)
      if (!box) continue
      const r = box.getBoundingClientRect()
      if (d.x < r.left - tol || d.x > r.right + tol || d.y < r.top - tol || d.y > r.bottom + tol) continue
      return { dock, index: countLeftOf(dock, box) }
    }
    return undefined
  }

  const drop = (d: Drag) => {
    const t = dropTarget(d)
    const fromDock = d.from && props.docks.find((x) => x.key === d.from!.dock)
    const canRemove = (dock: DockSpec) => dock.items.length > (dock.minItems ?? 0)
    if (!t) {
      if (fromDock && canRemove(fromDock)) props.onRemove(fromDock.key, d.from!.index)
      return
    }
    if (fromDock && fromDock.key === t.dock.key) {
      if (t.index !== d.from!.index) props.onMove(t.dock.key, d.from!.index, t.index)
      return
    }
    if (fromDock) {
      if (!canRemove(fromDock)) return
      props.onRemove(fromDock.key, d.from!.index)
    }
    props.onPlace(t.dock.key, d.item.id, t.index)
  }

  /** 部品をつかむ・押す。押しただけならメニュー */
  const pointerProps = (item: DockItem, from: Drag['from']) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return
      const el = e.currentTarget as HTMLElement
      const sx = e.clientX
      const sy = e.clientY
      let dragging = false
      let cancelled = false
      const begin = (x: number, y: number) => {
        dragging = true
        setDrag({ item, from, x, y })
      }
      const timer = isMobile ? setTimeout(() => !cancelled && begin(sx, sy), LONG_PRESS_MS) : undefined
      const move = (ev: PointerEvent) => {
        if (dragging) return setDrag((d) => d && { ...d, x: ev.clientX, y: ev.clientY })
        const far = Math.hypot(ev.clientX - sx, ev.clientY - sy) > DRAG_SLOP
        // スマホは長押しの前に動いたらスクロール(つかまない)
        if (far && isMobile) cancelled = true
        else if (far) begin(ev.clientX, ev.clientY)
      }
      const up = (ev: PointerEvent) => {
        clearTimeout(timer)
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', cancel)
        if (dragging) {
          drop({ item, from, x: ev.clientX, y: ev.clientY })
          setDrag(undefined)
        } else if (!cancelled) {
          setMenu({ pos: menuPosAt(ev.clientX, ev.clientY), items: menuOf(item, from) })
        }
      }
      const cancel = () => {
        clearTimeout(timer)
        cancelled = true
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', cancel)
        setDrag(undefined)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', cancel)
      el.focus?.()
    },
  })

  /** 押したときのメニュー */
  const menuOf = (item: DockItem, from: Drag['from']): MenuItem[] => {
    if (!from) {
      return props.docks.filter((dock) => !props.allowIn || props.allowIn(item, dock.key)).map((dock) => ({
        label: props.docks.length === 1 ? '入れる' : `${dock.label}に入れる`,
        icon: 'add_circle',
        onClick: () => props.onPlace(dock.key, item.id, dock.items.length),
      }))
    }
    const dock = props.docks.find((d) => d.key === from.dock)!
    const removable = dock.items.length > (dock.minItems ?? 0)
    // 前へ・後ろへの言葉と印は、箱の並べ方に合わせる(下から積む箱では、前 = 下。右から並べる箱では、前 = 右)
    const [prev, next] =
      dock.stack === 'up' ? [{ label: '下へ', icon: 'expand_more' }, { label: '上へ', icon: 'expand_less' }]
      : dock.stack === 'down' ? [{ label: '上へ', icon: 'expand_less' }, { label: '下へ', icon: 'expand_more' }]
      : dock.stack === 'left' ? [{ label: '右へ', icon: 'chevron_right' }, { label: '左へ', icon: 'chevron_left' }]
      : [{ label: '左へ', icon: 'chevron_left' }, { label: '右へ', icon: 'chevron_right' }]
    return [
      ...(from.index > 0 ? [{ ...prev, onClick: () => props.onMove(dock.key, from.index, from.index - 1) }] : []),
      ...(from.index < dock.items.length - 1 ? [{ ...next, onClick: () => props.onMove(dock.key, from.index, from.index + 1) }] : []),
      ...props.docks
        .filter((d) => d.key !== dock.key && removable && (!props.allowIn || props.allowIn(item, d.key)))
        .map((d) => ({
          label: `${d.label}へ`,
          icon: 'move_down',
          onClick: () => {
            props.onRemove(dock.key, from.index)
            props.onPlace(d.key, item.id, d.items.length)
          },
        })),
      ...(removable ? [{ label: '外す', icon: 'remove_circle', iconColor: 'var(--c-heat-very-hot)', onClick: () => props.onRemove(dock.key, from.index) }] : []),
    ]
  }

  // つかんでいる間は、文字が選ばれたり、カーソルが変わったりしないように
  useEffect(() => {
    if (!drag) return
    const prev = document.body.style.userSelect
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'grabbing'
    return () => {
      document.body.style.userSelect = prev
      document.body.style.cursor = ''
    }
  }, [!!drag])

  const target = drag ? dropTarget(drag) : undefined
  const chip = (item: DockItem, from: Drag['from'], extra?: ReactNode) => {
    const hidden = drag && from && drag.from?.dock === from.dock && drag.from.index === from.index
    return (
      <button
        key={from ? `${from.dock}:${from.index}` : item.id}
        type="button"
        data-dock-index={from?.index}
        {...pointerProps(item, from)}
        // キーボードでは Enter でメニュー
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
          setMenu({ pos: menuPosAt(r.left, r.bottom), items: menuOf(item, from) })
        }}
        title={`${item.name} ── ${from ? 'つかんで動かす・押すとメニュー' : 'つかんで上の箱へ・押すとメニュー'}`}
        className={`flex-shrink-0 flex items-center gap-1 h-9 rounded-lg border text-sm text-c-text-body select-none ${
          from && props.iconOnly ? `${item.showName ? 'px-2' : 'px-1'} border-transparent bg-transparent hover:bg-c-surface2` : 'pl-0.5 pr-2.5 bg-c-surface'
        } ${from ? (props.iconOnly ? '' : 'border-c-border') : 'border-dashed border-c-accent'} hover:border-c-accent cursor-grab ${hidden ? 'opacity-25' : ''}`}
        style={{ touchAction: isMobile ? 'pan-y' : 'none' }}
      >
        <span className={`material-symbols-outlined ${from && props.iconOnly ? 'text-[14px] -mr-1' : 'text-[18px]'} ${from ? 'text-c-text-muted/60' : 'text-c-accent'}`} aria-hidden>
          drag_indicator
        </span>
        {item.icon && <span className="material-symbols-outlined text-[20px] text-c-text-muted">{item.icon}</span>}
        {!(from && props.iconOnly && item.icon && !item.showName) && <span className="whitespace-nowrap">{item.name}</span>}
        {extra}
      </button>
    )
  }

  /**
   * 箱の中の部品の並び。掴んでいる間は、離したら入る所に差し色の線(横に並べる箱は縦の線、縦に積む箱は横の線)。
   * 線は部品の手前(up は下・down は上・left は右・それ以外は左)に出す。外側の箱も同じ向きに並べる
   */
  const dockItems = (dock: DockSpec) => {
    const over = target?.dock.key === dock.key
    const n = dock.items.length - (drag?.from?.dock === dock.key ? 1 : 0)
    const wrap = dock.stack === 'up' ? 'flex-col-reverse' : dock.stack === 'down' ? 'flex-col' : dock.stack === 'left' ? 'flex-row-reverse items-center' : 'items-center'
    const bar = vertical(dock) ? 'h-0.5 w-7' : 'w-0.5 h-7'
    const gap = dock.stack === 'up' ? 'mt-1' : dock.stack === 'down' ? 'mb-1' : dock.stack === 'left' ? 'ml-1' : 'mr-1'
    let k = 0
    return (
      <>
        {dock.items.map((item, i) => {
          const skipped = drag?.from?.dock === dock.key && drag.from.index === i
          const line = over && !skipped && target?.index === k
          if (!skipped) k++
          return (
            <span key={`${dock.key}:${i}`} className={`flex ${wrap} flex-shrink-0`}>
              {line && <span className={`${bar} bg-c-accent rounded ${gap}`} />}
              {chip(item, { dock: dock.key, index: i })}
            </span>
          )
        })}
        {over && target && target.index >= n && <span className={`${bar} bg-c-accent rounded flex-shrink-0`} />}
      </>
    )
  }
  const barDocks = new Set((props.bars ?? []).flatMap((b) => [b.left, b.right]))
  const floatDocks = new Set((props.floats ?? []).map((f) => f.key))
  /** 帯でも浮かせるボタンでもない箱(スレ一覧のタブ) */
  const plainDocks = props.docks.filter((d) => !barDocks.has(d.key) && !floatDocks.has(d.key))

  const flat = !!props.mock
  const renderBar = (bar: NonNullable<typeof props.bars>[number]) => {
    const left = props.docks.find((x) => x.key === bar.left)!
    const right = props.docks.find((x) => x.key === bar.right)!
    const over = target && (target.dock.key === bar.left || target.dock.key === bar.right)
    return (
      <div key={bar.key}>
        {!flat && <p className="text-xs text-c-text-muted mb-1">{bar.label}</p>}
        <div
          data-bar={bar.key}
          className={`flex flex-nowrap items-center gap-1 min-h-[3rem] px-2 py-1.5 bg-c-bar transition-colors ${flat ? 'border-y' : 'rounded-lg border'} ${over ? 'border-c-accent border-2 bg-[var(--c-accent-wash)]' : 'border-c-border'}`}
        >
          <div data-dock={bar.left} className="flex flex-nowrap items-center gap-0.5 min-h-[2.25rem] min-w-[1.5rem]">
            {dockItems(left)}
          </div>
          <div data-gap={bar.key} className="flex-1 min-w-[5rem] flex items-center justify-center gap-2 text-xs text-c-text-muted whitespace-nowrap">
            <span className="opacity-60">← 左に付く</span>
            <span className="text-c-text-strong font-bold">{bar.middle}</span>
            <span className="opacity-60">右に付く →</span>
          </div>
          <div data-dock={bar.right} className="flex flex-nowrap items-center gap-0.5 min-h-[2.25rem] min-w-[1.5rem]">
            {dockItems(right)}
          </div>
        </div>
      </div>
    )
  }
  const renderDock = (dock: DockSpec, alignEnd = false) => {
    const over = target?.dock.key === dock.key
    return (
      <div key={dock.key}>
        {!flat && <p className="text-xs text-c-text-muted mb-1">{dock.label}</p>}
        <div
          data-dock={dock.key}
          className={`flex flex-nowrap items-center gap-1 min-h-[3rem] px-2 py-1.5 bg-c-bar transition-colors ${alignEnd ? 'justify-end' : ''} ${flat ? 'border-b' : 'rounded-lg border'} ${over ? 'border-c-accent border-2 bg-[var(--c-accent-wash)]' : 'border-c-border'}`}
        >
          {dock.leading && <span className="text-xs text-c-text-muted px-1 mr-auto">{dock.leading}</span>}
          {dock.items.length === 0 && <span className="text-xs text-c-text-muted px-1">ここに入れる</span>}
          {dockItems(dock)}
          {dock.trailing && <span className="text-xs text-c-text-muted px-1 ml-auto">{dock.trailing}</span>}
        </div>
      </div>
    )
  }
  /**
   * 中身の上に浮かせるボタンの箱: 上の段(左上・上中央・右上)・中身の見本・下の段(左下・下中央・右下)を、実際の位置の通りに並べる。
   * 隅の箱は実際と同じ順に積み(縦なら上の隅は上から・下の隅は下から、横なら右の隅は右から・左の隅は左から)、名前も隅の側に置く。
   * 名前の横には積む向きの切り替え(toggle)。真ん中の箱は横に並べる。
   * 真ん中の列の箱がなければ(スマホ)、左右の 2 列
   */
  const renderFloats = () => {
    const floats = props.floats ?? []
    const cols = floats.some((f) => f.col === 1) ? 3 : 2
    const cell = (row: number, col: number) => {
      const f = floats.find((x) => x.row === row && x.col === col)
      const dock = f && props.docks.find((x) => x.key === f.key)
      if (!dock) return <span key={`${row}:${col}`} />
      const over = target?.dock.key === dock.key
      const align = col === 0 ? 'items-start' : col === 2 ? 'items-end' : 'items-center'
      return (
        <div
          key={dock.key}
          data-dock={dock.key}
          title={dock.label}
          // 下の段は名前を下(隅の側)に。部品は箱の端(隅の側)から積む
          className={`flex ${row === 0 ? 'flex-col' : 'flex-col-reverse'} ${align} gap-0.5 min-h-[3.25rem] min-w-0 p-1 rounded-lg border border-dashed transition-colors ${
            over ? 'border-c-accent border-solid bg-[var(--c-accent-wash)]' : 'border-c-border-strong'
          }`}
        >
          <div className={`w-full flex items-center gap-1 ${col === 2 ? 'flex-row-reverse' : col === 1 ? 'justify-center' : ''}`}>
            <span className="text-[10px] leading-tight text-c-text-muted px-0.5">{dock.label}</span>
            {dock.toggle && (
              <button
                type="button"
                onClick={dock.toggle.onClick}
                title={dock.toggle.title}
                aria-label={dock.toggle.title}
                className="flex items-center justify-center w-5 h-5 rounded text-c-text-muted hover:text-c-accent hover:bg-c-surface2"
              >
                <span className="material-symbols-outlined text-[16px]">{dock.toggle.icon}</span>
              </button>
            )}
          </div>
          <div
            className={`flex gap-0.5 ${
              dock.stack === 'up' ? 'flex-col-reverse'
              : dock.stack === 'down' ? 'flex-col'
              // 横に積む隅の箱は折り返さない(実際の画面も 1 行。折り返すと落とす位置の数え方が x だけでは合わなくなる)
              : dock.stack === 'left' ? 'flex-row-reverse justify-start overflow-x-auto'
              : dock.stack === 'right' ? 'flex-row justify-start overflow-x-auto'
              : 'flex-wrap justify-center'
            } ${align}`}
          >
            {dockItems(dock)}
          </div>
        </div>
      )
    }
    const row = (r: number) => (
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {(cols === 3 ? [0, 1, 2] : [0, 2]).map((c) => cell(r, c))}
      </div>
    )
    return (
      <div className="flex flex-col gap-2 p-2">
        {row(0)}
        <div className="flex flex-col gap-2 px-2 py-2">
          {[0.9, 0.6].map((w) => (
            <span key={w} className="block h-2.5 rounded-full bg-c-surface2" style={{ width: `${w * 100}%` }} />
          ))}
          <span className="text-xs text-c-text-muted">{props.mock?.content}</span>
          <span className="text-xs text-c-text-muted">点線の枠({cols === 3 ? '四隅・上下の真ん中' : '四隅'})に入れたボタンは、本文の上に浮かせて出ます</span>
        </div>
        {row(1)}
      </div>
    )
  }
  const mockLines = (
    <div className="flex flex-col gap-2 px-4 py-4">
      {[0.9, 0.6, 0.8].map((w) => (
        <span key={w} className="block h-2.5 rounded-full bg-c-surface2" style={{ width: `${w * 100}%` }} />
      ))}
      <span className="text-xs text-c-text-muted">{props.mock?.content}</span>
    </div>
  )

  return (
    <div ref={rootRef} className="flex flex-col gap-2">
      {props.mock?.kind === 'screen' && (
        // 実際の画面の見本: 上の帯・タブ・中身・下の帯
        <div className="rounded-2xl border-2 border-c-border-strong overflow-hidden bg-c-base mb-2">
          {props.bars?.[0] && renderBar(props.bars[0])}
          {plainDocks.map((d) => renderDock(d))}
          {props.floats?.length ? renderFloats() : mockLines}
          {props.bars?.[1] && renderBar(props.bars[1])}
        </div>
      )}
      {props.mock?.kind === 'card' && (
        // レス・スレの札の見本: 右上に操作バー
        <div className="relative rounded-xl border-2 border-c-border-strong bg-c-surface pt-10 mb-2">
          <div className="absolute top-2 right-2 rounded-lg shadow-md overflow-hidden border border-c-border">{props.docks.map((d) => renderDock(d, true))}</div>
          {mockLines}
        </div>
      )}
      {!props.mock && (props.bars ?? []).map((bar) => {
        const left = props.docks.find((x) => x.key === bar.left)!
        const right = props.docks.find((x) => x.key === bar.right)!
        const over = target && (target.dock.key === bar.left || target.dock.key === bar.right)
        return (
          <div key={bar.key}>
            <p className="text-xs text-c-text-muted mb-1">{bar.label}</p>
            {/* 実際の帯と同じ 1 行: 左の部品・真ん中・右の部品(折り返さない) */}
            <div
              data-bar={bar.key}
              className={`flex flex-nowrap items-center gap-1 min-h-[3rem] px-2 py-1.5 rounded-lg bg-c-bar border transition-colors ${over ? 'border-c-accent border-2' : 'border-c-border'}`}
            >
              <div data-dock={bar.left} className="flex flex-nowrap items-center gap-0.5 min-h-[2.25rem] min-w-[1.5rem]">
                {dockItems(left)}
              </div>
              <div data-gap={bar.key} className="flex-1 min-w-[5rem] flex items-center justify-center gap-2 text-xs text-c-text-muted whitespace-nowrap">
                <span className="opacity-60">← 左に付く</span>
                <span className="text-c-text-body">{bar.middle}</span>
                <span className="opacity-60">右に付く →</span>
              </div>
              <div data-dock={bar.right} className="flex flex-nowrap items-center gap-0.5 min-h-[2.25rem] min-w-[1.5rem]">
                {dockItems(right)}
              </div>
            </div>
          </div>
        )
      })}
      {!props.mock && plainDocks.map((dock) => {
        const over = target?.dock.key === dock.key
        return (
          <div key={dock.key}>
            <p className="text-xs text-c-text-muted mb-1">{dock.label}</p>
            <div
              data-dock={dock.key}
              className={`flex flex-wrap items-center gap-1.5 min-h-[3rem] px-2 py-1.5 rounded-lg bg-c-bar border transition-colors ${
                over ? 'border-c-accent border-2' : 'border-c-border'
              }`}
            >
              {dock.leading && <span className="text-xs text-c-text-muted px-1 mr-auto">{dock.leading}</span>}
              {dock.items.length === 0 && <span className="text-xs text-c-text-muted px-1">ここに入れる</span>}
              {dockItems(dock)}
              {dock.trailing && <span className="text-xs text-c-text-muted px-1 ml-auto">{dock.trailing}</span>}
            </div>
          </div>
        )
      })}
      <p className="flex items-center gap-1 text-xs text-c-text-muted mt-2">
        <span className="material-symbols-outlined text-[16px]">drag_indicator</span>
        {props.paletteTitle ?? '使えるもの'} ── {isMobile ? '長押しして' : ''}つかみ、上の箱へ動かします(押すとメニューでも入れられます)
      </p>
      <div className="flex flex-wrap gap-1.5">
        {props.palette.length === 0 && <span className="text-xs text-c-text-muted">{props.paletteEmpty ?? 'すべて入っています'}</span>}
        {props.palette.map((item) => chip(item, undefined))}
      </div>
      {/* つかんでいる部品は、指・マウスに付いて動く */}
      {drag && (
        <div className="fixed z-[100] pointer-events-none -translate-x-1/2 -translate-y-1/2" style={{ left: drag.x, top: drag.y }}>
          <div className="flex items-center gap-1 pl-0.5 pr-2.5 h-9 rounded-lg border border-c-accent bg-c-surface text-sm text-c-text-strong shadow-lg opacity-95">
            <span className="material-symbols-outlined text-[18px] text-c-text-muted">drag_indicator</span>
            {drag.item.icon && <span className="material-symbols-outlined text-[20px] text-c-text-muted">{drag.item.icon}</span>}
            <span className="whitespace-nowrap">{drag.item.name}</span>
          </div>
        </div>
      )}
      {menu && <FloatingMenu pos={menu.pos} items={menu.items} onClose={() => setMenu(undefined)} />}
    </div>
  )
}
