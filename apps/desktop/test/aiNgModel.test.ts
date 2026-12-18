// AI NG の判定(hooks/useAiNg.ts)の流れ。AI への問い合わせとウィンドウ間のやりとりは偽物に差し替える
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cross = vi.hoisted(() => ({
  toolKind: undefined as 'settings' | undefined,
  broadcast: vi.fn(async (_event: string, _payload: unknown) => {}),
  callMain: vi.fn(async (_kind: string, _payload?: unknown): Promise<unknown> => undefined),
  listeners: new Map<string, (payload: unknown) => void>(),
}))
vi.mock('../src/host/crossWindow', () => ({
  toolKindOfThisWindow: () => cross.toolKind,
  broadcast: cross.broadcast,
  callMain: cross.callMain,
  onBroadcast: async (event: string, cb: (payload: unknown) => void) => {
    cross.listeners.set(event, cb)
    return () => {}
  },
}))
const ai = vi.hoisted(() => ({ aiChat: vi.fn(), sent: [] as string[] }))
vi.mock('../src/host/ai', () => ({ aiChat: ai.aiChat }))

async function load() {
  vi.resetModules()
  return import('../src/hooks/useAiNg')
}

const rule = { id: 'r', name: '煽り', prompt: '他人を煽っている', threshold: 0.9, show: 'fold' as const, enabled: true }
const config = { target: { provider: { id: 'ollama' }, baseUrl: 'http://localhost:11434/v1', model: 'm' } as never, rules: [rule], overrides: {} }

beforeEach(() => {
  cross.toolKind = undefined
  cross.broadcast.mockClear()
  cross.callMain.mockReset()
  cross.listeners.clear()
  ai.sent = []
  // 1 件目は当たり、ほかは当たらない
  ai.aiChat.mockReset().mockImplementation(async (_t: unknown, o: { messages: { content: string }[] }) => {
    ai.sent.push(o.messages[0].content)
    return '{"results":[{"id":1,"hits":[1]}]}'
  })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('試す(testScore)', () => {
  it('条件と例を添えて聞き、当たりは 0.99 で返る', async () => {
    const m = await load()
    m.configureAiNgEngine({ ...config, overrides: { r: { hit: [], miss: [], examples: [{ text: 'ざまあｗ', hit: true }] } } })
    m.startAiModel()
    await expect(m.testScore('お前ほんと情弱だな', rule.prompt)).resolves.toBe(0.99)
    expect(ai.sent[0]).toContain('1. 煽り: 他人を煽っている(厳しさ: はっきり当たるものだけ)')
    expect(ai.sent[0]).toContain('当たる例: 「ざまあｗ」')
    expect(ai.sent[0]).toContain('<書き込み id="1">お前ほんと情弱だな</書き込み>')
  })
  it('アンカーと URL だけの文は、待たせずに断る', async () => {
    const m = await load()
    m.configureAiNgEngine(config)
    m.startAiModel()
    await expect(m.testScore('>>1 https://example.com/', rule.prompt)).rejects.toThrow('判定できる文がありません')
    expect(ai.aiChat).not.toHaveBeenCalled()
  })
  it('止まっているときは断る', async () => {
    const m = await load()
    m.configureAiNgEngine(config)
    await expect(m.testScore('ばか', rule.prompt)).rejects.toThrow('AI NG がオフ')
  })
  it('問い合わせに失敗したら止まり、接続先を入れ直すと動き直す', async () => {
    const m = await load()
    ai.aiChat.mockRejectedValueOnce(new Error('つながりません'))
    m.configureAiNgEngine(config)
    m.startAiModel()
    await expect(m.testScore('ばか', rule.prompt)).rejects.toThrow('つながりません')
    expect(m.aiModelStatus()).toEqual({ kind: 'error', message: 'つながりません' })
    m.configureAiNgEngine(config)
    expect(m.aiModelStatus().kind).toBe('ready')
    await expect(m.testScore('ばか', rule.prompt)).resolves.toBe(0.99)
  })
})

describe('設定ウィンドウ', () => {
  it('メインは状態を知らせる', async () => {
    const m = await load()
    m.configureAiNgEngine(config)
    m.startAiModel()
    expect(cross.broadcast).toHaveBeenCalledWith('ai-model-status', { kind: 'ready' })
  })
  it('試すはメインに頼み、自分では問い合わせない', async () => {
    cross.toolKind = 'settings'
    cross.callMain.mockResolvedValue(0.01)
    const m = await load()
    await expect(m.testScore('こんにちは', rule.prompt)).resolves.toBe(0.01)
    expect(cross.callMain).toHaveBeenCalledWith('aiTestScore', { text: 'こんにちは', prompt: rule.prompt })
    expect(ai.aiChat).not.toHaveBeenCalled()
  })
})
