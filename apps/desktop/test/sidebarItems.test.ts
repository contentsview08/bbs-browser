// 左のメニューの項目の並び(sidebarKeys)と、スレタイ検索の語(searchTerms・matchesTerms)
import { describe, expect, it } from 'vitest'
import { SIDEBAR_ITEMS, sidebarKeys, DEFAULT_SETTINGS } from '../src/ui/settings'
import { matchesTerms, searchTerms } from '../src/utils/searchTerms'

describe('左のメニューの項目', () => {
  it('保存した並びを先に、新しい項目は後ろに。知らない鍵は外す', () => {
    expect(sidebarKeys(['history', 'nanika', 'fav'])).toEqual(['history', 'fav', 'favboards', 'uploads', 'unread', 'search', 'url'])
    expect(sidebarKeys(undefined)).toEqual(SIDEBAR_ITEMS.map((i) => i.key))
  })
  it('既定: 全部の並びで、URL を開くは出さず(上にアドレス欄がある)、未読とスレ検索を下に固定', () => {
    expect(DEFAULT_SETTINGS.sidebarOrder).toEqual(SIDEBAR_ITEMS.map((i) => i.key))
    expect(DEFAULT_SETTINGS.sidebarHidden).toEqual(['url'])
    expect(DEFAULT_SETTINGS.sidebarPinned).toEqual(['unread', 'search'])
  })
})

describe('スレタイ検索の語', () => {
  it('空白で切り、全部を含むものが当たる(全角・大文字はならす)', () => {
    const terms = searchTerms(' ＡＩ　museとか ')
    expect(terms).toEqual(['ai', 'museとか'])
    expect(matchesTerms('【AI総合】museとかいうAI有能すぎるんやが', terms)).toBe(true)
    expect(matchesTerms('AIに奪われない仕事', terms)).toBe(false)
    expect(matchesTerms('なんでも', [])).toBe(true)
    expect(searchTerms('   ')).toEqual([])
  })
})

describe('左のメニューのフォルダ', () => {
  it('新しいフォルダはお気に入り板(かほかのフォルダ)の後ろに入り、消したフォルダは外れる', () => {
    expect(sidebarKeys(['history', 'favboards', 'fav'], ['a']).slice(0, 4)).toEqual(['history', 'favboards', 'folder:a', 'fav'])
    expect(sidebarKeys(['folder:a', 'history', 'favboards'], ['a', 'b']).slice(0, 4)).toEqual(['folder:a', 'folder:b', 'history', 'favboards'])
    expect(sidebarKeys(['folder:gone', 'favboards'], [])).not.toContain('folder:gone')
  })
})

describe('キー操作の「前回読んだところへ」の鍵', () => {
  it('保存してある unread は lastRead に読み替える(ジェスチャーの unread は未読を開くのまま)', async () => {
    const { migrateValues } = await import('../src/ui/settings')
    expect(migrateValues({ keymap: { unread: ['M'] } as never }).keymap).toEqual({ lastRead: ['M'] })
    expect(migrateValues({ keymap: { unread: ['M'], lastRead: ['N'] } as never }).keymap).toEqual({ lastRead: ['N'] })
  })
})
