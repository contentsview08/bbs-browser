// 設定 → AI(bbs-suite の docs/ai.md)。AI の接続先を決める: このパソコンの LLM(Ollama・LM Studio)か、外部のサービス(鍵を入れる)。
// 鍵は Rust が OS の鍵の保管に置く(画面には「あるか」だけ)。モデルは接続先から一覧を取って選ぶか、名前を打つ
import { useEffect, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { AI_PROVIDERS, LOCAL_MODEL_HINT, aiProviderOf } from '../../utils/aiProviders'
import { AI_SLOTS, DEFAULT_AI_PROMPTS, type AiPrompt } from '../../utils/aiPrompts'
import { aiChat, aiKeyClear, aiKeyExists, aiKeySave, aiModels, aiTargetOf } from '../../host/ai'
import { BTN_PRIMARY, BTN_SECONDARY, INPUT } from '../DialogParts'
import { TextSetting } from '../SettingParts'
import { type SettingsProps, Section } from './common'

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function AiTab({ settings: s, update }: Pick<SettingsProps, 'settings' | 'update'>) {
  const provider = aiProviderOf(s.aiProvider)
  const target = aiTargetOf(s)
  const [hasKey, setHasKey] = useState<boolean>()
  const [keyDraft, setKeyDraft] = useState('')
  const [keyError, setKeyError] = useState<string>()
  const [models, setModels] = useState<{ list?: string[]; error?: string; loading?: boolean }>({})
  const [test, setTest] = useState<{ running?: boolean; startedAt?: number; ok?: boolean; text?: string; ms?: number }>({})
  // 試している間は経過の秒数を出す(手元の LLM の最初の 1 回は、モデルを読み込むので長い)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!test.running) return
    const t = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(t)
  }, [test.running])

  const usesKey = provider.needsKey || provider.id === 'custom'
  // 接続先を変えたら、鍵があるかを見直し、モデルの一覧を取り直す
  useEffect(() => {
    setKeyDraft('')
    setKeyError(undefined)
    setTest({})
    setHasKey(undefined)
    if (!usesKey) return void loadModels()
    // 鍵の要るものは、鍵があるときだけ一覧を取る(ないまま取ると「鍵が違う」と出て紛らわしい)
    aiKeyExists(provider.id).then(
      (has) => {
        setHasKey(has)
        if (has || !provider.needsKey) void loadModels()
        else setModels({})
      },
      (e: unknown) => setKeyError(keyStoreError(e)),
    )
  }, [provider.id, s.aiCustomUrl])

  const loadModels = async () => {
    if (!target.baseUrl) return setModels({})
    setModels({ loading: true })
    try {
      setModels({ list: await aiModels(aiTargetOf(s)) })
    } catch (e) {
      setModels({ error: errorText(e) })
    }
  }
  const setModel = (m: string) => update('aiModels', { ...s.aiModels, [provider.id]: m })
  const saveKey = async () => {
    setKeyError(undefined)
    try {
      await aiKeySave(provider.id, keyDraft)
      setKeyDraft('')
      setHasKey(!!keyDraft.trim())
      void loadModels()
    } catch (e) {
      setKeyError(keyStoreError(e))
    }
  }
  const clearKey = async () => {
    try {
      await aiKeyClear(provider.id)
      setHasKey(false)
    } catch (e) {
      setKeyError(keyStoreError(e))
    }
  }
  const runTest = async () => {
    const startedAt = Date.now()
    setTest({ running: true, startedAt })
    setNow(startedAt)
    const started = performance.now()
    try {
      const text = await aiChat(target, { messages: [{ role: 'user', content: '動作の確かめです。「つながりました」とだけ日本語で返してください。' }], maxTokens: 64, temperature: 0 })
      setTest({ ok: true, text: text.trim() || '(空の返事)', ms: Math.round(performance.now() - started) })
    } catch (e) {
      setTest({ ok: false, text: errorText(e) })
    }
  }

  const local = AI_PROVIDERS.filter((p) => p.local)
  const remote = AI_PROVIDERS.filter((p) => !p.local)
  return (
    <>
      <Section title="AI の接続" note="AI に聞く・AI の NG などで使う AI を決めます。初めは、このパソコンで動く LLM(外に何も送りません)。外部のサービスは、自分の鍵を入れたときだけ使います">
        <label className="block">
          <span className="block text-xs text-c-text-muted mb-1">接続先</span>
          <select value={provider.id} onChange={(e) => update('aiProvider', e.target.value)} className={`${INPUT} w-full max-w-md`}>
            <optgroup label="このパソコン">
              {local.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="外部のサービス(鍵が要る)">
              {remote.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <p className="mt-1.5 text-xs text-c-text-muted">{provider.note}</p>

        {provider.id === 'custom' && (
          <label className="block mt-3">
            <span className="block text-xs text-c-text-muted mb-1">送り先(/chat/completions の手前まで。例: https://example.com/v1)</span>
            <TextSetting value={s.aiCustomUrl} placeholder="https://…/v1" mono trim onChange={(v) => update('aiCustomUrl', v)} className="w-full max-w-md" />
          </label>
        )}

        {usesKey && (
          <div className="mt-3">
            <span className="block text-xs text-c-text-muted mb-1">
              鍵{provider.id === 'custom' && '(要るときだけ)'}:{' '}
              {hasKey === undefined ? '…' : hasKey ? <span className="text-c-text-strong">保存してあります</span> : 'まだありません'}
            </span>
            <div className="flex items-center gap-2 max-w-md">
              <input
                type="password"
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder={hasKey ? '入れ替えるときだけ打つ' : '鍵を貼る'}
                autoComplete="off"
                spellCheck={false}
                className={`${INPUT} flex-1 min-w-0 font-mono`}
              />
              <button type="button" className={BTN_PRIMARY} disabled={!keyDraft.trim()} onClick={() => void saveKey()}>
                保存
              </button>
              {hasKey && (
                <button type="button" className={BTN_SECONDARY} onClick={() => void clearKey()}>
                  消す
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-c-text-muted">
              鍵は Windows の資格情報(Linux は Secret Service)に置き、アプリの画面・バックアップ・同期には入れません。
              {provider.keyPage && (
                <button type="button" className="ml-1 text-c-link hover:underline" onClick={() => void openUrl(provider.keyPage!)}>
                  鍵を取るページ
                </button>
              )}
            </p>
            {keyError && <p className="mt-1 text-xs text-c-error">{keyError}</p>}
          </div>
        )}

        <div className="mt-3">
          <span className="block text-xs text-c-text-muted mb-1">モデル</span>
          <div className="flex items-center gap-2 max-w-md">
            {models.list && models.list.length > 0 ? (
              <select value={target.model} onChange={(e) => setModel(e.target.value)} className={`${INPUT} flex-1 min-w-0`}>
                {!models.list.includes(target.model) && <option value={target.model}>{target.model || '選んでください'}</option>}
                {models.list.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <TextSetting value={target.model} placeholder={provider.id === 'ollama' ? LOCAL_MODEL_HINT : 'モデルの名前'} mono trim onChange={setModel} className="flex-1 min-w-0" />
            )}
            <button type="button" className={BTN_SECONDARY} disabled={models.loading} onClick={() => void loadModels()} title="接続先からモデルの一覧を取り直す">
              {models.loading ? '取っています…' : '一覧を取る'}
            </button>
          </div>
          {models.error && <p className="mt-1 text-xs text-c-error">{models.error}</p>}
          {provider.id === 'ollama' && (models.error || models.list?.length === 0) && <OllamaHelp />}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button type="button" className={BTN_PRIMARY} disabled={test.running || !target.model} onClick={() => void runTest()}>
            {test.running ? `聞いています… ${Math.max(0, Math.floor((now - (test.startedAt ?? now)) / 1000))} 秒` : 'つながるか試す'}
          </button>
          {test.text !== undefined && !test.running && (
            <span className={`text-sm ${test.ok ? 'text-c-text-strong' : 'text-c-error'}`}>
              {test.ok ? `返事: ${test.text}(${(test.ms! / 1000).toFixed(1)} 秒)` : test.text}
            </span>
          )}
        </div>
      </Section>
      <PromptsSection prompts={s.aiPrompts} onChange={(v) => update('aiPrompts', v)} />
    </>
  )
}

/**
 * 「AI に聞く」のひな形(レスの ⋯ のメニュー → AI に聞く に並ぶ)。名前・文・答えを書き込み欄に入れられるか。
 * 文は差し込み口(AI_SLOTS)を埋めて送る。並びはここの順
 */
function PromptsSection(props: { prompts: AiPrompt[]; onChange: (v: AiPrompt[]) => void }) {
  const { prompts, onChange } = props
  const [open, setOpen] = useState<string>()
  const patch = (id: string, p: Partial<AiPrompt>) => onChange(prompts.map((x) => (x.id === id ? { ...x, ...p } : x)))
  const move = (i: number, d: -1 | 1) => {
    const j = i + d
    if (j < 0 || j >= prompts.length) return
    const next = [...prompts]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <Section title="AI に聞く のひな形" note="レスの ⋯(右クリック)→ AI に聞く に並びます。文の中の差し込み口は、選んだレスなどで埋めて送ります">
      <div className="space-y-1.5">
        {prompts.map((p, i) => (
          <div key={p.id} className="rounded-[var(--card-radius)] border border-c-border">
            <div className="flex items-center gap-2 pl-3 pr-1 h-10">
              <button type="button" className="flex-1 min-w-0 flex items-center gap-2 text-left" onClick={() => setOpen((o) => (o === p.id ? undefined : p.id))}>
                <span className={`material-symbols-outlined text-base text-c-text-muted transition-transform ${open === p.id ? 'rotate-90' : ''}`}>chevron_right</span>
                <span className="truncate text-sm text-c-text-strong">{p.name || '(名前なし)'}</span>
                {p.toReply && <span className="flex-shrink-0 text-[10px] px-1.5 rounded bg-c-surface2 text-c-text-muted">書き込み欄へ</span>}
              </button>
              <button type="button" className="w-8 h-8 rounded text-c-text-muted hover:text-c-text-strong disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} title="上へ">
                <span className="material-symbols-outlined text-base">arrow_upward</span>
              </button>
              <button type="button" className="w-8 h-8 rounded text-c-text-muted hover:text-c-text-strong disabled:opacity-30" disabled={i === prompts.length - 1} onClick={() => move(i, 1)} title="下へ">
                <span className="material-symbols-outlined text-base">arrow_downward</span>
              </button>
              <button type="button" className="w-8 h-8 rounded text-c-text-muted hover:text-c-error" onClick={() => onChange(prompts.filter((x) => x.id !== p.id))} title="消す">
                <span className="material-symbols-outlined text-base">delete</span>
              </button>
            </div>
            {open === p.id && (
              <div className="px-3 pb-3 space-y-2">
                <TextSetting value={p.name} placeholder="名前(メニューに出る)" onChange={(v) => patch(p.id, { name: v })} className="w-full" />
                <PromptText value={p.prompt} onChange={(v) => patch(p.id, { prompt: v })} />
                <label className="flex items-center gap-2 text-xs text-c-text-body">
                  <input type="checkbox" checked={!!p.toReply} onChange={(e) => patch(p.id, { toReply: e.target.checked || undefined })} />
                  答えを書き込み欄に入れられるようにする(返信の下書きなど。送るのは自分)
                </label>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          className={BTN_SECONDARY}
          onClick={() => {
            const id = crypto.randomUUID()
            onChange([...prompts, { id, name: '新しいひな形', prompt: '次のレスについて、〇〇してください。\n\n{{レス}}' }])
            setOpen(id)
          }}
        >
          ひな形を足す
        </button>
        <button type="button" className="text-xs text-c-text-muted hover:text-c-text-strong" onClick={() => onChange(DEFAULT_AI_PROMPTS)}>
          はじめのひな形に戻す
        </button>
      </div>
      <div className="mt-3 text-[11px] text-c-text-muted">
        <p className="mb-1">差し込み口</p>
        <ul className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {AI_SLOTS.map((x) => (
            <li key={x.slot} className="contents">
              <code className="font-mono text-c-text-body">{x.slot}</code>
              <span>{x.note}</span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

/** ひな形の文(打ち終えて欄を抜けたら書く。1 文字ごとに設定を書かない) */
function PromptText(props: { value: string; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState(props.value)
  useEffect(() => setDraft(props.value), [props.value])
  return (
    <textarea
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== props.value && props.onChange(draft)}
      rows={6}
      spellCheck={false}
      className={`${INPUT} w-full !h-auto py-2 text-sm leading-relaxed font-mono resize-y`}
    />
  )
}

/** Ollama が見つからない・モデルがないときの案内 */
function OllamaHelp() {
  return (
    <div className="mt-2 p-3 rounded-[var(--card-radius)] bg-c-surface2 text-xs text-c-text-body space-y-1">
      <p className="font-bold text-c-text-strong">Ollama の始め方</p>
      <p>
        1.{' '}
        <button type="button" className="text-c-link hover:underline" onClick={() => void openUrl('https://ollama.com/download')}>
          ollama.com
        </button>{' '}
        から入れて、起動しておきます
      </p>
      <p>
        2. ターミナル(PowerShell)で <code className="font-mono px-1 rounded bg-c-surface">ollama pull {LOCAL_MODEL_HINT}</code> を打って、モデルを取ります
      </p>
      <p>3. 「一覧を取る」を押して、モデルを選びます</p>
      <p className="text-c-text-muted">GPU のメモリが 4GB くらいなら、3〜4B のモデル({LOCAL_MODEL_HINT} など)が目安です。大きいモデルは遅くなります</p>
    </div>
  )
}

/** 鍵の保管の失敗を分かる言葉に */
function keyStoreError(e: unknown): string {
  const m = errorText(e)
  if (m === 'key_store_unavailable') return 'この PC では鍵を保管できません(Windows の資格情報・Linux の Secret Service が使えるか確かめてください)'
  if (m === 'not_allowed') return 'この窓からは鍵を扱えません'
  return m
}
