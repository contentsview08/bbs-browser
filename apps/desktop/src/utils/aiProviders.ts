// AI の接続先(bbs-suite の docs/ai.md)。OpenAI 互換の口と Anthropic の口で話す。
// 既定は「このパソコンの LLM」(Ollama)。外部は、利用者が自分の鍵を入れたときだけ使う(鍵は Rust が OS の鍵の保管に置く。src-tauri/src/ai.rs)。
// 無料枠などの条件はサービスの側でよく変わるので、説明はおおまかにとどめ、鍵の取り方のページへ案内する

export type AiApi = 'openai' | 'anthropic'

export interface AiProvider {
  /** 設定と鍵の名前に使う印(英小文字・数字・-) */
  id: string
  name: string
  api: AiApi
  /** 送り先(OpenAI 互換なら /chat/completions の手前まで)。custom は設定の aiCustomUrl */
  baseUrl: string
  /** このパソコンの中で動くもの(鍵が要らない) */
  local?: boolean
  /** 鍵が要る */
  needsKey: boolean
  /** 鍵を取るページ */
  keyPage?: string
  /** 選んだときに添える説明 */
  note: string
}

export const AI_PROVIDERS: AiProvider[] = [
  {
    id: 'ollama',
    name: 'Ollama(このパソコン)',
    api: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    local: true,
    needsKey: false,
    note: 'このパソコンで動く LLM。外に何も送りません。ollama.com から入れて、モデルを取ってから使います',
  },
  {
    id: 'lmstudio',
    name: 'LM Studio(このパソコン)',
    api: 'openai',
    baseUrl: 'http://localhost:1234/v1',
    local: true,
    needsKey: false,
    note: 'このパソコンで動く LLM。LM Studio で「Local Server」を始めてから使います',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    api: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    needsKey: true,
    keyPage: 'https://aistudio.google.com/apikey',
    note: '無料枠があります(回数の上限あり。無料枠では送った中身がサービスの改善に使われることがあります。条件は Google のページで確かめてください)',
  },
  {
    id: 'groq',
    name: 'Groq',
    api: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    needsKey: true,
    keyPage: 'https://console.groq.com/keys',
    note: '返事が速いサービス。無料枠があります(回数の上限あり)',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    api: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    needsKey: true,
    keyPage: 'https://openrouter.ai/keys',
    note: 'いろいろな会社のモデルを 1 つの鍵で使えます。無料で使えるモデルもあります(名前の末尾が :free)',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    api: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    needsKey: true,
    keyPage: 'https://platform.openai.com/api-keys',
    note: '使った分だけ払います',
  },
  {
    id: 'anthropic',
    name: 'Anthropic(Claude)',
    api: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    needsKey: true,
    keyPage: 'https://console.anthropic.com/settings/keys',
    note: '使った分だけ払います',
  },
  {
    id: 'custom',
    name: 'そのほか(OpenAI 互換)',
    api: 'openai',
    baseUrl: '',
    needsKey: false,
    note: 'OpenAI 互換の口を持つものなら使えます。送り先は https か、このパソコンの中(localhost)の http',
  },
]

export const DEFAULT_AI_PROVIDER = 'ollama'

/** 設定の印からサービス(知らない印なら既定) */
export function aiProviderOf(id: string | undefined): AiProvider {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS.find((p) => p.id === DEFAULT_AI_PROVIDER)!
}

/** 本人の PC(GTX 1650・4GB)くらいで動く、手元の LLM のおすすめ(4bit に縮めた 3〜4B) */
export const LOCAL_MODEL_HINT = 'qwen2.5:3b'
