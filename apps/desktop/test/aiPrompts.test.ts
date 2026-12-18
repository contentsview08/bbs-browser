// 「AI に聞く」のひな形の差し込み(utils/aiPrompts)
import { describe, expect, it } from 'vitest'
import type { Post } from '@bbs-browser/connectors'
import { anchorsIn, fillPrompt } from '../src/utils/aiPrompts'

const post = (no: number, body: string, id = 'abc'): Post => ({ no, name: '名無し', mail: '', date: 'd', id, body }) as Post

describe('AI に聞く の差し込み', () => {
  it('アンカーを読む(範囲は 20 まで)', () => {
    expect(anchorsIn('>>3 ＞＞5 >>10-12')).toEqual([3, 5, 10, 11, 12])
    expect(anchorsIn('>>1-999').length).toBe(21)
  })
  it('レス・同じ ID・つながりを囲みに入れて埋める', () => {
    const posts = [post(1, 'スレ立て', 'a'), post(2, '>>1 それな', 'b'), post(3, 'ほか', 'a'), post(4, '>>2 ちがう', 'c')]
    const t = fillPrompt('{{スレタイ}}|{{レス}}|{{同じIDのレス}}|{{つながり}}', { posts, target: posts[1], title: 'T', board: 'B' })
    const [title, one, same, linked] = t.split('|')
    expect(title).toBe('T')
    expect(one).toContain('<レス>')
    expect(one).toContain('2 名無し d ID:b\n>>1 それな')
    expect(same).not.toContain('ほか')
    // 2 が指す 1 と、2 を指す 4
    expect(linked).toContain('スレ立て')
    expect(linked).toContain('ちがう')
    expect(linked).not.toContain('ほか')
  })
})
