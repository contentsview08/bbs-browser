// 指でつまんで並べ替える部品(スマホの設定)。
// - DragList: 1 列の並びの順番を変える(スレ一覧のタブの並びなど)
// - DragZones: いくつかの箱のあいだで動かす(ボタンを ヘッダー・フッター・︙ のどこに・何番目に置くか)
// つかみ方: 行のどこでも長押し(LONG_MS)するか、右のつまみ(≡)に触れればすぐ。
// つかんでいる間は、ほかの行がよけて、置く所がその場で分かる(箱をまたぐときも、移る先の箱にその場で入る)。
// つかんでいる行は指に付いて動き、離した所で決まる。つかんでいる間は画面をスクロールさせない
// (指を上下の端へ寄せたときだけ、並びのほうを送る)
import { buzz } from '../utils/haptics'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

const LONG_MS = 300
const SLOP = 8
/** 端からこの幅に指が入ったら、並びを送る */
const EDGE = 56

/** el を囲む、縦にスクロールする箱(なければ画面) */
function scrollParent(el: HTMLElement | undefined): HTMLElement {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return document.scrollingElement as HTMLElement
}

type HandleProps = { onPointerDown: (e: React.PointerEvent) => void }

/** つまみ(行の右の ≡)。触れるとすぐつかめる */
export function DragHandle(props: { handle: HandleProps }) {
  return (
    <span
      {...props.handle}
      data-drag-handle
      className="flex-shrink-0 w-10 h-10 -my-2 -mr-2 flex items-center justify-center text-c-text-muted"
      style={{ touchAction: 'none' }}
      title="つまんで動かす"
    >
      <span className="material-symbols-outlined text-xl">drag_indicator</span>
    </span>
  )
}

export interface ZoneDef<Z extends string> {
  key: Z
  title: string
  note?: string
  items: string[]
}

interface Drag<Z> {
  id: string
  zone: Z
  index: number
  /** 指の位置と、行の中のつかんだ位置 */
  x: number
  y: number
  grabY: number
}

/** 並べ替えの中身(DragList・DragZones の共通) */
function useDragSort<Z extends string>(zones: ZoneDef<Z>[], onDrop: (id: string, zone: Z, index: number) => void) {
  const rows = useRef(new Map<string, HTMLElement>())
  const boxes = useRef(new Map<Z, HTMLElement>())
  const [drag, setDrag] = useState<Drag<Z>>()
  const dragRef = useRef(drag)
  dragRef.current = drag
  const zonesRef = useRef(zones)
  zonesRef.current = zones
  const dropRef = useRef(onDrop)
  dropRef.current = onDrop

  /** いま見せる並び(つかんでいるものを、置く所へ動かしたもの) */
  const shown = (): ZoneDef<Z>[] => {
    const d = drag
    if (!d) return zones
    return zones.map((z) => {
      const items = z.items.filter((x) => x !== d.id)
      if (z.key === d.zone) items.splice(Math.min(d.index, items.length), 0, d.id)
      return { ...z, items }
    })
  }

  const dragging = drag !== undefined
  // 指の動き(つかんでいる間だけ、画面全体で受ける。スクロールは止める)
  useEffect(() => {
    if (!dragging) return
    // つかんでいる間の印(画面全体のジェスチャーは、これを見て止まる。右へ動かして「戻る」にならないように)
    document.body.dataset.dragSorting = ''
    /** 指の位置から、置く所を決め直す */
    const place = (x: number, y: number) => {
      const d = dragRef.current
      if (!d) return
      // 指のある箱(箱の外なら、上下でいちばん近い箱)
      let zone = d.zone
      let best = Infinity
      for (const [key, el] of boxes.current) {
        const r = el.getBoundingClientRect()
        const dist = Math.max(0, r.top - y, y - r.bottom)
        if (dist < best) {
          best = dist
          zone = key
        }
      }
      // その箱の中で、指より上にある行の数 = 置く所
      const items = (zonesRef.current.find((z) => z.key === zone)?.items ?? []).filter((id) => id !== d.id)
      const index = items.filter((id) => {
        const r = rows.current.get(id)?.getBoundingClientRect()
        return r ? r.top + r.height / 2 < y : false
      }).length
      setDrag({ ...d, x, y, zone, index })
    }
    let last = dragRef.current ? { x: dragRef.current.x, y: dragRef.current.y } : undefined
    const move = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY }
      place(last.x, last.y)
    }
    // 指が上下の端にあるあいだ、並びを送る(長い並びの端から端へ、離さずに動かせるように)
    const scroller = scrollParent(boxes.current.values().next().value)
    let raf = requestAnimationFrame(function tick() {
      raf = requestAnimationFrame(tick)
      if (!last) return
      const r = scroller === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : scroller.getBoundingClientRect()
      const over = last.y < r.top + EDGE ? last.y - (r.top + EDGE) : last.y > r.bottom - EDGE ? last.y - (r.bottom - EDGE) : 0
      if (!over) return
      const before = scroller.scrollTop
      scroller.scrollTop += Math.max(-16, Math.min(16, over / 3))
      if (scroller.scrollTop !== before) place(last.x, last.y)
    })
    const up = () => {
      const d = dragRef.current
      if (d) dropRef.current(d.id, d.zone, d.index)
      setDrag(undefined)
    }
    const cancel = () => setDrag(undefined)
    const noScroll = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    document.addEventListener('touchmove', noScroll, { passive: false })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      document.removeEventListener('touchmove', noScroll)
      delete document.body.dataset.dragSorting
    }
  }, [dragging])

  // つかんでいる行を、並べ替えたあとの場所から測って、指の高さに合わせる(並びは縦だけなので、横には動かさない)
  useLayoutEffect(() => {
    if (!drag) return
    const el = rows.current.get(drag.id)
    if (!el) return
    el.style.transform = 'none'
    const r = el.getBoundingClientRect()
    el.style.transform = `translateY(${drag.y - drag.grabY - r.top}px) scale(1.02)`
  })
  // 離したら、指に合わせた位置を外す
  useEffect(() => {
    if (dragging) return
    for (const el of rows.current.values()) el.style.transform = ''
  }, [dragging])

  /** id の行をつかむ(指の位置から) */
  const start = (id: string, x: number, y: number) => {
    const r = rows.current.get(id)?.getBoundingClientRect()
    const zone = zonesRef.current.find((z) => z.items.includes(id))
    if (!r || !zone) return
    buzz(10)
    setDrag({ id, zone: zone.key, index: zone.items.indexOf(id), x, y, grabY: y - r.top })
  }

  /** つまみ: 触れたらすぐつかむ */
  const handleFor = (id: string): HandleProps => ({
    onPointerDown: (e) => {
      e.preventDefault()
      e.stopPropagation()
      start(id, e.clientX, e.clientY)
    },
  })

  /** 行: 長押しでつかむ(その前に動かしたら、スクロールのつもりなのでやめる) */
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number }>(undefined)
  const rowProps = (id: string) => ({
    ref: (el: HTMLDivElement | null) => {
      if (el) rows.current.set(id, el)
      else rows.current.delete(id)
    },
    onPointerDown: (e: React.PointerEvent) => {
      clearTimeout(press.current?.timer)
      const { clientX: x, clientY: y } = e
      press.current = { x, y, timer: setTimeout(() => start(id, x, y), LONG_MS) }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = press.current
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP) clearTimeout(p.timer)
    },
    onPointerUp: () => clearTimeout(press.current?.timer),
    onPointerCancel: () => clearTimeout(press.current?.timer),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    style:
      drag?.id === id
        ? { position: 'relative' as const, zIndex: 20, boxShadow: '0 10px 28px rgba(0,0,0,0.3)', borderRadius: 12 }
        : undefined,
  })

  const boxRef = (key: Z) => (el: HTMLElement | null) => {
    if (el) boxes.current.set(key, el)
    else boxes.current.delete(key)
  }

  return { drag, shown, handleFor, rowProps, boxRef }
}

/** 1 列の並びの順番を、つまんで変える */
export function DragList<K extends string>(props: { items: K[]; render: (key: K, handle: HandleProps, dragging: boolean) => ReactNode; onChange: (items: K[]) => void }) {
  const zones: ZoneDef<'list'>[] = [{ key: 'list', title: '', items: props.items }]
  const d = useDragSort(zones, (id, _zone, index) => {
    const rest = props.items.filter((k) => k !== id)
    rest.splice(index, 0, id as K)
    if (rest.join() !== props.items.join()) props.onChange(rest)
  })
  const items = d.shown()[0].items as K[]
  return (
    <div ref={d.boxRef('list')} className="flex flex-col gap-1.5">
      {items.map((k) => (
        <div key={k} {...d.rowProps(k)}>
          {props.render(k, d.handleFor(k), d.drag?.id === k)}
        </div>
      ))}
    </div>
  )
}

/**
 * いくつかの箱のあいだで、つまんで動かす(置いた箱の、置いた位置に入れる。同じ箱の中での並べ替えもできる)。
 * 箱も行も、いつも縦に 1 列に並べる(横に並べると、幅が狭いときに折り返して、並びが読めず動かしづらいため)
 */
export function DragZones<Z extends string>(props: {
  zones: ZoneDef<Z>[]
  render: (id: string, handle: HandleProps, dragging: boolean) => ReactNode
  /** index は、動かした先の箱の中で何番目に入れるか(動かしたもの自身を除いて数える) */
  onMove: (id: string, zone: Z, index: number) => void
  /**
   * 1 本の帯にまとめる箱の組(ヘッダーの左と右など)。組ごとに囲み、箱のあいだに between(題など、帯の真ん中にあるもの)を挟む。
   * 組に入っていない箱は、そのまま並ぶ
   */
  bars?: { title: string; zones: Z[]; between?: string }[]
  /** 箱の見出しを自分で描く(名前を変える・消すボタンなど)。なければ title と note */
  header?: (zone: ZoneDef<Z>) => ReactNode
  /** 空の箱に出す文。なければ「ここに動かすと、〇〇に置きます」 */
  emptyText?: (zone: ZoneDef<Z>) => string
}) {
  const d = useDragSort(props.zones, (id, zone, index) => {
    // 元の箱の元の位置に戻しただけなら、何もしない
    const from = props.zones.find((z) => z.items.includes(id))
    if (from?.key === zone && from.items.indexOf(id) === index) return
    props.onMove(id, zone, index)
  })
  const shown = d.shown()
  const inBars = new Set(props.bars?.flatMap((b) => b.zones) ?? [])
  const box = (z: ZoneDef<Z>, titleClass: string) => (
    <div key={z.key}>
      {props.header ? (
        props.header(z)
      ) : (
        <p className={titleClass}>
          {z.title}
          {z.note && <span className="ml-2 font-normal">{z.note}</span>}
        </p>
      )}
      <div
        ref={d.boxRef(z.key)}
        className={`min-h-[44px] flex flex-col gap-1 p-1 rounded-lg border-2 border-dashed transition-colors ${
          d.drag?.zone === z.key ? 'border-c-accent bg-[var(--c-accent-wash)]' : 'border-c-border'
        }`}
      >
        {z.items.length === 0 && <p className="py-2 text-center text-xs text-c-text-muted">{props.emptyText?.(z) ?? `ここに動かすと、${z.title}に置きます`}</p>}
        {z.items.map((id) => (
          <div key={id} {...d.rowProps(id)}>
            {props.render(id, d.handleFor(id), d.drag?.id === id)}
          </div>
        ))}
      </div>
    </div>
  )
  return (
    <div className="flex flex-col gap-4">
      {props.bars?.map((bar) => (
        <div key={bar.title}>
          <p className="mb-1.5 text-xs font-bold text-c-text-muted">{bar.title}</p>
          <div className="flex flex-col gap-1.5 p-2 rounded-xl bg-panel-thread-header border border-c-border">
            {bar.zones.map((key, i) => (
              <Fragment key={key}>
                {/* 帯の真ん中にあるもの(スレタイなど)。上の箱はこれより左、下の箱は右に並ぶ */}
                {i > 0 && bar.between && (
                  <div className="flex items-center gap-2 px-1 text-[11px] text-c-text-muted select-none">
                    <span className="flex-1 border-t border-c-border" />
                    {bar.between}
                    <span className="flex-1 border-t border-c-border" />
                  </div>
                )}
                {box(shown.find((z) => z.key === key)!, 'mb-1 text-[11px] text-c-text-muted')}
              </Fragment>
            ))}
          </div>
        </div>
      ))}
      {shown.filter((z) => !inBars.has(z.key)).map((z) => box(z, 'mb-1.5 text-xs font-bold text-c-text-muted'))}
    </div>
  )
}
