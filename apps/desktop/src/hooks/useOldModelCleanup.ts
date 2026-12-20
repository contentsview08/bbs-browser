// 前の AI NG(2026-12-20 に消した)の判定モデルのファイル(Cache Storage の transformers-cache・約 355MB)を一度だけ消す。
// 消し終えてから印を書く(消す前にアプリを閉じた・消せなかったときは、次の起動でもう一度試す)
import { useEffect } from 'react'

const DONE_KEY = 'obb-old-ai-model-removed'

export function useOldModelCleanup() {
  useEffect(() => {
    try {
      if (localStorage.getItem(DONE_KEY)) return
    } catch {
      return
    }
    if (typeof caches === 'undefined') return
    caches.delete('transformers-cache').then(
      () => {
        try {
          localStorage.setItem(DONE_KEY, '1')
        } catch {
          // 書けなければ次の起動でもう一度(消すものがなければすぐ済む)
        }
      },
      () => undefined,
    )
  }, [])
}
