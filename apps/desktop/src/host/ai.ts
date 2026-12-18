// AI の接続(src-tauri/src/ai.rs)を呼ぶ。鍵は Rust の側にあり、ここには来ない
import { invoke } from '@tauri-apps/api/core'
import { aiProviderOf, type AiProvider } from '../utils/aiProviders'

export interface AiMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiTarget {
  provider: AiProvider
  /** 送り先(custom のときは設定の URL) */
  baseUrl: string
  model: string
}

/** 設定から、いまの接続先 */
export function aiTargetOf(s: { aiProvider: string; aiModels: Record<string, string>; aiCustomUrl: string }): AiTarget {
  const provider = aiProviderOf(s.aiProvider)
  return { provider, baseUrl: provider.id === 'custom' ? s.aiCustomUrl.trim() : provider.baseUrl, model: s.aiModels[provider.id] ?? '' }
}

/** AI に聞いて、答えの文を返す */
export async function aiChat(
  t: AiTarget,
  o: { system?: string; messages: AiMessage[]; maxTokens?: number; temperature?: number; json?: boolean },
): Promise<string> {
  if (!t.baseUrl) throw new Error('送り先の URL を決めてください')
  if (!t.model) throw new Error('モデルを選んでください')
  const r = await invoke<{ text: string }>('ai_chat', {
    req: {
      api: t.provider.api,
      baseUrl: t.baseUrl,
      model: t.model,
      keyId: t.provider.needsKey || t.provider.id === 'custom' ? t.provider.id : undefined,
      system: o.system,
      messages: o.messages,
      maxTokens: o.maxTokens,
      temperature: o.temperature,
      json: o.json,
    },
  })
  return r.text
}

/** 使えるモデルの名前(つながるかの確かめも兼ねる) */
export function aiModels(t: AiTarget): Promise<string[]> {
  return invoke<string[]>('ai_models', { api: t.provider.api, baseUrl: t.baseUrl, keyId: t.provider.needsKey || t.provider.id === 'custom' ? t.provider.id : undefined })
}

export const aiKeySave = (id: string, key: string) => invoke<void>('ai_key_save', { id, key })
export const aiKeyClear = (id: string) => invoke<void>('ai_key_clear', { id })
export const aiKeyExists = (id: string) => invoke<boolean>('ai_key_exists', { id })
