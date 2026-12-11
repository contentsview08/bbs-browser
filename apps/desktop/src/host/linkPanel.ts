// リンクのパネル(設定「リンクをアプリの中で開く」): 外のページを、画像ビューアーのように主の窓の上に重ねた枠のない小さな窓で開く(Rust の link_panel.rs)。
// 枠の暗がり・上の帯は components/LinkPanelFrame が描き、その内側の位置と大きさ(CSS の px)をここから渡す
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

export interface PanelRect {
  x: number
  y: number
  w: number
  h: number
}

/** 開く・閉じるの通し番号(閉じるは、そのあとに開き直されていれば効かない。開く → 閉じる → 開く が入れ違っても窓が消えないように) */
let seq = 0
/** 単調に増える番号(時刻を元にする。画面を作り直しても若返らない) */
export const nextPanelId = () => {
  seq = Math.max(seq + 1, Date.now())
  return seq
}
/** capture: 検索の窓として開く(元のサイトの外へ移ろうとしたら止め、onLinkPanelLeave で知らせる) */
export const openLinkPanel = (url: string, rect: PanelRect, id: number, capture = false) => invoke<void>('open_link_panel', { url, rect, id, capture })
/** 検索の窓で、元のサイトの外へのリンクが押された(Rust の link_panel::LEAVE_EVENT)。やめるときは返り値を呼ぶ */
export const onLinkPanelLeave = (cb: (url: string) => void) => listen<string>('link-panel-leave', (e) => cb(e.payload))
export const moveLinkPanel = (rect: PanelRect) => invoke<void>('move_link_panel', { rect })
export const closeLinkPanel = (id: number) => invoke<void>('close_link_panel', { id })
export const linkPanelUrl = () => invoke<string | null>('link_panel_url')
