// スレ表示とスレ一覧の操作ボタンを、どこに置くか。設定で変えられる。
// どのボタンも、いつも右端の ︙ の中には出る。ヘッダーかフッターに置いたものだけ、帯にも並ぶ。
// スマホでは画面の幅が狭いので、ヘッダーとフッターの両方を使う。置き場所は PC とは別に持ち、既定も別(mobile)。
// スマホだけの操作(一覧に戻る・書き込む・引き出しを開くなど)もある(mobileOnly)
// スレ表示では、本文の上に浮かせるボタン(四隅・上下の真ん中。fab…)にも置ける。一番下へ(bottom)の既定は右下。
// 四隅は 1 か所ずつで、入れた順に隅から画面の真ん中へ向かって縦に積む(下の隅は上へ、上の隅は下へ)。
// 先頭へ・一番下へは、浮かせたときだけ、もう先頭・一番下にいるあいだ隠す(fabShown)

/** 浮かせるボタンの置き場所(スレ表示だけ)。四隅・上下の真ん中(真ん中は PC だけ) */
export type FabSlot = 'fabTopLeft' | 'fabTopCenter' | 'fabTopRight' | 'fabBottomLeft' | 'fabBottomCenter' | 'fabBottomRight'
/** 置き場所。headerStart・footerStart は帯の左端(題の左)、header・footer は右端。fab… は本文の上に浮かせるボタン */
export type Placement = 'headerStart' | 'header' | 'footerStart' | 'footer' | 'menu' | FabSlot
/** 浮かせるボタンの置き場所の名前。desktopOnly はスマホでは選べない(幅が狭く、真ん中は新着の札などと重なる) */
export const FAB_SLOTS: { key: FabSlot; name: string; desktopOnly?: boolean }[] = [
  { key: 'fabTopLeft', name: '左上' },
  { key: 'fabTopCenter', name: '上中央', desktopOnly: true },
  { key: 'fabTopRight', name: '右上' },
  { key: 'fabBottomLeft', name: '左下' },
  { key: 'fabBottomCenter', name: '下中央', desktopOnly: true },
  { key: 'fabBottomRight', name: '右下' },
]
export const PLACEMENTS: { key: Placement; name: string }[] = [
  { key: 'headerStart', name: 'ヘッダーの左' },
  { key: 'header', name: 'ヘッダーの右' },
  { key: 'footerStart', name: 'フッターの左' },
  { key: 'footer', name: 'フッターの右' },
  ...FAB_SLOTS,
  { key: 'menu', name: '︙ の中だけ' },
]
/** 帯(ヘッダーかフッター)に出ているか */
export const inBar = (p: Placement, bar: 'header' | 'footer') => p === bar || p === `${bar}Start`
/** 浮かせるボタンか */
export const isFab = (p: Placement | undefined): p is FabSlot => !!p && p.startsWith('fab')
/** その画面で使える浮かせるボタンの置き場所(スレ表示だけ。スマホは真ん中なし) */
export function fabSlotsFor(area: BarArea, mobile: boolean): FabSlot[] {
  return area === 'thread' ? FAB_SLOTS.filter((f) => !(mobile && f.desktopOnly)).map((f) => f.key) : []
}

export type BarArea = 'thread' | 'list'

export interface BarActionDef {
  id: string
  name: string
  icon: string
  /** 既定の置き場所 */
  placement: Placement
  /** スマホでの既定の置き場所(なければ placement) */
  mobile?: Placement
  /** スマホだけの操作 */
  mobileOnly?: boolean
  /** PC だけの操作(書き込み欄の位置など) */
  desktopOnly?: boolean
  /** PC の ︙ にも、︙ の中に置いたときしか出さない(先頭へ・一番下へ。浮かせたり帯に置いたりして使う操作) */
  menuOnlyWhenPlaced?: boolean
}

/** スレ表示の操作(並べる順) */
const THREAD_ACTIONS: BarActionDef[] = [
  { id: 'back', name: '一覧に戻る', icon: 'arrow_back', placement: 'menu', mobile: 'footer', mobileOnly: true },
  { id: 'search', name: 'レス検索', icon: 'search', placement: 'header' },
  { id: 'favorite', name: 'お気に入りのスレ', icon: 'star', placement: 'header', mobile: 'menu' },
  { id: 'openBoard', name: '板に戻る', icon: 'list', placement: 'menu' },
  { id: 'findNext', name: '次スレを探す', icon: 'skip_next', placement: 'menu' },
  { id: 'gallery', name: '画像一覧', icon: 'photo_library', placement: 'menu' },
  { id: 'autoScroll', name: '実況モード', icon: 'live_tv', placement: 'menu' },
  // 浮かせたときは、先頭・一番下にいないときだけ出す(帯・︙ に置いたときはいつも出す)
  { id: 'top', name: '先頭へ', icon: 'vertical_align_top', placement: 'menu', menuOnlyWhenPlaced: true },
  // 前は決め打ちで右下に出していたボタンを兼ねる。既定は右下(前の配置は migrateBarLayout で読み替える)
  { id: 'bottom', name: '一番下へ', icon: 'vertical_align_bottom', placement: 'fabBottomRight', menuOnlyWhenPlaced: true },
  { id: 'reply', name: '書き込む', icon: 'edit', placement: 'menu', mobile: 'footer', mobileOnly: true },
  { id: 'replyToggle', name: '書き込み欄を出す・しまう', icon: 'keyboard_hide', placement: 'header', desktopOnly: true },
  { id: 'replyLayout', name: '書き込み欄の位置', icon: 'view_sidebar', placement: 'header', desktopOnly: true },
  { id: 'delete', name: 'ログを削除して閉じる', icon: 'delete', placement: 'header', mobile: 'menu' },
  { id: 'copyUrl', name: 'URL をコピー', icon: 'link', placement: 'menu', mobileOnly: true },
  { id: 'share', name: '共有', icon: 'share', placement: 'menu' },
  { id: 'openBrowser', name: 'ブラウザで開く', icon: 'open_in_new', placement: 'menu' },
  { id: 'save', name: 'スレを保存', icon: 'save', placement: 'menu', desktopOnly: true },
  { id: 'drawer', name: 'メニュー(引き出し)', icon: 'menu', placement: 'menu', mobileOnly: true },
  { id: 'style', name: '表示スタイル', icon: 'palette', placement: 'menu' },
  { id: 'fontSize', name: '文字の大きさ・余白', icon: 'format_size', placement: 'menu' },
  { id: 'refresh', name: '更新', icon: 'refresh', placement: 'header', mobile: 'footer' },
]

/** スレ一覧の操作(並べる順) */
const LIST_ACTIONS: BarActionDef[] = [
  { id: 'drawer', name: 'メニュー(引き出し)', icon: 'menu', placement: 'menu', mobileOnly: true },
  { id: 'search', name: 'スレッド検索', icon: 'search', placement: 'header' },
  // スマホでは、左下の丸いボタンでも立てられる
  { id: 'newThread', name: 'スレを立てる', icon: 'edit_square', placement: 'header', mobile: 'menu' },
  { id: 'favorite', name: 'お気に入り・フォルダ(☆)', icon: 'star', placement: 'header', mobile: 'menu' },
  { id: 'style', name: '表示スタイル', icon: 'palette', placement: 'header', mobile: 'menu' },
  // 過去ログを探せる板(5ch: kakolog.info・エッヂの liveedge: エッヂの過去ログ)だけに出る
  { id: 'archive', name: '過去ログを探す', icon: 'history', placement: 'menu' },
  { id: 'fontSize', name: '文字の大きさ・余白', icon: 'format_size', placement: 'menu' },
  { id: 'top', name: '先頭へ', icon: 'vertical_align_top', placement: 'menu', mobileOnly: true },
  // スレ一覧の更新は、PC でもフッターの右端(スマホと同じ)
  { id: 'refresh', name: '更新', icon: 'refresh', placement: 'footer', mobile: 'footer' },
]

const BAR_ACTIONS: Record<BarArea, BarActionDef[]> = { thread: THREAD_ACTIONS, list: LIST_ACTIONS }

/**
 * スマホの ︙ に出す操作。帯(ヘッダー・フッター)に出ているものと、いつも別の所にあるもの
 * (左上のメニュー・戻るのジェスチャー・フッターの入力欄)は出さず、よく使う順に並べ直す
 */
const MOBILE_MENU_HIDDEN = new Set(['drawer', 'back', 'reply'])
const MOBILE_MENU_ORDER: Record<BarArea, string[]> = {
  thread: ['favorite', 'gallery', 'findNext', 'search', 'autoScroll', 'openBoard', 'top', 'bottom', 'style', 'fontSize', 'copyUrl', 'share', 'openBrowser', 'refresh', 'delete'],
  list: ['newThread', 'favorite', 'search', 'archive', 'top', 'style', 'fontSize', 'refresh'],
}
export function mobileMenuActions<T extends { id: string }>(area: BarArea, actions: T[], placements: Record<string, Placement>, custom?: string[]): T[] {
  const inMenu = actions.filter((a) => placements[a.id] === 'menu' && !MOBILE_MENU_HIDDEN.has(a.id))
  // 設定で並べ替えていれば、その並び(actions はもうその順)
  if (custom?.length) return inMenu
  const order = MOBILE_MENU_ORDER[area]
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
  return inMenu.sort((a, b) => rank(a.id) - rank(b.id))
}

/** ︙ の小項目のまとまり。中の操作は押してから出す */
export interface MenuFolder {
  id: string
  label: string
  icon: string
  ids: string[]
}
const MENU_FOLDERS: Record<BarArea, MenuFolder[]> = {
  thread: [
    { id: 'replyMenu', label: '書き込み欄', icon: 'edit_note', ids: ['replyToggle', 'replyLayout'] },
    { id: 'copyMenu', label: 'コピー', icon: 'content_copy', ids: ['copyTitle', 'copyUrl', 'copyTwoChUrl', 'copyTitleUrl'] },
  ],
  list: [{ id: 'copyMenu', label: 'コピー', icon: 'content_copy', ids: ['copyBoardName', 'copyBoardUrl'] }],
}

/**
 * ︙ の一覧を、大項目と小項目に分ける。まとまりは最初の操作の場所に置き、操作の順は保つ。
 * 1 つしかないまとまりは、押す手間が増えるだけなので作らない。
 * 文字の大きさ・余白は表示スタイルの画面にあるので、並べない
 */
export function foldMenuActions<T extends { id: string }>(area: BarArea, actions: T[], make: (folder: MenuFolder, members: T[]) => T): T[] {
  const out: T[] = []
  const done = new Set<string>()
  const hasStyle = actions.some((a) => a.id === 'style')
  for (const a of actions) {
    if (a.id === 'fontSize' && hasStyle) continue
    const folder = MENU_FOLDERS[area].find((f) => f.ids.includes(a.id))
    const members = folder ? actions.filter((x) => folder.ids.includes(x.id)) : []
    if (!folder || members.length < 2) out.push(a)
    else if (!done.has(folder.id)) {
      done.add(folder.id)
      out.push(make(folder, members))
    }
  }
  return out
}

/** 名前の道をたどって、いま開いている小項目の親を引く。なくなっていれば undefined(大項目を出す) */
export function openSub<T extends { label: string; children?: T[] }>(items: T[], path: string[]): T | undefined {
  let cur: T | undefined
  let list = items
  for (const label of path) {
    cur = list.find((x) => x.label === label)
    if (!cur) return undefined
    list = cur.children ?? []
  }
  return cur
}

/** ボタンの並び(画面ごとの操作 id の順)。並べ替えたときだけ持つ。並びにない操作(あとで増えたもの)は後ろに */
export type BarOrder = Partial<Record<BarArea, string[]>>

/** 決めた並びに並べ替える。並びにないものは、もとの順のまま後ろに */
export function orderBy<T extends { id: string }>(actions: T[], order: string[] | undefined): T[] {
  if (!order?.length) return actions
  const rank = new Map(order.map((id, i) => [id, i]))
  return actions
    .map((a, i) => ({ a, r: rank.get(a.id) ?? order.length + i }))
    .sort((x, y) => x.r - y.r)
    .map((x) => x.a)
}

/** 設定に保存する形。変えたものだけ持つ(あとで増えた操作は既定の置き場所になる) */
export type BarLayout = Partial<Record<BarArea, Record<string, Placement>>>

/** その画面(PC かスマホか)で使える操作 */
export function barActionsFor(area: BarArea, mobile: boolean): BarActionDef[] {
  return BAR_ACTIONS[area].filter((a) => (mobile ? !a.desktopOnly : !a.mobileOnly))
}

/**
 * 操作 id → 置き場所。保存してある置き場所に、既定を足したもの。
 * mobile なら、スマホの操作と既定で(保存してある置き場所も、スマホの分 = settings.mobileBarLayout を渡す)
 */
export function resolvePlacements(area: BarArea, saved: BarLayout | undefined, mobile = false): Record<string, Placement> {
  const out: Record<string, Placement> = {}
  const fabs = fabSlotsFor(area, mobile)
  // 置けない所(スレ一覧の浮かせるボタン・スマホの真ん中。読み込んだ設定などで入りうる)に保存してあれば、既定に戻す
  const usable = (p: Placement | undefined) => p !== undefined && (!isFab(p) || fabs.includes(p))
  for (const a of barActionsFor(area, mobile)) {
    const raw = saved?.[area]?.[a.id] as string | undefined
    // 試しの版の「下の隅の 1 つ上」は、同じ側の下の隅として読む
    const s = (raw === undefined ? undefined : (OLD_UP_SLOTS[raw] ?? raw)) as Placement | undefined
    out[a.id] = usable(s) ? s! : mobile ? (a.mobile ?? a.placement) : a.placement
  }
  return out
}

/** ︙ に出す操作(置き場所に関係なく全部。ただし menuOnlyWhenPlaced のものは ︙ の中に置いたときだけ) */
export function moreMenuActions<T extends { id: string }>(area: BarArea, actions: T[], placements: Record<string, Placement>): T[] {
  const only = new Set(BAR_ACTIONS[area].filter((a) => a.menuOnlyWhenPlaced).map((a) => a.id))
  return actions.filter((a) => !only.has(a.id) || placements[a.id] === 'menu')
}

/**
 * 一番下へ(bottom)の既定を右下に浮かせるボタンへ改めたときの読み替え(起動のとき 1 度だけ。settings の barLayoutFabMigrated)。
 * 帯(ヘッダー・フッター)に置いていた人はそのまま。︙ の中だけ(前の既定)に置いていた人は、保存を消して既定の右下にする。
 * 試しの版の jumpBottom(決め打ちだった右下のボタンを部品にしたもの)は、今は bottom が兼ねるので消す
 */
export function migrateBarLayout(layout: BarLayout): BarLayout {
  const out: BarLayout = {}
  for (const [area, rec] of Object.entries(layout) as [BarArea, Record<string, Placement> | undefined][]) {
    if (!rec) continue
    const next = { ...rec }
    // 試しの版で jumpBottom を動かしていた人は、その置き場を一番下へに引き継ぐ(一番下へをほかに置いていなければ。Android の読み替えと同じ)
    if (area === 'thread' && next.bottom === undefined && next.jumpBottom !== undefined) next.bottom = next.jumpBottom
    delete next.jumpBottom
    if (area === 'thread' && next.bottom === 'menu') delete next.bottom
    out[area] = next
  }
  return out
}

/** 試しの版にあった「左下の 1 つ上」「右下の 1 つ上」→ 同じ側の下の隅 */
const OLD_UP_SLOTS: Record<string, FabSlot> = { fabBottomLeftUp: 'fabBottomLeft', fabBottomRightUp: 'fabBottomRight' }

/**
 * 試しの版の「下の隅の 1 つ上」に置いたボタンを、同じ側の下の隅へ移す(起動のたびに見る。なければ undefined)。
 * 隅では並びの順に下から積むので、並び(order)の中で、その隅にもとからあるボタンの後ろへ動かす(前と同じく上に積まれる)
 */
export function migrateFabUp(layout: BarLayout, order: BarOrder, mobile: boolean): { layout: BarLayout; order: BarOrder } | undefined {
  const rec = layout.thread as Record<string, string> | undefined
  if (!rec || !Object.values(rec).some((p) => p in OLD_UP_SLOTS)) return undefined
  const ups = new Map(Object.entries(rec).filter(([, p]) => p in OLD_UP_SLOTS).map(([id, p]) => [id, OLD_UP_SLOTS[p]]))
  const before = resolvePlacements('thread', layout, mobile)
  const nextRec: Record<string, Placement> = {}
  for (const [id, p] of Object.entries(rec)) nextRec[id] = (ups.get(id) ?? p) as Placement
  // 移すもの以外の並び。それぞれの隅にもとからある最後のボタンの後ろへ、移すものを前の順のまま差し込む
  const all = orderBy(barActionsFor('thread', mobile), order.thread).map((a) => a.id)
  const ids = all.filter((id) => !ups.has(id))
  for (const corner of new Set(ups.values())) {
    const moving = all.filter((id) => ups.get(id) === corner)
    let at = -1
    ids.forEach((id, i) => {
      if (before[id] === corner) at = i
    })
    ids.splice(at < 0 ? ids.length : at + 1, 0, ...moving)
  }
  // 保存してあっても、今の画面にない操作(PC だけ・スマホだけ)の並びは後ろに残す
  const rest = (order.thread ?? []).filter((id) => !all.includes(id))
  return { layout: { ...layout, thread: nextRec }, order: { ...order, thread: [...ids, ...rest] } }
}

/** 浮かせたボタンを、いま出すか(先頭へは先頭にいないとき、一番下へは一番下にいないときだけ。ほかはいつも) */
export function fabShown(id: string, away: { top: boolean; bottom: boolean }): boolean {
  if (id === 'top') return away.top
  if (id === 'bottom') return away.bottom
  return true
}

/** 四隅の置き場所(積む向きを選べる所) */
export type CornerSlot = 'fabTopLeft' | 'fabTopRight' | 'fabBottomLeft' | 'fabBottomRight'
export const CORNER_SLOTS: readonly CornerSlot[] = ['fabTopLeft', 'fabTopRight', 'fabBottomLeft', 'fabBottomRight']
export const isCorner = (p: string): p is CornerSlot => (CORNER_SLOTS as readonly string[]).includes(p)
/** 隅のボタンの積み方。縦(隅から上下の真ん中へ)か横(隅から左右の真ん中へ) */
export type FabStackDir = 'vertical' | 'horizontal'
/** 設定に保存する形(PC だけ)。変えた隅だけ持ち、ない隅は縦 */
export type FabStack = Partial<Record<CornerSlot, FabStackDir>>

/** その隅の積み方。スマホはいつも縦(幅が狭い) */
export function fabStackOf(stack: FabStack | undefined, slot: CornerSlot, mobile: boolean): FabStackDir {
  return !mobile && stack?.[slot] === 'horizontal' ? 'horizontal' : 'vertical'
}

/**
 * 2 つ目からのボタンが、画面の上で 1 つ目のどちら側へ並んでいくか。隅から画面の真ん中へ向かう
 * (縦なら下の隅は上へ・上の隅は下へ、横なら右の隅は左へ・左の隅は右へ)。真ん中のカプセルは undefined(横に並べるだけ)
 */
export function fabGrow(slot: FabSlot, dir: FabStackDir): 'up' | 'down' | 'left' | 'right' | undefined {
  if (!isCorner(slot)) return undefined
  if (dir === 'horizontal') return slot.endsWith('Right') ? 'left' : 'right'
  return slot.startsWith('fabTop') ? 'down' : 'up'
}

/** 隅に n 個積んだとき、縦に何段ぶん場所を取るか(右上のボタンの下に実況の速さの札を出すため) */
export function fabStackRows(n: number, dir: FabStackDir): number {
  return dir === 'horizontal' ? Math.min(n, 1) : n
}

/** 読み込んだ値(ファイル・スキン)のうち、知っている隅と向きだけを残す */
export function cleanFabStack(v: unknown): FabStack {
  const out: FabStack = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (isCorner(k) && (x === 'vertical' || x === 'horizontal')) out[k] = x
  return out
}
