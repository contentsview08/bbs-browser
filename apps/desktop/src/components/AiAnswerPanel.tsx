// 「AI に聞く」の答えの窓(utils/aiPrompts・host/ai)。開くとすぐ問い合わせ、待つ間は経過の秒数と「やめる」を出す。
// 答えは選んでコピーでき、ひな形によっては書き込み欄に入れられる(送るのは本人)。送った文も開いて見られる
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { aiChat, type AiTarget } from '../host/ai'
import { AI_SYSTEM } from '../utils/aiPrompts'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBackdropClose } from '../hooks/useDialogClose'
import { BTN_PRIMARY, BTN_SECONDARY } from './DialogParts'

type State = { kind: 'running'; startedAt: number } | { kind: 'done'; text: string; ms: number } | { kind: 'error'; message: string }

export default function AiAnswerPanel(props: {
  /** ひな形の名前 */
  name: string
  /** 差し込み口を埋めた文 */
  prompt: string
  target: AiTarget
  onClose: () => void
  /** 答えを書き込み欄に入れる(入れられるひな形・書き込めるスレのときだけ) */
  onInsert?: (text: string) => void
  onOpenSettings: () => void
}) {
  const [state, setState] = useState<State>({ kind: 'running', startedAt: Date.now() })
  const [now, setNow] = useState(Date.now())
  const [showPrompt, setShowPrompt] = useState(false)
  const [copied, setCopied] = useState(false)
  /** 問い合わせの通し番号(やめた・やり直した古い返事を捨てる) */
  const seq = useRef(0)
  const boxRef = useRef<HTMLDivElement>(null)
  useFocusTrap(boxRef, props.onClose)
  const backdrop = useBackdropClose(props.onClose)

  const ask = () => {
    const my = ++seq.current
    const startedAt = Date.now()
    setState({ kind: 'running', startedAt })
    aiChat(props.target, { system: AI_SYSTEM, messages: [{ role: 'user', content: props.prompt }], maxTokens: 1500, temperature: 0.3 }).then(
      (text) => my === seq.current && setState({ kind: 'done', text: text.trim(), ms: Date.now() - startedAt }),
      (e: unknown) => my === seq.current && setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) }),
    )
  }
  useEffect(() => {
    ask()
    return () => {
      // 閉じたら、遅れて届いた返事は捨てる
      seq.current++
    }
  }, [])
  // 待っている間は経過の秒数を出す(固まったように見えないように)
  useEffect(() => {
    if (state.kind !== 'running') return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [state.kind])

  const modelLabel = `${props.target.provider.name}・${props.target.model || 'モデル未選択'}`
  return createPortal(
    <div className="fixed inset-0 z-[9800] bg-black/30 flex items-center justify-center p-6" {...backdrop}>
      <div
        ref={boxRef}
        className="w-full max-w-2xl max-h-[80vh] flex flex-col bg-c-surface border border-c-border rounded-2xl shadow-2xl rise-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 pl-4 pr-2 h-12 border-b border-c-border">
          <span className="material-symbols-outlined text-xl text-c-accent">smart_toy</span>
          <span className="flex-1 min-w-0 truncate text-sm font-bold text-c-text-strong">{props.name}</span>
          <span className="max-w-[45%] truncate text-[11px] text-c-text-muted" title={modelLabel}>
            {modelLabel}
          </span>
          <button type="button" onClick={props.onClose} className="w-9 h-9 flex items-center justify-center rounded-full text-c-text-muted hover:text-c-text-strong hover:bg-c-surface2" title="閉じる (Esc)">
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 py-4">
          {state.kind === 'running' && (
            <div className="py-8 flex flex-col items-center gap-3 text-c-text-muted">
              <span className="material-symbols-outlined text-4xl animate-pulse text-c-accent">smart_toy</span>
              <p className="text-sm tabular-nums">考えています… {Math.max(0, Math.floor((now - state.startedAt) / 1000))} 秒</p>
              <p className="text-[11px]">このパソコンの LLM は、最初の 1 回はモデルを読み込むので時間がかかります</p>
              <button type="button" className={BTN_SECONDARY} onClick={props.onClose}>
                やめる
              </button>
            </div>
          )}
          {state.kind === 'done' && <div className="text-[15px] leading-relaxed text-c-text-strong whitespace-pre-wrap break-words select-text">{state.text || '(空の返事でした)'}</div>}
          {state.kind === 'error' && (
            <div className="py-6 flex flex-col items-center gap-3 text-center">
              <span className="material-symbols-outlined text-4xl text-c-error">error</span>
              <p className="text-sm text-c-text-strong">{state.message}</p>
              <button type="button" className="text-sm text-c-link hover:underline" onClick={props.onOpenSettings}>
                設定 → AI を開く
              </button>
            </div>
          )}
          {showPrompt && (
            <pre className="mt-4 p-3 rounded-lg bg-c-surface2 text-[11px] text-c-text-body whitespace-pre-wrap break-words max-h-60 overflow-y-auto custom-scrollbar">{props.prompt}</pre>
          )}
        </div>
        <div className="flex items-center gap-2 px-4 py-2.5 border-t border-c-border">
          <button type="button" className="text-xs text-c-text-muted hover:text-c-text-strong" onClick={() => setShowPrompt((v) => !v)}>
            {showPrompt ? '送った文を隠す' : '送った文を見る'}
          </button>
          {state.kind === 'done' && <span className="text-[11px] text-c-text-muted tabular-nums">{(state.ms / 1000).toFixed(1)} 秒</span>}
          <span className="flex-1" />
          {state.kind !== 'running' && (
            <button type="button" className={BTN_SECONDARY} onClick={ask}>
              もう一度
            </button>
          )}
          {state.kind === 'done' && state.text && (
            <button
              type="button"
              className={BTN_SECONDARY}
              onClick={() => {
                void navigator.clipboard.writeText(state.text)
                setCopied(true)
              }}
            >
              {copied ? 'コピーしました' : 'コピー'}
            </button>
          )}
          {state.kind === 'done' && state.text && props.onInsert && (
            <button
              type="button"
              className={BTN_PRIMARY}
              onClick={() => {
                props.onInsert!(state.text)
                props.onClose()
              }}
            >
              書き込み欄に入れる
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
