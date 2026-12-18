// AI NG の LLM での判定の返事の読み方(hooks/useAiNg の parseLlmHits)
import { describe, expect, it } from 'vitest'
import { parseLlmHits } from '../src/hooks/useAiNg'

describe('AI NG(LLM)の返事', () => {
  it('JSON の前後に文があっても読む。番号でない当たりは捨てる', () => {
    const m = parseLlmHits('はい。\n{"results":[{"id":1,"hits":[2]},{"id":2,"hits":[]},{"id":"3","hits":["1","x"]}]}\n以上')
    expect(m.get(1)).toEqual([2])
    expect(m.get(2)).toEqual([])
    expect(m.get(3)).toEqual([1])
  })
  it('読めない返事は空(決めずに残す)', () => {
    expect(parseLlmHits('ごめんなさい').size).toBe(0)
    expect(parseLlmHits('{"results": [').size).toBe(0)
  })
})
