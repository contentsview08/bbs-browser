// 設定 → AI(bbs-suite の docs/ai.md)。AI の接続先を決める: このパソコンの LLM(Ollama・LM Studio)か、外部のサービス(鍵を入れる)。
// 鍵は Rust が OS の鍵の保管に置く(画面には「あるか」だけ)。モデルは接続先から一覧を取って選ぶか、名前を打つ
import { useEffect, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { AI_PROVIDERS, LOCAL_MODEL_HINT, aiProviderOf } from '../../utils/aiProviders'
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
      <Section title="AI の接続" note="AI の NG・見た目のおまかせなどで使う AI を決めます。初めは、このパソコンで動く LLM(外に何も送りません)。外部のサービスは、自分の鍵を入れたときだけ使います">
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
    </>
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
