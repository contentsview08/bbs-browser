// 表示の確かめ(設定 → このアプリについて)で、メインの窓の実際の字の大きさを測る。
// 設定は別の窓で、基準の文字の大きさを当てていないので、そこで測っても崩れが見えない。設定の窓から頼み(broadcast)、メインの窓がここで測って返す

export interface ProbeRow {
  label: string
  /** 見つからなかったときは undefined */
  size?: string
  height?: number
  /** 先祖の zoom を掛け合わせたもの */
  zoom?: number
  family?: string
}

/** 先祖までの zoom を掛け合わせる(WebKit と Chromium で zoom の扱いが違うことがあるので、出して比べる) */
function zoomChain(el: Element): number {
  let z = 1
  for (let e: Element | null = el; e; e = e.parentElement) {
    const v = parseFloat(getComputedStyle(e).zoom || '1')
    if (Number.isFinite(v) && v > 0) z *= v
  }
  return Math.round(z * 1000) / 1000
}

function probe(label: string, selector: string): ProbeRow {
  const el = document.querySelector(selector)
  if (!el) return { label }
  const cs = getComputedStyle(el)
  return {
    label,
    size: cs.fontSize,
    height: Math.round(el.getBoundingClientRect().height * 10) / 10,
    zoom: zoomChain(el),
    family: cs.fontFamily.split(',')[0],
  }
}

/** メインの窓の値を測る */
export function measureMainWindow(fontPx?: number): { root: string; dpr: number; size: string; rows: ProbeRow[]; inline: string; fontPx?: number; medium: string } {
  // 何も指定しないときの既定の文字の大きさ(WebView の既定。Linux の WebKitGTK はシステムの書体の大きさを使うことがある)
  const sample = document.createElement('span')
  sample.style.cssText = 'position:absolute;visibility:hidden;font-size:medium'
  document.body.appendChild(sample)
  const medium = getComputedStyle(sample).fontSize
  sample.remove()
  return {
    /** アプリが <html> に入れた基準の文字(ui/settings.ts の apply) */
    inline: document.documentElement.style.fontSize || '(入っていない)',
    fontPx,
    medium,
    root: getComputedStyle(document.documentElement).fontSize,
    dpr: window.devicePixelRatio,
    size: `${window.innerWidth} × ${window.innerHeight}`,
    rows: [
      probe('左のメニューの大項目(15px)', '[data-diag="nav-label"]'),
      probe('左のメニューの板名(text-sm)', '[data-diag="board-name"]'),
      probe('スレ一覧のスレタイ', '.thread-row-title'),
      probe('本文の地の文字(body)', 'body'),
    ],
  }
}

export const PROBE_REQUEST = 'display-probe-request'
export const PROBE_RESULT = 'display-probe-result'
