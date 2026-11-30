// 背景画像。選んだ画像をアプリのデータフォルダにコピーし(Rust 側の set_background_image)、アセットとして読む

import { convertFileSrc, invoke } from '@tauri-apps/api/core'

/** 選んだ画像をコピーして、そのパスを返す(設定にはこのパスを保存する) */
export function importBackgroundImage(source: string, /** 板ごとの画像なら、その板の鍵(全体の画像と別のファイルに置く) */ key?: string): Promise<string> {
  return invoke<string>('set_background_image', { source, key: key ?? null })
}

/** 板ごとの背景画像のファイルの鍵(板の URL から) */
export function backgroundKeyOf(boardUrl: string): string {
  let h = 0
  for (const ch of boardUrl) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h.toString(16)
}

/** 設定に残っているパスを、いまの置き場のものに読み替える(置き場が変わると、前のパスのままでは読めない) */
export function currentBackgroundImage(saved: string): Promise<string> {
  return invoke<string>('current_background_image', { saved })
}

/** 画面から読むための URL */
export function backgroundImageUrl(path: string): string {
  return convertFileSrc(path)
}
