// スレ表示の本文の上に浮かせるボタン(ボタンの配置で「左上」「右下」などに置いた操作。utils/toolbar.ts の FabSlot)。
// 四隅は 1 つずつのボタンを、並びの順に隅から画面の真ん中へ向かって積む。縦(既定)なら下の隅は上へ・上の隅は下へ、
// 横(PC で隅ごとに選べる。settings の fabStack)なら右の隅は左へ・左の隅は右へ。
// 上下の真ん中(PC だけ)は、1 本のカプセルの中に横に並べる。カプセルの外は押せない(下の本文を押せるように)

import type { CSSProperties } from 'react'
import type { BarAction } from './ActionBar'
import { fabGrow, fabStackOf, type CornerSlot, type FabSlot, type FabStack, type Placement } from '../utils/toolbar'

/** 隅のボタンの大きさ(px)と、積むときの間 */
export const fabSize = (mobile: boolean) => (mobile ? 40 : 44)
export const FAB_GAP = 8
/** 真ん中のカプセルの高さ(上下の余白 4px ずつ・ボタン 36px・枠 1px ずつ) */
export const FAB_CAPSULE_H = 46

export function FloatingButtons(props: {
  actions: BarAction[]
  placements: Record<string, Placement>
  /** いまは隠しておくか(先頭へ・一番下へは、先頭・一番下にいるときは隠す) */
  hidden: (a: BarAction) => boolean
  mobile: boolean
  /** 隅ごとの積み方(なければ縦。スマホはいつも縦) */
  stack?: FabStack
  /** 本文の枠の端からの位置。bottom は CSS の式(フッターの分を --footer-offset で足す) */
  inset: { top: number; left: number; right: number; bottom: string }
}) {
  const { mobile, inset } = props
  const size = fabSize(mobile)
  const at = (slot: FabSlot) => props.actions.filter((a) => props.placements[a.id] === slot)

  const iconStyle = (a: BarAction): CSSProperties => ({ ...(a.tint && ({ '--tint': a.tint } as CSSProperties)), ...(a.active && { color: a.activeColor ?? 'var(--c-accent)' }) })
  const icon = (a: BarAction, cls: string) => <span className={`material-symbols-outlined ${cls} ${a.active && a.fillWhenActive ? 'fill' : ''}`}>{a.icon}</span>

  /** 隅のボタン 1 つ。PC もスマホも角の丸い四角 */
  const cornerButton = (a: BarAction, top: boolean) => {
    const off = props.hidden(a)
    const round = mobile ? 'rounded-xl' : 'rounded-[14px]'
    return (
      <button
        key={a.id}
        type="button"
        onClick={a.onClick}
        disabled={a.disabled}
        title={a.label}
        // 隠れているときは Tab で届かず、読み上げにも出さない(見えないボタンに入らないように)
        tabIndex={off ? -1 : undefined}
        aria-hidden={off || undefined}
        className={`flex-shrink-0 ${round} flex items-center justify-center bg-c-surface border border-c-border shadow-lg text-c-text-body ${a.tint ? 'tint-hover' : 'hover:text-c-accent'} hover:border-c-accent transition-all duration-200 disabled:opacity-40 ${
          off ? `opacity-0 ${top ? '-translate-y-3' : 'translate-y-3'} pointer-events-none` : 'opacity-100 translate-y-0 pointer-events-auto'
        }`}
        style={{ width: size, height: size, ...iconStyle(a) }}
      >
        {icon(a, mobile ? 'text-[22px]' : 'text-2xl')}
      </button>
    )
  }

  /** 隅の 1 列。1 つ目を隅に置き、2 つ目からは真ん中へ向かって積む(隠れているボタンも場所は取ったまま。ほかが跳ねないように) */
  const corner = (side: 'left' | 'right', top: boolean) => {
    const slot: CornerSlot = top ? (side === 'left' ? 'fabTopLeft' : 'fabTopRight') : side === 'left' ? 'fabBottomLeft' : 'fabBottomRight'
    const list = at(slot)
    if (list.length === 0) return null
    const grow = fabGrow(slot, fabStackOf(props.stack, slot, mobile))
    const dir = grow === 'up' ? 'flex-col-reverse' : grow === 'down' ? 'flex-col' : grow === 'left' ? 'flex-row-reverse' : 'flex-row'
    // 縦は隅の側(左右)に、横は隅の側(上下)にそろえる
    const align = grow === 'up' || grow === 'down' ? (side === 'left' ? 'items-start' : 'items-end') : top ? 'items-start' : 'items-end'
    return (
      <div
        key={`${side}${top ? 'Top' : 'Bottom'}`}
        className={`absolute z-20 flex ${dir} ${align} pointer-events-none`}
        style={{ gap: FAB_GAP, [side]: inset[side], ...(top ? { top: inset.top } : { bottom: inset.bottom }) }}
      >
        {list.map((a) => cornerButton(a, top))}
      </div>
    )
  }

  /** 真ん中のカプセル。中のボタンが全部隠れているときは、カプセルごと消す */
  const capsule = (slot: FabSlot, top: boolean) => {
    const list = at(slot)
    if (mobile || list.length === 0) return null
    const shown = list.filter((a) => !props.hidden(a))
    return (
      <div
        key={slot}
        className={`absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 p-1 rounded-full border border-c-border shadow-lg backdrop-blur transition-opacity duration-200 ${
          shown.length ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={shown.length === 0 || undefined}
        // テーマの色は 16 進の文字列なので、Tailwind の /85 は効かない。color-mix で半透明にする
        style={{ background: 'color-mix(in srgb, var(--c-surface) 85%, transparent)', ...(top ? { top: inset.top } : { bottom: inset.bottom }) }}
      >
        {(shown.length ? shown : list).map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={a.onClick}
            disabled={a.disabled}
            title={a.label}
            tabIndex={shown.length === 0 ? -1 : undefined}
            className={`w-9 h-9 rounded-full flex items-center justify-center text-c-text-body hover:bg-c-surface2 ${a.tint ? 'tint-hover' : 'hover:text-c-accent'} transition-colors disabled:opacity-40`}
            style={iconStyle(a)}
          >
            {icon(a, 'text-[22px]')}
          </button>
        ))}
      </div>
    )
  }

  return (
    <>
      {corner('left', true)}
      {corner('right', true)}
      {corner('left', false)}
      {corner('right', false)}
      {capsule('fabTopCenter', true)}
      {capsule('fabBottomCenter', false)}
    </>
  )
}
