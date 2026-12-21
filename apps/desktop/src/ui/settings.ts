// アプリの設定。SQLite の settings 表に 1 項目 1 行(JSON)で保存する。
// 見た目の設定は <html> の data-scheme / data-pattern / data-density 属性と .dark クラスに反映し、
// 実際の色や余白は theme/theme.css・theme/patterns.css が CSS 変数で切り替える。
import type { TabGroup } from '../utils/tabs'
import { setHaptics } from '../utils/haptics'
import { customLineBg, customVars, isCustomDark, onColor, parseCustom } from './customScheme'
import type { LookTheme } from './lookTheme'
import type { DateStyle } from '../utils/displayDate'
import { isMobile } from '../utils/platform'
import { ensureFont, onFontSwitch, ensureUserFont } from '../host/fonts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { applyNgDiff, isEmptyNgDiff, ngDiff, UserOps, type LogStore, type NgDiff } from '@bbs-browser/logstore'
import { settingOpsOf } from '@bbs-browser/sync'
import type { ThreadSummary } from '@bbs-browser/connectors'
import { todayDateString, type NgRule } from '../utils/ng'
import type { Keymap } from '../utils/keymap'
import { clampLiveRefresh, clampLiveSpeed, LIVE_REFRESH_DEFAULT, LIVE_SPEED_DEFAULT } from '../utils/autoScroll'
import { backgroundError } from '../utils/backgroundError'
import { migrateBarLayout, migrateFabUp, type BarLayout, type BarOrder, type FabStack } from '../utils/toolbar'
import { DEFAULT_UPLOAD_HOST, migrateUploadHost, type UploadHost } from '../host/uploader'
import { broadcast, onBroadcast } from '../host/crossWindow'
import { migrateLegacyKeywords, type KeywordRule } from '../utils/keywords'

export type ColorScheme = 'indigo' | 'amber-teal' | 'light' | '2ch-classic' | 'soft-dark' | 'soft-light' | 'discord-dark' | 'line-light' | 'oled'
  // スマホ版で足した配色。色は theme/native-schemes.css
  | 'gray' | 'light-gray' | 'sepia' | 'nord' | 'contrast' | 'night' | 'line-dark' | 'discord-light' | 'x-dim' | 'mono'
  // 自分の配色(設定 customScheme の 6 色から作る。ui/customScheme.ts)
  | 'custom'
export type DesignPattern = 'tonal' | 'bordered'
/** レスの見た目のスタイル(PostArticle の variant) */
export type PostStyle = 'card' | 'discord' | 'classic' | 'line' | 'matome'
export const POST_STYLES: { key: PostStyle; name: string; note: string }[] = [
  { key: 'card', name: 'カード', note: 'レスを区切り線で並べる、いままでの見た目' },
  { key: 'discord', name: 'Discord 風', note: '丸い ID のアイコンと平らな並び。同じ人の連投をまとめ、返信元を上に出す' },
  { key: 'classic', name: '専ブラ風', note: '「12 ：名前：日付 ID」を 1 行にした、昔ながらの 2ch の見た目' },
  { key: 'line', name: 'LINE 風', note: '吹き出しで会話のように並べる。自分の書き込みは右に緑の吹き出し' },
  { key: 'matome', name: 'まとめ風', note: '返信の多いレスは字を大きく濃く、ほかは小さめに。レスの間の線はごく薄く' },
]
/**
 * スマホで選べるレスの見た目(専ブラ風は、狭い画面では読みにくいので出さない)。
 * スマホでは密度は選ばせず、見た目で決める(effectiveDensity)
 */
/** スマホで選べる見た目(専ブラ風・まとめ風は外す。スマホのアプリの pickablePostStyles と同じ。描く側は全部そのまま) */
export const MOBILE_POST_STYLES = POST_STYLES.filter((p) => p.key !== 'classic' && p.key !== 'matome')
/** スマホの選ぶ画面に出す見た目。いま選んでいるものが外したものなら、切り替えられるように一緒に出す */
export const mobilePostStyles = (current: string) => POST_STYLES.filter((p) => (p.key !== 'classic' && p.key !== 'matome') || p.key === current)
/** 実際に使うレスの見た目(スマホで専ブラ風が保存されていたらカード) */
export function effectivePostStyle(s: Pick<AppSettings, 'postStyle'>): PostStyle {
  return isMobile && s.postStyle === 'classic' ? 'card' : s.postStyle
}
/** スレ一覧・アンカーツリーの見た目(レスの見た目のうち、一覧とツリーにない まとめ風は、カードにする) */
export function baseVariant(v: PostStyle): 'card' | 'discord' | 'classic' | 'line' {
  return v === 'matome' ? 'card' : v
}
/** 返信先の引用の出し方(Discord 風・LINE 風): 1 行・全文・出さない */
export type QuoteStyle = 'line' | 'full' | 'none'
export const QUOTE_STYLES: { key: QuoteStyle; name: string }[] = [
  { key: 'line', name: '1 行' },
  { key: 'full', name: '全文' },
  { key: 'none', name: '出さない' },
]
/**
 * 見た目ごとの設定(見た目ごとに別々に覚える。決めていない項目は既定 = 今までの動き)。
 * ツリー表示はカード・専ブラ風・まとめ風、引用とまとめは Discord 風・LINE 風だけに効く(bbs-suite の docs/style-tree.md)
 */
export interface StyleOptions {
  /** ツリー表示(返信を最初のアンカー先の下に字下げして並べる) */
  tree?: boolean
  /** 字下げの深さの上限(段) */
  treeDepth?: number
  /** 返信先の引用 */
  quote?: QuoteStyle
  /** 同じ人が続けて書いたレスの名前・アイコンを省く */
  groupRuns?: boolean
}
/** ツリー表示のある見た目 */
export const TREE_STYLES: ReadonlySet<PostStyle> = new Set(['card', 'classic', 'matome'])
/** 返信先の引用・続けて書いたレスのまとめのある見た目 */
export const QUOTE_STYLE_POSTS: ReadonlySet<PostStyle> = new Set(['discord', 'line'])
/** 字下げの深さの上限の幅(段) */
export const TREE_DEPTH_MIN = 1
export const TREE_DEPTH_MAX = 10
/** 字下げの深さの上限の既定(スマホは狭いので浅く) */
export const TREE_DEPTH_DEFAULT = isMobile ? 3 : 6
/** その見た目の設定(決めていない項目は既定で埋める) */
export function styleOptionsOf(s: Pick<AppSettings, 'styleOptions'>, style: PostStyle): Required<StyleOptions> {
  const o = s.styleOptions?.[style] ?? {}
  return {
    tree: TREE_STYLES.has(style) && o.tree === true,
    treeDepth: clampTreeDepth(o.treeDepth),
    quote: o.quote ?? 'line',
    groupRuns: o.groupRuns ?? true,
  }
}
function clampTreeDepth(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(TREE_DEPTH_MAX, Math.max(TREE_DEPTH_MIN, Math.round(v))) : TREE_DEPTH_DEFAULT
}
/** 見た目ごとの設定を 1 項目だけ変えた値(update('styleOptions', …) に渡す) */
export function withStyleOption<K extends keyof StyleOptions>(s: Pick<AppSettings, 'styleOptions'>, style: PostStyle, key: K, value: StyleOptions[K]): AppSettings['styleOptions'] {
  return { ...s.styleOptions, [style]: { ...s.styleOptions?.[style], [key]: value } }
}
/** 保存されていた見た目ごとの設定を、知っている見た目・項目・値だけにする(壊れた値・古い値で落ちないように) */
function cleanStyleOptions(v: unknown): AppSettings['styleOptions'] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: AppSettings['styleOptions'] = {}
  for (const { key } of POST_STYLES) {
    const o = (v as Record<string, unknown>)[key]
    if (!o || typeof o !== 'object') continue
    const src = o as Record<string, unknown>
    const clean: StyleOptions = {}
    if (typeof src.tree === 'boolean') clean.tree = src.tree
    if (typeof src.treeDepth === 'number') clean.treeDepth = clampTreeDepth(src.treeDepth)
    if (src.quote === 'line' || src.quote === 'full' || src.quote === 'none') clean.quote = src.quote
    if (typeof src.groupRuns === 'boolean') clean.groupRuns = src.groupRuns
    out[key] = clean
  }
  return out
}
/**
 * 実際に使う密度。PC もスマホも、レスの見た目で決める。
 * 吹き出し・アイコンで並べる Discord 風・LINE 風は一覧表示、カード・専ブラ風・まとめ風は高密度
 */
export function effectiveDensity(s: Pick<AppSettings, 'postStyle'>): ListDensity {
  const st = effectivePostStyle(s)
  return st === 'discord' || st === 'line' ? 'list' : 'dense'
}
export type ListDensity = 'list' | 'dense'
/** フォント。用意したもの(FONT_FAMILIES)か、OS のもの(custom。customFont に名前を持つ) */
/** custom: OS のフォント(customFont に名前)。file: 自分で入れたフォントのファイル(fonts/user。userFontName に表示用の名前) */
export type FontFamily = (typeof FONT_FAMILY_KEYS)[number] | 'custom' | 'file'
export const FONT_FAMILY_KEYS = [
  'noto',
  'biz-ud',
  'system',
  'm-plus-1p',
  'm-plus-2',
  'm-plus-rounded',
  'zen-kaku',
  'zen-maru',
  'ibm-plex',
  'murecho',
  'sawarabi',
  'kosugi-maru',
  'noto-serif',
  'biz-ud-mincho',
  'shippori-mincho',
  'zen-old-mincho',
] as const
/** 板を開いたときの並び。subject は「スレ順(標準)」= 掲示板が返した順のまま(キーは前からの名前のまま) */
export type ThreadSort = 'subject' | 'momentum' | 'newest' | 'count'
/** スレ一覧の上のタブ。unread・visited は絞り込み(押すとその条件のスレだけ)、ほかは並べ替え */
export type ListTabKey = 'unread' | 'visited' | 'order' | 'momentum' | 'newest' | 'count' | 'keyword' | 'viewed' | 'posted' | 'fav'
/** スレ一覧の絞り込み(タブのうち、並べ替えではないもの) */
export type ListFilter = 'unread' | 'visited' | 'keyword' | 'posted' | 'fav'
export const LIST_FILTERS: ReadonlySet<ListTabKey> = new Set(['unread', 'visited', 'keyword', 'posted', 'fav'])
/** そのタブを選んでいるか。絞り込み中の sort は既定の値のままなので、絞り込みがあれば並べ替えのタブは選んでいない */
export function isListTabActive(key: ListTabKey, filter: ListFilter | null, sort: { mode: string } | null): boolean {
  if (LIST_FILTERS.has(key)) return filter === key
  if (filter !== null) return false
  // スレ順は、並べ替えていない(掲示板の並びのまま)ときも選んでいる
  if (key === 'order') return !sort || sort.mode === 'order'
  // 見た順は、並べ替えていないあいだずっと選んでいる(閲覧履歴のいつもの並び)
  return key === 'viewed' ? !sort : sort?.mode === key
}
export const LIST_TABS: { key: ListTabKey; name: string; icon: string; note: string }[] = [
  { key: 'unread', name: '未読', icon: 'mark_email_unread', note: 'ログがあり、新着レスのあるスレだけを出す' },
  { key: 'visited', name: '閲覧済み', icon: 'history', note: '一度でも開いた(ログのある)スレだけを出す' },
  { key: 'order', name: 'スレ順', icon: 'sort', note: '掲示板が返した順のまま(フロート型の掲示板なら、最近書き込みのあった順)' },
  { key: 'momentum', name: '勢い順', icon: 'local_fire_department', note: '勢い(1 日あたりのレス数)の多い順に並べる' },
  { key: 'newest', name: '新しい順', icon: 'schedule', note: '立った時刻の新しい順に並べる' },
  { key: 'count', name: 'レス数順', icon: 'format_list_numbered', note: 'レス数の多い順に並べる' },
  { key: 'keyword', name: 'キーワード', icon: 'sell', note: 'キーワード(スレタイ・立てた人)に当たるスレだけを出す。帯でまとめるのを切っていても、ここでは帯でまとめる' },
]
/** 「履歴」だけのタブ(設定のタブの並びには出さない): 見た順(最近見たものが上。押すたびに上下を入れ替える)・書き込んだ・お気に入り */
export const HISTORY_TABS: { key: ListTabKey; name: string; icon: string; note: string }[] = [
  { key: 'viewed', name: '見た順', icon: 'history', note: '最近見た順に並べる。もう一度押すと並べ直す(裏で新着を確かめている間は、並びを変えない)' },
  { key: 'posted', name: '書き込んだ', icon: 'edit_note', note: '自分の書き込み(本文と、どのスレに書いたか)を新しい順に出す' },
  { key: 'fav', name: 'お気に入り', icon: 'star', note: 'お気に入りのスレ(☆ を付けたスレ)だけを出す' },
]
/** 「履歴」の一覧のタブ(PC)。見た順・未読・書き込んだ・お気に入り(レス数順・新しい順は履歴には要らない) */
export const HISTORY_LIST_TABS: ListTabKey[] = ['viewed', 'unread', 'posted', 'fav']
/** タブの定義(板のタブと履歴のタブのどちらからも引ける) */
/** 知らない鍵(壊れた設定・新しい版のタブ)でも落ちないよう、最初のタブを返す */
export const tabDefOf = (key: ListTabKey) => LIST_TABS.find((t) => t.key === key) ?? HISTORY_TABS.find((t) => t.key === key) ?? LIST_TABS[0]
export type OpenPosition = 'unread' | 'top' | 'bottom'
/** 人気のレス(返信 3 件から)の示し方: 左の帯・右の帯・本文の色(スマホ版の heatStyle と同じ) */
export type HeatStyle = 'left' | 'right' | 'text'
/** 自分の書き込み(と自分への返信)の帯の側: left / right。人気と同じ側なら自分の帯が勝つ(スマホ版の ownStyle と同じ) */
export type OwnStyle = 'left' | 'right'
/** ID の見せ方: なし / 色(2 回以上書いた ID を ID ごとの色に) / 模様(ID から作るアイコンを番号の左に) */
export type IdStyle = 'none' | 'color' | 'icon'
export const ID_STYLES: { key: IdStyle; name: string; note: string }[] = [
  { key: 'none', name: 'なし', note: 'ID は文字だけ' },
  { key: 'color', name: '色', note: '2 回以上書いた ID を ID ごとの色で。同じ人の書き込みを目で追えます' },
  { key: 'icon', name: '模様', note: 'ID から作る GitHub 風の模様を、レス番号の左に出します' },
]
/** スレ一覧の行の形: ふつう・コンパクト(スレタイ 1 行と数だけ。スマホ版の listDensity と同じ) */
export type ListShape = 'normal' | 'compact'
export type AnchorPopup = 'hover' | 'click'
/** PC: レスのダブルクリックの操作 */
export type PostDoubleClick = 'none' | 'reply' | 'tree' | 'copy' | 'copyHeader' | 'id'
export const POST_DOUBLE_CLICKS: { key: PostDoubleClick; name: string }[] = [
  { key: 'none', name: 'なし' },
  { key: 'reply', name: '返信(書き込み欄に >>番号)' },
  { key: 'tree', name: 'アンカーツリー' },
  { key: 'copy', name: '本文をコピー' },
  { key: 'copyHeader', name: 'ヘッダ含めてコピー' },
  { key: 'id', name: 'その ID のレスを出す' },
]
export type NgMode = 'aborn' | 'hide'
/** 書き込み欄の置き場所: bottom はレスの下、right はレスの右 */
export type ReplyLayout = 'bottom' | 'right'

/** 次の起動で開き直すためのタブの控え(ThreadSummary の日付は数値にする) */
export interface SavedTab {
  connectorId: string
  boardUrl: string
  key: string
  title: string
  postCount: number
  createdAt?: number
  /** 固定したタブ(utils/tabs.ts) */
  pinned?: boolean
  /** 入っているタブグループ(tabGroups の id) */
  groupId?: string
}
/** PC: タブの置き場。top: スレ表示の上に横に並べる / side: スレ表示の左に縦に並べる(Edge の垂直タブ) */
export type TabLayout = 'top' | 'side'

/** 左のサイドバーに並べられる項目(鍵・名前・アイコン。スマホの Prefs.DRAWER_ITEMS と同じ鍵。URL を開く はスマホの Web だけ) */
export const SIDEBAR_ITEMS = [
  { key: 'favboards', name: 'お気に入り板', icon: 'star' },
  { key: 'fav', name: 'お気に入りのスレ', icon: 'bookmark' },
  { key: 'history', name: '閲覧履歴', icon: 'schedule' },
  { key: 'uploads', name: '上げた画像', icon: 'photo_library' },
  { key: 'unread', name: '未読', icon: 'mark_email_unread' },
  { key: 'search', name: 'スレ検索', icon: 'manage_search' },
  { key: 'url', name: 'URL を開く', icon: 'link' },
] as const
export type SidebarItemKey = (typeof SIDEBAR_ITEMS)[number]['key']
/** 左のメニューの項目の鍵。決まった項目と、自分で作った板のフォルダ(folder:<id>。utils/folders の folderKey) */
export type SidebarKey = SidebarItemKey | `folder:${string}`
/**
 * 保存した並びを今の項目に合わせる(知らない鍵・消したフォルダは外し、新しい項目は後ろに足す)。
 * 新しいフォルダは、ほかのフォルダの後ろ(なければお気に入り板のすぐ後ろ)に入れる
 */
export function sidebarKeys(saved: readonly string[] | undefined, folderIds: readonly string[] = []): SidebarKey[] {
  const known: string[] = [...SIDEBAR_ITEMS.map((i) => i.key), ...folderIds.map((id) => `folder:${id}`)]
  const out = (saved ?? []).filter((k): k is SidebarKey => known.includes(k))
  for (const k of SIDEBAR_ITEMS.map((i) => i.key)) if (!out.includes(k)) out.push(k)
  for (const id of folderIds) {
    const k = `folder:${id}` as const
    if (out.includes(k)) continue
    const lastFolder = out.findLastIndex((x) => x.startsWith('folder:'))
    const at = lastFolder >= 0 ? lastFolder + 1 : out.indexOf('favboards') + 1
    out.splice(at, 0, k)
  }
  return out
}

/** 板ごとの情報(お気に入り板の編集画面で設定する)。どれも空なら既定のまま */
export interface BoardMeta {
  /** 板名の代わりに出す名前 */
  alias?: string
  /** ファビコンの上書き(画像の URL) */
  icon?: string
  /** その板での名前欄・メール欄の既定値 */
  defaultName?: string
  defaultMail?: string
  /** 名無しの名前を省くか。なければ全体の設定(レス表示の「名無しの名前を省く」)に合わせる */
  omitNoname?: boolean
  /** この板だけの背景画像(コピーしたファイルのパス。'none' ならこの板では出さない)。透け具合(パネルの不透明度)・スレ一覧に出すかは、なければ全体に合わせる。同期しない */
  bgImage?: string
  bgAlpha?: number
  bgListAlpha?: number
  bgOnList?: boolean
  /** 板の既定の名前のほかに、名無しとみなす名前(「風吹けば名無し」など、名前を変えた名無し) */
  /** 名無しとみなす名前(2026-12-13 に外した。スレで一番多い名前で足りる。前の版・同期の値を落とさないよう形だけ残す) */
  nonames?: string[]
}

/** 背景色を透かすパネルの変数(app.css)。スレ表示の側(panelOpacity)と、スレ一覧・サイドバーの側(backgroundListOpacity)で別の不透明度 */
export const THREAD_ALPHA_VARS = ['--alpha-thread-header', '--alpha-thread-view', '--alpha-reply-form']
export const LIST_ALPHA_VARS = ['--alpha-address-bar', '--alpha-sidebar', '--alpha-tabs', '--alpha-thread-list']
export const PANEL_ALPHA_VARS = [...LIST_ALPHA_VARS, ...THREAD_ALPHA_VARS]

/** この画面に効く背景(全体の設定の上に、板ごとの設定を重ねたもの)。image が空なら背景なし */
export function effectiveBackground(s: AppSettings, meta?: BoardMeta): { image: string; threadAlpha: number; listAlpha: number; onList: boolean } {
  const image = meta?.bgImage === 'none' ? '' : (meta?.bgImage ?? s.backgroundImage)
  return { image, threadAlpha: meta?.bgAlpha ?? s.panelOpacity, listAlpha: meta?.bgListAlpha ?? s.backgroundListOpacity, onList: meta?.bgOnList ?? s.backgroundOnList }
}
/** パネルの不透明度の既定(背景画像があるとき) */
const PANEL_OPACITY_DEFAULT = 0.8

/** 通知センターに溜める知らせ 1 件。押したときの行き先は link(関数は保存できないので) */
export interface StoredNotification {
  id: number
  /** 届いた時刻(ms) */
  at: number
  icon: string
  title: string
  body?: string
  read: boolean
  /** 押したら開くスレと、分かればそのレス */
  link?: { thread: ThreadSummary; no?: number }
}
/** 通知センターに溜める数 */
export const NOTIFICATION_LOG_MAX = 200

/** AI NG の条件(2026-12-20 に機能ごと消した。保存した値の形を残すためだけの型) */
export interface AiNgRule {
  id: string
  name: string
  prompt: string
  threshold: number
  show: 'hide' | 'fold' | 'mark'
  enabled: boolean
  boardUrl?: string
  boardName?: string
  withContext?: boolean
  sameId?: boolean
}

/** AI NG の手の印(同じく互換のためだけ) */
export interface AiNgOverride {
  hit: string[]
  miss: string[]
  examples?: { text: string; hit: boolean }[]
}

export interface AppSettings {
  // 表示
  scheme: ColorScheme
  /** OS のダーク・ライトに合わせてテーマを切り替える。そのときは scheme ではなく下の 2 つを使う */
  followOsTheme: boolean
  darkScheme: ColorScheme
  lightScheme: ColorScheme
  postStyle: PostStyle
  /** 見た目ごとの設定(見た目 → ツリー表示・字下げの上限・引用・まとめ)。端末ごとの表示の設定なので同期しない */
  styleOptions: Partial<Record<PostStyle, StyleOptions>>
  /** 文字の大きさ(px)。1px ずつ変えられる。スマホは mobileFontPx(画面が狭いので既定は小さい) */
  fontPx: number
  /** レスの本文・頭、スレ一覧の、決めていないときの大きさ(px)。基本の文字を変えても動かない */
  contentBasePx: number
  mobileContentBasePx: number
  mobileFontPx: number
  /** スレ一覧の文字の大きさ(px)。0 なら contentFontPx のまま */
  listFontPx: number
  /** スレ表示のレスの本文・頭(名前・日付など)の文字の大きさ(px)。0 なら contentFontPx のまま */
  postBodyPx: number
  postHeadPx: number
  /** PC: 書き込み欄の本文の文字の大きさ(px)。0 なら入力欄の既定(基本の文字の 0.875 倍)のまま。書き込み欄で Ctrl+ホイールを回すと変わる */
  replyFontPx: number
  /** スレ一覧のスレの上下の余白・レスの上下の余白(px)。-1 なら見た目の既定のまま */
  listPadPx: number
  postPadPx: number
  /** 知らせ(お気に入りの新着・キーワード・自分への返信・新しい版)を、アプリを見ていないときは OS の通知でも出す */
  osNotify: boolean
  /** PC: 知らせのときに通知音を鳴らす */
  notifySound: boolean
  /** PC: 自分で選んだ通知音(アプリのデータフォルダにコピーしたもののパス)。空なら既定の音 */
  notifySoundPath: string
  /** 通知センターに溜めた知らせ(あなた宛てのレス・お気に入りの新着など。新しいものが後ろ。NOTIFICATION_LOG_MAX まで) */
  notificationLog: StoredNotification[]
  /** スマホ: ヘッダー・フッターの高さ(px)と、中の文字の大きさ(px)。0 なら既定 */
  headerPx: number
  footerPx: number
  barFontPx: number
  /** レスの本文の行間(字の大きさの何倍か)。0 なら既定(1.625) */
  postLineHeight: number
  /** 画像・動画のサムネイル。always: いつも読む / wifi: Wi-Fi のときだけ / tap: 押したら読む(押して出るまではビューアーを開かない) / never: 出さない */
  thumbLoad: 'always' | 'wifi' | 'tap' | 'never'
  fontFamily: FontFamily
  customFont: string
  /** 自分で入れたフォントのファイルの名前(表示用。ファイルは host が持つ) */
  userFontName: string
  threadPanelWidth: number
  /** サイドバーを広げたときの幅 */
  sidebarWidth: number
  /** スレ検索の範囲(検索先の id。utils/threadSearch の SEARCH_SOURCES)。既定はお気に入り板だけ */
  threadSearchSources: string[]
  /** 左のサイドバーの項目(スマホの左のメニューと同じ考え方): 並び・出さないもの・下に固定するもの(通知・設定のすぐ上。お気に入り板が増えても隠れない) */
  sidebarOrder: SidebarKey[]
  sidebarHidden: SidebarKey[]
  sidebarPinned: SidebarKey[]
  /** スレ表示のヘッダー(スレタイの行)・スレ一覧のヘッダー(板名の行)・スレ一覧のフッターの高さ(px)。0 なら既定 */
  threadHeaderHeight: number
  listHeaderHeight: number
  listFooterHeight: number
  /** ログを消す前に確かめる */
  confirmDeleteLog: boolean
  /** 書き込みの削除キー(ふたば)。初めて書き込むときに作り、自分の書き込みを消すときに使う。空ならまだない */
  postDeleteKey: string
  /** 背景画像(アプリのデータフォルダにコピーしたもののパス)。空なら出さない */
  backgroundImage: string
  /** 背景画像の濃さ(0〜1)。画像はパネルの後ろに置くので、パネルを透かしたところに見える */
  backgroundOpacity: number
  /** パネルの不透明度(0〜1)。背景画像があるときだけ効く(ないときは 1)。どのパネルも同じ値で、背景色だけを透かす */
  panelOpacity: number
  /** スレ一覧・サイドバーのパネルの不透明度(背景画像があるとき) */
  backgroundListOpacity: number
  /** スレ一覧・サイドバーの側にも背景を見せるか(オフならその側のパネルは透かさない) */
  backgroundOnList: boolean
  /** サイドバーをしまって、アイコンだけの細い帯にする */
  sidebarCollapsed: boolean
  replyLayout: ReplyLayout
  /** 書き込み欄の高さ(下に置くとき)と幅(右に置くとき) */
  replyHeight: number
  replyWidth: number
  // 起動
  /** 前回開いていた板(起動時に開く) */
  lastBoardUrl: string
  // スレ一覧
  threadSort: ThreadSort
  /** 一度見たことがあり新着レスのあるスレを、今の並びのまま一覧の上にまとめる */
  unreadFirst: boolean
  /** スレ一覧の上に出すタブと、その並び(左から) */
  listTabs: ListTabKey[]
  /**
   * スレの操作バー(マウスを乗せたスレに出すボタン)に並べるもの(左から順)。
   * 'open'(新しいタブで開く) | 'favorite' | 'copy' | 'keyword' | 'ng' | 'deleteLog' | 'more'(⋯: 右クリックと同じメニュー)。全部外すとバーは出ない
   */
  threadToolbar: string[]
  /** スマホの履歴の画面のタブと並び(スマホ版の pastTabs と同じ。PC の履歴は 1 つの一覧なので使わない) */
  pastTabs: string[]
  /** スマホの履歴の画面のタブの置き場: header / footer */
  pastTabsPosition: 'header' | 'footer'
  /** 履歴(閲覧履歴・未読・お気に入りのスレ)の 1 ページの件数(0 なら全部)。板のスレ一覧は分けない */
  listPageSize: number
  /** 板ごとの情報(板の URL → 別名・ファビコン・名前とメールの既定値) */
  boardMeta: Record<string, BoardMeta>
  /** 興味のあるキーワード。スレ一覧で、スレタイに含むスレを帯の下にまとめて上に出す */
  keywords: string[]
  /** スレ一覧で畳んでいるキーワードの帯(帯を押すと畳む・開く。端末ごと) */
  keywordBandsCollapsed: string[]
  /** キーワード(utils/keywords.ts。1 つの言葉か正規表現、立てた人の ID が 1 つの帯。同期する)。前の keywords・keywordAuthors は初回に写す */
  keywordRules: KeywordRule[]
  /** 前の形の keywords・keywordAuthors を keywordRules へ写し終えた(端末ごと) */
  keywordRulesMigrated: boolean
  /** キーワードに当たるスレを帯で上にまとめるか。切るとふだんの並びのまま(キーワードのスレはタブ「キーワード」で見る) */
  keywordBands: boolean
  /**
   * 立てた人のキーワード(ThreadSummary.authorId。エッヂ・hono-bbs の ID、subject.txt のスレタイの後ろの [ID]。前は数字に BE: を付けていた。照らし方は utils/authorId.ts)。
   * この人が立てたスレを、スレタイのキーワードと同じく帯の下にまとめ、通知もする。帯はスレタイのキーワードの後
   */
  keywordAuthors: string[]
  /** 板ごとの、最後にスレ一覧を取った時刻(ms)。それより後に立ったスレに「新」の印を付ける */
  boardVisits: Record<string, number>
  /**
   * 画面の分け方。split: スレ一覧とスレ表示を並べる / single: どちらか一方だけを画面いっぱいに出す /
   * auto: ウィンドウが狭い・縦長のときだけ single
   */
  paneMode: PaneMode
  // タブ
  /** スレ一覧から開くとき、新しいタブで開く(false なら今のタブを置き換える) */
  /** PC: タブを使う。オフならタブの帯を出さず、いつも今のスレを置き換える */
  tabsEnabled: boolean
  openInNewTab: boolean
  /** PC: タブの帯の上でホイールを回すと、タブを切り替える */
  tabWheelSwitch: boolean
  /** タブの幅を固定して潰さない。はみ出した分は帯を横にスクロールして見る(オフは幅に合わせて縮める) */
  tabFixedWidth: boolean
  /** PC: 固定幅のタブを折り返して何段にも並べる(多段タブ)。tabFixedWidth のときだけ */
  tabWrap: boolean
  /** PC: 画像ビューワーを閉じるマウスのボタン */
  lightboxCloseClick: LightboxCloseClick
  openTabs: SavedTab[]
  /** 開いていたタブ(threadId) */
  activeTab: string
  /** 開いていたタブのグループ(名前・色・折りたたみ。openTabs の groupId が指す) */
  tabGroups: TabGroup[]
  /** PC: タブの置き場 */
  tabLayout: TabLayout
  /** PC: 縦に並べるときのタブの帯の幅(px。右の端をつかんで変える) */
  tabSideWidth: number
  /** PC: 縦のタブの帯をしまっている(アイコンだけ。マウスを乗せると一時的に広がる) */
  tabSideCollapsed: boolean
  // レス表示
  openPosition: OpenPosition
  anchorPopup: AnchorPopup
  /** スレ表示の画像のサムネイルの一辺(px) */
  postThumbSize: number
  /** スレ一覧のサムネイル(ふたばのカタログの絵など)の大きさの倍率。見た目ごとの元の大きさに掛ける */
  listThumbScale: number
  /** 「グロ」などの言葉を含む返信が付いた(または利用者がそう書いた)レスの画像を、ぼかして出す */
  blurGross: boolean
  /** ぼかす目印にする言葉 */
  grossWords: string[]
  /** 画像でも動画でもないリンクに、埋め込みのカード(タイトル・説明・画像)を出す */
  showLinkPreview: boolean
  /** リンクをアプリの中で開く。スマホは Chrome のカスタムタブ(既定オン)、PC はアプリのブラウザのウィンドウ(既定オフ)。オフなら OS のブラウザ */
  openLinksInApp: boolean
  /** 名前が板の既定の名前(名無し)なら省く */
  omitNoname: boolean
  /** 空行を整える(3 行以上続く空行は 1 行にまとめ、本文の最後の空行は消す) */
  tidyBlankLines: boolean
  /** 本文の URL を短く見せる(https:// を外し、長いものは「…」で省く。画像の URL は「画像」の札にし、続いて並んだものは 1 つにまとめる) */
  urlShorten: boolean
  /** スレが終わったとき(dat 落ち・上限到達)、一番下に次スレの候補を出す。オフでもヘッダー・︙ の「次スレを探す」では出す */
  showNextCandidatesAtEnd: boolean
  /** スレの一番下に「次の未読スレへ」を出す */
  showNextUnreadAtEnd: boolean
  /** ID の見せ方(なし・色・模様) */
  idStyle: IdStyle
  /** >>1 と同じ ID のレスに「主」の印を付ける */
  highlightOp: boolean
  /** スレ表示の右端に、人気レス・自分のレス・画像の位置を示す縮図を出す */
  showMinimap: boolean
  /** スマホ: スレ表示のフッターの右端(送るボタンの右)に、更新ボタンを出す */
  showRefreshFab: boolean
  /** スマホ: 下へスクロールしたらヘッダーとフッターを隠す(false なら、いつも出しておく) */
  hideBarsOnScroll: boolean
  /** 画像の保存先フォルダ。空ならダウンロードフォルダ */
  imageSaveDir: string
  /** 保存先フォルダの下のフォルダとファイル名の書き方(例 {site}/{board}/{filename}。host/saveName.ts の変数を使う) */
  imageSaveName: string
  // 自動更新
  /** 開いているスレを自動で更新する間隔(秒)。0 なら自動更新しない */
  autoRefreshSec: number
  /** いちばん下を見ているときに新着が来たら、新着まで自動でスクロールする */
  autoScrollOnNew: boolean
  /** 実況モードの間、開いているスレを更新する間隔(秒。utils/autoScroll.ts の選択肢)。端末ごとの操作の好みなので同期しない */
  liveRefreshSec: number
  /** 実況モードの、追いつくまでに流す速さ(1 秒に何行)。同期しない */
  liveScrollSpeed: number
  /** お気に入りのスレの新着の数を確かめる間隔(分)。0 なら確かめない(スレ一覧だけ取るので軽い) */
  favCheckMin: number
  /** お気に入り板のスレ一覧を見に行き、キーワードに合うスレが立ったら知らせる間隔(分)。0 なら見に行かない */
  keywordWatchMin: number
  /** 板ごとの、キーワードのスレを最後に確かめた時刻(ms)。それより後に立ったスレを知らせる */
  keywordWatchSince: Record<string, number>
  // NG
  ngRules: NgRule[]
  /** aborn: 「あぼーん」と出す / hide: 何も出さない(透明あぼーん) */
  ngMode: NgMode
  /** 自動 NG(同じ本文の連投・繰り返しばかりの文を荒らしとして畳む。utils/autoNg.ts) */
  autoNg: boolean
  /** AI NG は 2026-12-20 に機能ごと消した。保存した値・同期・バックアップとの互換のためだけに項目を残している(どこからも使わない) */
  aiNgEnabled: boolean
  aiNgRules: AiNgRule[]
  aiNgOverrides: Record<string, AiNgOverride>
  /**
   * スマホ: 画面ごとの、スワイプの向きの並び(「right」「right,up」)→ 操作。
   * 操作はキー操作と同じ名前(KeyAction)か、drawer(引き出しを開く)。空なら何もしない
   */
  swipeGestures: { list: Record<string, string>; thread: Record<string, string> }
  /** スマホ: スワイプの感度(1 = 鈍い 〜 5 = 敏感) */
  gestureSensitivity: number
  /** ID の位置(日時の後ろ・レスの右上・レスの右下) */
  idPosition: IdPosition
  /** ワッチョイを短く出す(「(ワッチョイ 1a2b-3c4d)」→「(1a2b-3c4d)」) */
  watchoiShort: boolean
  /** 名前欄(ワッチョイ込み)を日付・ID と同じ薄い色・大きさにする */
  nameSubtle: boolean
  /** アイコン(Discord 風・LINE 風・ID の見せ方「模様」)の種を、ワッチョイがあればワッチョイから作る(ID は日ごとに変わるが、ワッチョイは週ごと) */
  iconFromWatchoi: boolean
  /** 知らせの種類ごとのオン・オフ(ないものはオン) */
  notifyKinds: Partial<Record<NotifyKind, boolean>>
  /** 閲覧履歴(既読のスレ)の新着を、この分ごとに確かめる(0 ならしない。5 分より短くはしない) */
  historyCheckMin: number
  /** 更新(新しい版)を最後に確かめた時刻(ms)。1 日に 1 回だけ GitHub を見に行く */
  lastUpdateCheckAt: number
  /** 起動時に新しい版を確かめて、自動で入れ替える(PC のインストーラー版だけ) */
  autoUpdate: boolean
  /** PC: マウスジェスチャーを使う */
  mouseGestureEnabled: boolean
  /** PC: マウスジェスチャー(円盤)。8 方向(n・ne・e・se・s・sw・w・nw)→ 操作(キー操作と同じ名前か、マウスだけの操作 utils/gestures の MOUSE_ONLY_ACTIONS)。空なら何もしない */
  mouseGestures: Record<string, string>
  /** PC: マウスジェスチャーを、何を押しながら動かすか */
  mouseGestureTrigger: MouseGestureTrigger
  /** マウスジェスチャーの円盤(8 方向の区画)を画面に出す。オフでもジェスチャーは効く(向きを覚えている人向け) */
  mouseGesturePie: boolean
  /** この日数より長く開いていないスレのログを、起動したときに消す(0 なら消さない)。お気に入り・自分が書いたスレ・開いているタブは残す */
  logRetentionDays: number
  /** 最後にログを整理した時刻(1 日に 1 回だけ整理する) */
  lastLogPruneAt: number
  /** 続けて並んだあぼーん(NG・自動 NG)を 1 行にまとめる */
  groupNg: boolean
  // 画像のアップロード(上げる前にいつも描き直して EXIF(撮影場所など)を取り除く)
  /** 上げる前に、長い辺がこれを超える画像を縮小する(px)。0 なら縮小しない */
  uploadMaxDimension: number
  /** 画像の上げ先(host/uploader.ts の UploadHost) */
  uploadHost: UploadHost
  /** 利用者が自分で上げ先を選んだ(0.1.18 で既定を Pixhost に改めたとき、選んでいない人の上げ先を既定へ戻すための印) */
  uploadHostChosen: boolean
  /** ただのうｐろだ(tadaup)の API の鍵(user:password)。空なら仕様ページで配られている共通の鍵 */
  tadaupAuth: string
  /** imgbb の API キー(上げ先が imgbb のとき) */
  imgbbApiKey: string
  /** 最初から入れておく掲示板・板(packages/presets/sites.json)のうち、もう足したものの id。利用者が消したものを戻さないために覚える */
  presetsApplied: string[]
  /** 書き込むときにアカウント(BE など)を使うか。アカウントの id → 使うか。書いていなければ使う(登録してあれば) */
  postAccounts: Record<string, boolean>
  /** 書き込み欄をしまっておく(スレ表示が狭いときは、これに関係なく自動でしまう) */
  replyCollapsed: boolean
  /** 定型文。操作バーや ⋯ から、そのレスへのアンカーを付けてすぐ書き込む */
  quickPhrases: string[]
  /** 書き込み欄の欄ごとの履歴(Twinkle の欄ごとのクリップボードにあたる)。名前・メールは書き込むたびに覚え、本文の控えは手で保存する */
  fieldHistory: FieldHistory
  /**
   * レスの操作バーに並べるもの(左から順)。'reply' | 'copy' | 'ng' | 'tree' | 'more'(⋯) | 'phrase:定型文'。
   * 全部外すとバーは出ない。前の postToolbar(⋯ はいつも出していた)は migrateOld で 'more' を足して読み替える
   */
  postToolbar2: string[]
  /** キー操作の割り当て(変えたものだけ。足りない操作は既定の割り当てを使う) */
  keymap: Partial<Keymap>
  /** スレ表示・スレ一覧の操作ボタンの置き場所(変えたものだけ) */
  barLayout: BarLayout
  /** スマホのボタンの配置(PC とは別。既定も別) */
  mobileBarLayout: BarLayout
  /** ボタンの並び(画面ごとの操作 id の順。並べ替えたときだけ持つ)。スマホは PC と別 */
  barOrder: BarOrder
  mobileBarOrder: BarOrder
  /** 浮かせるボタンの四隅の積み方(PC だけ。変えた隅だけ持ち、ない隅は縦に積む) */
  fabStack: FabStack
  /** 一番下へ(bottom)の既定を右下に浮かせるボタンへ改めたときの、配置の読み替え(utils/toolbar.ts の migrateBarLayout)を済ませた(端末ごと) */
  barLayoutFabMigrated: boolean
  /** 設定画面で、高度な設定も見せる(オフなら、よく使う項目だけ) */
  showAdvanced: boolean
  /** 差し色(ACCENTS のキー)。空ならテーマの色 */
  accent: string
  // ここからスマホ版と同じ設定(名前と意味は data/Prefs.kt と同じ)
  /** 動きを減らす(画面の移り方・新着の光り方などを省く) */
  reduceMotion: boolean
  /** 人気のレスの示し方 */
  heatStyle: HeatStyle
  ownStyle: OwnStyle
  /** クイックセットアップ(配色・レスの見た目・細かい表示・ボタンの配置を順に選ぶ画面)を済ませた印。PC は起動時に出さないので、いまは完了・スキップで 1 にするだけ(スマホ版と同じ鍵) */
  setupDone: number
  /** スレ一覧の行の形 */
  listShape: ListShape
  /** レスをダブルタップで返信(スマホ) */
  doubleTapReply: boolean
  /** PC: レスをダブルクリックしたときの操作(none なら何もしない。1 回の押しはアンカーツリー) */
  postDoubleClick: PostDoubleClick
  /** PC: レスを 1 回押したとき。tree はアンカーツリーを出す(今まで)、none は何もしない(ダブルクリックの操作で出す。うっかり押しでツリーが出ないように) */
  postClick: 'tree' | 'none'
  /** 振動で知らせる(ジェスチャー・引っぱって更新が決まったとき、長押しのメニュー。スマホ) */
  haptics: boolean
  /** 自分の配色(地・面・字・強調・未読・自分の 6 色。CustomScheme の JSON)。空なら作っていない */
  customScheme: string
  /** 保存した見た目のテーマ(ui/lookTheme.ts) */
  lookThemes: LookTheme[]
  /** 選んでいる見た目のテーマのキー("preset:…"・"saved:名前") */
  lookThemeKey: string
  /** レスの頭の日時の出し方(utils/displayDate.ts) */
  dateStyle: DateStyle
  /** レスの頭の ID を短く出す(先頭の 6 文字。「ID:」も省く) */
  idShort: boolean
  // 書き込み(最後に使った名前とメールを覚えておく)
  postName: string
  postMail: string
}

/** 知らせの種類(設定 → 通知 でオン・オフ。アイコンから決める) */
export type NotifyKind = 'reply' | 'fav' | 'keyword' | 'update'
export const NOTIFY_KINDS: { key: NotifyKind; name: string; note: string }[] = [
  { key: 'reply', name: 'あなた宛てのレス', note: '開いているスレで、自分の書き込みにアンカーが付いたとき' },
  { key: 'fav', name: 'お気に入りのスレの新着', note: 'お気に入りのスレに新しいレスが付いたとき(自動更新の間隔で確かめる)' },
  { key: 'keyword', name: 'キーワードに合うスレ', note: 'お気に入り板に、キーワードに合うスレが立ったとき' },
  { key: 'update', name: '新しい版', note: 'アプリの新しい版が出たとき(起動時に 1 日 1 回確かめる)' },
]
/** 知らせのアイコン → 種類(notify() が設定を見て止めるのに使う) */
export const NOTIFY_KIND_BY_ICON: Record<string, NotifyKind> = { alternate_email: 'reply', bookmark: 'fav', sell: 'keyword', system_update: 'update' }

/** ID の位置: 日時の後ろ(頭の中)/ レスの右上(頭の右端)/ レスの右下(本文の下の右端) */
export type IdPosition = 'header' | 'topRight' | 'bottomRight'
export const ID_POSITIONS: { key: IdPosition; name: string }[] = [
  { key: 'header', name: '日時の後ろ' },
  { key: 'topRight', name: 'レスの右上' },
  { key: 'bottomRight', name: 'レスの右下' },
]

/** PC: マウスジェスチャーを何を押しながら動かすか */
/** PC: 画像ビューワーを閉じるマウスのボタン */
export type LightboxCloseClick = 'right' | 'middle' | 'none'
export const LIGHTBOX_CLOSE_CLICKS: { key: LightboxCloseClick; name: string }[] = [
  { key: 'right', name: '右クリック' },
  { key: 'middle', name: '中クリック(ホイール押し)' },
  { key: 'none', name: '使わない' },
]

export type MouseGestureTrigger = 'ctrl' | 'right'
export const MOUSE_GESTURE_TRIGGERS: { key: MouseGestureTrigger; name: string }[] = [
  { key: 'ctrl', name: 'Ctrl を押しながら' },
  { key: 'right', name: '右ボタンを押しながら' },
]

/** 書き込み欄の欄ごとの履歴。names・mails は直近 10 件、snippets(本文の控え)は 20 件まで */
/** 欄ごとのクリップボードの 1 件。k は id / name / mail / body、t は文字 */
export interface FieldClip {
  k: 'id' | 'name' | 'mail' | 'body'
  t: string
}
export interface FieldHistory {
  names: string[]
  mails: string[]
  snippets: string[]
  /** レスの ID・名前・本文・メールをコピーしたもの(新しい順、CLIPS_MAX まで)。本文の欄には全部、名前・メールの欄にはその種類だけを出す。前の版の保存にはない */
  clips?: FieldClip[]
}
export const EMPTY_FIELD_HISTORY: FieldHistory = { names: [], mails: [], snippets: [], clips: [] }
export const CLIPS_MAX = 30
/** コピーしたものを欄ごとのクリップボードの先頭に(同じ種類・同じ文字は 1 つに。空は入れない) */
export function addClip(h: FieldHistory, k: FieldClip['k'], t: string): FieldHistory {
  if (!t.trim()) return h
  return { ...h, clips: [{ k, t }, ...(h.clips ?? []).filter((c) => !(c.k === k && c.t === t))].slice(0, CLIPS_MAX) }
}
/** 種類の短い名前(クリップボード履歴の札) */
export const clipKindName = (k: FieldClip['k']) => ({ id: 'ID', name: '名前', mail: 'メール', body: '本文' })[k]
export const FIELD_HISTORY_MAX = 10
export const SNIPPETS_MAX = 20
/** 履歴の先頭に入れる(同じものは 1 つに。空は入れない) */
export function pushRecent(list: string[], v: string, max = FIELD_HISTORY_MAX): string[] {
  if (v.trim() === '') return list
  return [v, ...list.filter((x) => x !== v)].slice(0, max)
}

export const DEFAULT_SETTINGS: AppSettings = {
  scheme: 'indigo',
  followOsTheme: true,
  darkScheme: 'soft-dark',
  lightScheme: 'light-gray',
  postStyle: 'card',
  styleOptions: {},
  fontPx: 16,
  contentBasePx: 16,
  mobileContentBasePx: 14,
  mobileFontPx: 14,
  listFontPx: 0,
  postBodyPx: 0,
  replyFontPx: 0,
  postHeadPx: 0,
  listPadPx: -1,
  postPadPx: -1,
  postLineHeight: 0,
  osNotify: true,
  notifySound: true,
  notifySoundPath: '',
  notificationLog: [],
  headerPx: 0,
  footerPx: 0,
  barFontPx: 0,
  thumbLoad: 'always',
  fontFamily: 'system',
  customFont: '',
  userFontName: '',
  threadPanelWidth: 420,
  sidebarWidth: 256,
  sidebarOrder: SIDEBAR_ITEMS.map((i) => i.key),
  // PC: URL を開くは、上の帯にアドレス欄があるので既定では出さない(設定 → ボタンの配置 → 左のメニューの項目 で出す)。
  // スマホの幅(Web のスマホ表示など)はアドレス欄がないので、スマホのアプリと同じく下に固定して出す
  sidebarHidden: isMobile ? [] : ['url'],
  threadSearchSources: ['favorites'],
  // 未読とスレ検索は下(通知・設定の上)に固定(2026-12-13 本人の方針。スマホの左のメニューと同じ)
  sidebarPinned: isMobile ? ['unread', 'search', 'url'] : ['unread', 'search'],
  threadHeaderHeight: 0,
  listHeaderHeight: 0,
  listFooterHeight: 0,
  confirmDeleteLog: true,
  postDeleteKey: '',
  backgroundImage: '',
  backgroundOpacity: 1,
  panelOpacity: PANEL_OPACITY_DEFAULT,
  backgroundListOpacity: PANEL_OPACITY_DEFAULT,
  backgroundOnList: true,
  sidebarCollapsed: false,
  replyLayout: 'bottom',
  replyHeight: 170,
  replyWidth: 380,
  lastBoardUrl: 'https://bbs.eddibb.cc/liveedge/',
  threadSort: 'subject',
  unreadFirst: false,
  listTabs: ['unread', 'momentum', 'newest'],
  threadToolbar: ['favorite', 'copy', 'ng', 'deleteLog'],
  pastTabs: ['unread', 'history', 'fav', 'posts', 'uploads'],
  pastTabsPosition: 'footer',
  listPageSize: 100,
  boardMeta: {},
  keywords: [],
  keywordAuthors: [],
  keywordBandsCollapsed: [],
  keywordRules: [],
  keywordRulesMigrated: false,
  keywordBands: true,
  paneMode: 'auto',
  boardVisits: {},
  tabsEnabled: true,
  openInNewTab: true,
  tabWheelSwitch: false,
  tabFixedWidth: false,
  tabWrap: false,
  lightboxCloseClick: 'right',
  openTabs: [],
  activeTab: '',
  tabGroups: [],
  tabLayout: 'top',
  tabSideWidth: 240,
  tabSideCollapsed: false,
  openPosition: 'unread',
  anchorPopup: 'click',
  postThumbSize: 80,
  listThumbScale: 1,
  blurGross: true,
  grossWords: ['グロ'],
  showMinimap: true,
  showRefreshFab: true,
  hideBarsOnScroll: true,
  showLinkPreview: true,
  openLinksInApp: isMobile,
  omitNoname: !isMobile,
  tidyBlankLines: true,
  urlShorten: true,
  showNextCandidatesAtEnd: true,
  showNextUnreadAtEnd: true,
  idStyle: 'none',
  highlightOp: true,
  imageSaveDir: '',
  imageSaveName: '{filename}',
  autoRefreshSec: 0,
  autoScrollOnNew: true,
  liveRefreshSec: LIVE_REFRESH_DEFAULT,
  liveScrollSpeed: LIVE_SPEED_DEFAULT,
  favCheckMin: 5,
  keywordWatchMin: 10,
  keywordWatchSince: {},
  ngRules: [],
  ngMode: 'aborn',
  autoNg: true,
  // AI NG(2026-12-20 に消した。互換のためだけの項目)
  aiNgEnabled: false,
  aiNgRules: [],
  aiNgOverrides: {},
  // Web(hono-bbs)のスマホ表示に合わせた割り当て
  swipeGestures: {
    // →↑ は一番下へ・→↓ は先頭へ(引っぱる向きに動く)
    list: { right: 'drawer', left: 'forward', 'right,up': 'bottom', 'right,down': 'top', 'left,down': 'refresh', 'left,up': 'reply' },
    // スマホはタブを使わない(→ の「戻る」が閉じるのと同じ)ので、←↑ はログを削除して閉じる
    thread: { right: 'back', left: 'reply', 'right,up': 'bottom', 'right,down': 'top', 'left,down': 'refresh', 'left,up': 'deleteLog' },
  },
  gestureSensitivity: 3,
  // 上 先頭へ・下 一番下へ・右上 更新・左上 すべてのタブを閉じる・左下 設定を開く。ほかは空
  idPosition: 'topRight',
  watchoiShort: true,
  nameSubtle: true,
  iconFromWatchoi: true,
  notifyKinds: {},
  historyCheckMin: 0,
  lastUpdateCheckAt: 0,
  autoUpdate: true,
  mouseGestures: { n: 'top', s: 'bottom', ne: 'refresh', nw: 'closeAllTabs', sw: 'settings' },
  mouseGestureEnabled: false,
  mouseGestureTrigger: 'ctrl',
  mouseGesturePie: true,
  logRetentionDays: 90,
  lastLogPruneAt: 0,
  groupNg: true,
  uploadMaxDimension: 2560,
  uploadHost: DEFAULT_UPLOAD_HOST,
  uploadHostChosen: false,
  tadaupAuth: '',
  imgbbApiKey: '',
  presetsApplied: [],
  replyCollapsed: false,
  postAccounts: {},
  quickPhrases: [],
  fieldHistory: EMPTY_FIELD_HISTORY,
  postToolbar2: ['reply', 'copy', 'ng', 'more'],
  keymap: {},
  barLayout: {},
  mobileBarLayout: {},
  barOrder: {},
  mobileBarOrder: {},
  fabStack: {},
  barLayoutFabMigrated: false,
  showAdvanced: false,
  accent: '',
  reduceMotion: false,
  heatStyle: 'left',
  ownStyle: 'right',
  setupDone: 0,
  listShape: 'normal',
  doubleTapReply: false,
  postDoubleClick: 'none',
  postClick: 'tree',
  haptics: true,
  customScheme: '',
  lookThemes: [],
  lookThemeKey: '',
  // スマホは頭を短く(スマホ版と同じ。年と秒の下の桁を省く・ID は 6 文字)
  dateStyle: isMobile ? 'md_hm' : 'full',
  idShort: false,
  postName: '',
  postMail: '',
}

export const COLOR_SCHEMES: { key: ColorScheme; name: string; accent: string; border: string }[] = [
  { key: 'indigo', name: 'インディゴ', accent: '#7566e6', border: '#242933' },
  { key: 'amber-teal', name: 'アンバー×ティール', accent: '#e0993f', border: '#2a3247' },
  // 専ブラで足した、コントラストを抑えた配色(app.css)
  { key: 'soft-dark', name: 'ダーク', accent: '#8b93d9', border: '#343a44' },
  // レスの見た目のスタイル(Discord 風・LINE 風)と組み合わせる配色と、夜用の真っ黒
  { key: 'discord-dark', name: 'Discord ダーク', accent: '#5865f2', border: '#29292d' },
  { key: 'line-light', name: 'LINE ライト', accent: '#06c755', border: '#dfe2e7' },
  { key: 'oled', name: '真っ黒', accent: '#7aa2ff', border: '#222222' },
  // スマホ版で足した配色
  { key: 'gray', name: 'グレー', accent: '#dcdcdc', border: '#232323' },
  // ライトはライトグレー。ほかの明るい配色と夜間は withoutOldLight で読み替える
  { key: 'light-gray', name: 'ライト', accent: '#4e5a68', border: '#d2d2d4' },
  { key: 'nord', name: 'Nord', accent: '#88c0d0', border: '#3b4252' },
  { key: 'contrast', name: 'ハイコントラスト', accent: '#ffd400', border: '#5c5c5c' },
  { key: 'line-dark', name: 'LINE ダーク', accent: '#06c755', border: '#323a45' },
  { key: 'x-dim', name: 'X(Twitter)ディム', accent: '#1d9bf0', border: '#38444d' },
  { key: 'mono', name: 'モノクロ', accent: '#e8e8e8', border: '#2e2e2e' },
]

/**
 * 顔文字用の予備フォント(app.css)。日本語フォントで描けない「文字 + 重ねる記号」の組(･᷄ など)を描く。
 * どのフォントでも、日本語フォントのすぐ後ろ(sans-serif の前)に置く
 */
const KAOMOJI_FALLBACK = "'BBS Kaomoji Fallback'"
/**
 * 絵文字: OS の絵文字フォント(Windows / mac / Linux)を先に、同梱の予備(Twemoji の Mozilla 版。app.css の @font-face)をあとに。
 * OS にない絵文字(Windows 10 にはない新しいもの)だけが予備で描かれる
 */
const EMOJI_FALLBACK = "'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', 'OBB Emoji'"

/** 用意したフォント(Web フォントは host/fonts.ts が読む)。ゴシック → 丸ゴシック → 明朝 の順。名前は見本に使う(設定のドロップダウンはそのフォントで描く) */
export const FONT_FAMILIES: { key: Exclude<FontFamily, 'custom' | 'file'>; name: string; css: string }[] = [
  { key: 'noto', name: 'Noto Sans JP', css: `'Noto Sans JP Variable', 'Noto Sans JP', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'biz-ud', name: 'BIZ UDPゴシック', css: `'BIZ UDPGothic', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  // Windows に入っている BIZ UDPゴシックは画面表示向けの調整(ヒンティング)が効いていて、小さい字もガタつきにくい
  {
    key: 'system',
    name: 'Windows 標準(BIZ UDPゴシック)',
    css: `'BIZ UDPGothic', 'Yu Gothic UI', 'Meiryo UI', 'Noto Sans CJK JP', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif`,
  },
  { key: 'm-plus-1p', name: 'M PLUS 1p', css: `'M PLUS 1p', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'm-plus-2', name: 'M PLUS 2', css: `'M PLUS 2 Variable', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'zen-kaku', name: 'Zen Kaku Gothic New', css: `'Zen Kaku Gothic New', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'ibm-plex', name: 'IBM Plex Sans JP', css: `'IBM Plex Sans JP', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'murecho', name: 'Murecho', css: `'Murecho Variable', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'sawarabi', name: 'さわらびゴシック', css: `'Sawarabi Gothic', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'm-plus-rounded', name: 'M PLUS Rounded 1c(丸ゴシック)', css: `'M PLUS Rounded 1c', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'zen-maru', name: 'Zen Maru Gothic(丸ゴシック)', css: `'Zen Maru Gothic', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'kosugi-maru', name: 'Kosugi Maru(丸ゴシック)', css: `'Kosugi Maru', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, sans-serif` },
  { key: 'noto-serif', name: 'Noto Serif JP(明朝)', css: `'Noto Serif JP Variable', 'Noto Serif JP', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, serif` },
  { key: 'biz-ud-mincho', name: 'BIZ UDP明朝', css: `'BIZ UDPMincho', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, serif` },
  { key: 'shippori-mincho', name: 'しっぽり明朝', css: `'Shippori Mincho', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, serif` },
  { key: 'zen-old-mincho', name: 'Zen Old Mincho(明朝)', css: `'Zen Old Mincho', ${KAOMOJI_FALLBACK}, ${EMOJI_FALLBACK}, serif` },
]

const DARK_SCHEMES = new Set<ColorScheme>(['indigo', 'amber-teal', 'soft-dark', 'discord-dark', 'oled', 'gray', 'nord', 'contrast', 'night', 'line-dark', 'x-dim', 'mono'])

/** 文字の大きさ(px)の設定の名前(スマホは PC と別に持つ)。文字の大きさを変える所は、どこもこれを使う */
export const FONT_PX_KEY = isMobile ? 'mobileFontPx' : 'fontPx'
/** px で決める文字の大きさ(スレ一覧・レスの本文・レスの頭)の幅。スマホ版と同じ */
export const FONT_PX_MIN = 8
export const FONT_PX_MAX = 32
/** 文字の倍率(画面全体・帯の文字)の幅と 1 段。スマホ版と同じ */
export const FONT_SCALE_MIN = 0.6
export const FONT_SCALE_MAX = 1.6
export const FONT_SCALE_STEP = 0.05
/** 倍率の幅を、1 倍が base px のときの px に直す(px で持つ設定のスライダー用) */
export function scaledPxRange(base: number): { min: number; max: number; step: number } {
  const px = (scale: number) => Math.round(base * scale * 100) / 100
  return { min: px(FONT_SCALE_MIN), max: px(FONT_SCALE_MAX), step: px(FONT_SCALE_STEP) }
}
/** 基本の文字の大きさの幅(px) */
// PC の基本の文字は px で決めるので、ほかの文字と同じ幅にする(倍率だと下限が 9.6 までで、今より狭くなる)
export const SCREEN_PX_RANGE = isMobile ? scaledPxRange(DEFAULT_SETTINGS[FONT_PX_KEY]) : { min: FONT_PX_MIN, max: FONT_PX_MAX, step: 1 }
/** 行間(倍)・上下の余白(px)・帯の高さ(px)の幅。スマホ版と同じ */
export const LINE_HEIGHT_MIN = 1
export const LINE_HEIGHT_MAX = 3
export const PAD_PX_MAX = 40
export const BAR_PX_MIN = 32
export const HEADER_PX_MAX = 120
export const FOOTER_PX_MAX = 110
/** レスの本文・頭、スレ一覧の、決めていないときの大きさ(px)。基本の文字(メニュー・ボタン・ポップアップなどの部品だけ)から切り離す */
/** 書き込み欄の本文の、決めていないときの文字の大きさ(px)。入力欄の text-sm(基本の文字の 0.875 倍)と同じ */
export function replyFontDefaultPx(s: AppSettings): number {
  return Math.round(baseFontPx(s) * 0.875)
}

export function contentFontPx(s: AppSettings): number {
  return isMobile ? s.mobileContentBasePx || DEFAULT_SETTINGS.mobileContentBasePx : s.contentBasePx || DEFAULT_SETTINGS.contentBasePx
}
/** スレ一覧の画像・アイコンの zoom。基本の文字の分を打ち消す */
export function listUnzoom(base: number, content: number): string {
  return String(base / (isMobile ? content : 16))
}
/** いまの基本の文字の大きさ(px) */
export function baseFontPx(s: AppSettings): number {
  return s[FONT_PX_KEY] || DEFAULT_SETTINGS[FONT_PX_KEY]
}

/**
 * 差し色(スマホのアプリ・hono-bbs の web と同じ 8 色)。明るい配色と暗い配色で濃さを変える(どちらの地でも押せる所の字として読めるように)
 */
/** 配色のファイルから読んだ差し色のキー。知らないものは「テーマの色」に */
export function accentKeyOf(k?: string): string {
  return k && ACCENTS.some((a) => a.key === k) ? k : ''
}

export const ACCENTS: { key: string; name: string; light: string; dark: string }[] = [
  { key: 'indigo', name: '藍', light: '#4757c9', dark: '#8f9bf5' },
  { key: 'blue', name: '青', light: '#1f6fd1', dark: '#6aa9f0' },
  { key: 'teal', name: '青緑', light: '#0e8a7e', dark: '#4fcdbe' },
  { key: 'green', name: '緑', light: '#2e8b3e', dark: '#6ccb7a' },
  { key: 'orange', name: '橙', light: '#c8641a', dark: '#f29a55' },
  { key: 'red', name: '朱', light: '#c9423a', dark: '#f07b72' },
  { key: 'pink', name: '桃', light: '#c23f7e', dark: '#f08dba' },
  { key: 'purple', name: '紫', light: '#7e4fc4', dark: '#b792f2' },
]

/** いま <html> に入っている差し色(同じなら入れ直さない) */
let accentApplied: string | undefined

/** 差し色を <html> に入れる(選んでいなければテーマの色に戻す)。塗った上の字は、白と黒のうち差の大きいほう */
function applyAccent(key: string, dark: boolean) {
  const sig = `${key}|${dark}`
  if (sig === accentApplied) return
  accentApplied = sig
  const root = document.documentElement
  const a = ACCENTS.find((x) => x.key === key)
  const props = ['--c-accent', '--c-accent-hover', '--c-accent-text', '--c-accent-wash']
  if (!a) {
    for (const p of props) root.style.removeProperty(p)
    return
  }
  const c = dark ? a.dark : a.light
  root.style.setProperty('--c-accent', c)
  root.style.setProperty('--c-accent-hover', `color-mix(in srgb, ${c} 85%, ${dark ? '#ffffff' : '#000000'})`)
  root.style.setProperty('--c-accent-text', onColor(c))
  root.style.setProperty('--c-accent-wash', `color-mix(in srgb, ${c} ${dark ? 18 : 12}%, transparent)`)
}

/** 暗い配色か(OS のダーク・ライトに合わせるとき、どちら用かを見分ける) */
export function isDarkScheme(scheme: ColorScheme): boolean {
  return scheme === 'custom' ? customDark : DARK_SCHEMES.has(scheme)
}
/** 自分の配色が暗いか(地の明るさで決まる。apply で入れる) */
let customDark = false
/** 自分の配色で、<html> に直に入れた CSS 変数(配色を変えたら外す) */
let customApplied: string[] = []
/** customApplied のもとになった設定(同じなら入れ直さない) */
let customAppliedSig = ''

/** OS がダークモードか */
const osDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches

/** いま使うテーマ。OS に合わせるなら、OS のダーク・ライトで選んでおいた方 */
export function effectiveScheme(s: AppSettings): ColorScheme {
  if (!s.followOsTheme) return withoutOldLight(s.scheme)
  return osDark() ? withoutOldLight(s.darkScheme) : withoutOldLight(s.lightScheme)
}

/**
 * 今は選べない配色の保存値(設定の読み込みや、古い設定ファイル)を、いちばん近い配色にする。
 * 明るいものはライトグレー、夜間(暖色)はダーク
 */
function withoutOldLight(scheme: ColorScheme): ColorScheme {
  if (scheme === 'light' || scheme === 'soft-light' || scheme === 'sepia' || scheme === 'discord-light' || scheme === '2ch-classic') return 'light-gray'
  if (scheme === 'night') return 'soft-dark'
  return scheme
}

/**
 * 消した・まとめた設定の保存値を、いまの設定に写す(古い値は読んだあと使わない。DB の行は残っても害がない)
 */
export function migrateOld(saved: Record<string, unknown>): Partial<AppSettings> {
  const out: Partial<AppSettings> = {}
  // 文字の大きさ: 5 段階(fontSize・mobileFontSize)は px に写す(px を決めていなければ)
  const steps: { from: string; to: 'fontPx' | 'mobileFontPx'; px: number[] }[] = [
    { from: 'fontSize', to: 'fontPx', px: [13, 14, 16, 18, 20] },
    { from: 'mobileFontSize', to: 'mobileFontPx', px: [12, 13, 14, 16, 18] },
  ]
  for (const { from, to, px } of steps) {
    const n = saved[from]
    if (!saved[to] && typeof n === 'number' && px[n - 1]) out[to] = px[n - 1]
  }
  // サムネイルを出さない → 読み込まない
  if (saved.thumbLoad === undefined && saved.showThumbnails === false) out.thumbLoad = 'never'
  // 空行の整え方 2 つ → 1 つ(どちらかがオンならオン)
  if (saved.tidyBlankLines === undefined && (saved.collapseBlankLines !== undefined || saved.trimTrailingBlank !== undefined)) {
    out.tidyBlankLines = !!(saved.collapseBlankLines || saved.trimTrailingBlank)
  }
  // ID の見せ方 4 つ(色・赤く・模様・立てた人の模様)→ 1 つ
  if (saved.idStyle === undefined) {
    if (saved.showIdenticon || saved.threadAuthorIcon) out.idStyle = 'icon'
    else if (saved.idColor || saved.idHeat) out.idStyle = 'color'
  }
  // 人気のレス「示さない」は左の帯に読み替える
  if (saved.heatStyle === 'none') out.heatStyle = 'left'
  // 自分の帯の側は、前は「人気の帯と反対」で決めていた(試しの版の auto も)。今と同じ側になるよう写す
  // (heatStyle を保存していない = 既定の左 なら、既定の right のままでよい。バックアップの一部だけの読み込みで足さないように)
  // 前の決め方: 人気が左の帯なら自分は右、それ以外(右の帯・本文の色)なら左
  if (saved.ownStyle === 'auto' || (saved.ownStyle === undefined && saved.heatStyle !== undefined)) out.ownStyle = saved.heatStyle === 'left' ? 'right' : 'left'
  // レスの操作バー: 前は ⋯ をいつも出していたので、'more' を足して新しい鍵へ
  if (saved.postToolbar2 === undefined && Array.isArray(saved.postToolbar)) {
    out.postToolbar2 = [...saved.postToolbar.filter((x): x is string => typeof x === 'string'), 'more']
  }
  return out
}

/**
 * 古い形(向きの並び。left・right,up など)のマウスジェスチャーを、8 方向の円盤(n・e・…)に読み替える。
 * 1 つの向きだけの割り当ては同じ方向に移し、折れ曲がる並びは捨てる。円盤の形の割り当てはそのまま
 */
function migrateMouseGestures(g: Record<string, string> | undefined): Record<string, string> {
  if (!g) return DEFAULT_SETTINGS.mouseGestures
  const dirs = new Set(['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'])
  if (Object.keys(g).every((k) => dirs.has(k))) return g
  const old: Record<string, string> = { up: 'n', down: 's', left: 'w', right: 'e' }
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(g)) if (old[k] && v) out[old[k]] = v
  return Object.keys(out).length > 0 ? out : DEFAULT_SETTINGS.mouseGestures
}

/** スレ表示の ←↑「タブを閉じる」の保存値(スマホにはタブがない)は、既定の「ログを削除して閉じる」に読み替える */
function withoutOldGestures(g: AppSettings['swipeGestures']): AppSettings['swipeGestures'] {
  return g.thread?.['left,up'] === 'closeTab' ? { ...g, thread: { ...g.thread, 'left,up': 'deleteLog' } } : g
}

/**
 * 今はない値を今の値に読み替える。s にある項目だけを返す(設定の読み込みと、書き出したファイルの読み込みで使う)
 */
/** 開いているスレの自動更新の選択肢(秒。0 はしない。スマホ版と同じ)。自由な数は入れさせない(1 秒ごとのような設定が掲示板の負担になる) */
export const AUTO_REFRESH_SECS = [0, 5, 10, 20, 30, 60] as const

/** 前の版で自由に入れた間隔を、選択肢のうち同じか長い方の一番近いものに寄せる(画面の見た目と実際の間隔を合わせる) */
export function snapAutoRefresh(v: number): number {
  if (!(v > 0)) return 0
  return AUTO_REFRESH_SECS.find((n) => n >= v) ?? AUTO_REFRESH_SECS[AUTO_REFRESH_SECS.length - 1]
}

/** 左のメニューの並びの設定 */
const SIDEBAR_LAYOUT_KEYS = ['sidebarOrder', 'sidebarHidden', 'sidebarPinned'] as const
/** 0.2.0 までの左のメニューの既定(変えた人の見え方を保つため) */
const OLD_SIDEBAR_DEFAULTS: Record<(typeof SIDEBAR_LAYOUT_KEYS)[number], SidebarKey[]> = {
  sidebarOrder: ['favboards', 'fav', 'history', 'uploads', 'search', 'url'],
  sidebarHidden: ['search'],
  sidebarPinned: [],
}

export function migrateValues(s: Partial<AppSettings>): Partial<AppSettings> {
  const out: Partial<AppSettings> = {}
  // 今はない「タイムライン(X 風)」は、いちばん近い Discord 風に
  if (s.postStyle !== undefined) out.postStyle = (s.postStyle as string) === 'timeline' ? 'discord' : s.postStyle
  // 0.1.18 で上げ先の既定を Pixhost に改めた(catbox・サイトの画面で上げるものはなくなった)。利用者が自分で選ぶまでは、前の上げ先が残っていても既定にする
  if (s.uploadHost !== undefined) out.uploadHost = s.uploadHostChosen ? migrateUploadHost(s.uploadHost as string) : DEFAULT_UPLOAD_HOST
  for (const k of ['scheme', 'lightScheme', 'darkScheme'] as const) {
    const v = s[k]
    if (v !== undefined) out[k] = withoutOldLight(v)
  }
  if (s.swipeGestures !== undefined) out.swipeGestures = withoutOldGestures(s.swipeGestures)
  if (s.mouseGestures !== undefined) out.mouseGestures = migrateMouseGestures(s.mouseGestures)
  // 0.2.0 でキー操作の「前回読んだところへ」の鍵を unread → lastRead に改めた(ジェスチャーの「未読を開く」unread とぶつかっていた)
  if (s.keymap !== undefined && Object.hasOwn(s.keymap, 'unread')) {
    const { unread, ...rest } = s.keymap as Record<string, string[]>
    out.keymap = { ...(rest as Partial<Keymap>), ...(!Object.hasOwn(rest, 'lastRead') && { lastRead: unread }) }
  }
  if (s.liveRefreshSec !== undefined) out.liveRefreshSec = clampLiveRefresh(s.liveRefreshSec)
  if (s.autoRefreshSec !== undefined) out.autoRefreshSec = snapAutoRefresh(s.autoRefreshSec)
  if (s.liveScrollSpeed !== undefined) out.liveScrollSpeed = clampLiveSpeed(s.liveScrollSpeed)
  if (s.styleOptions !== undefined) out.styleOptions = cleanStyleOptions(s.styleOptions)
  return out
}

/**
 * テーマを選んだときに変える設定。OS に合わせているときは、暗い配色ならダーク用に、明るい配色ならライト用にする
 */
export function pickScheme(s: AppSettings, key: ColorScheme): Partial<AppSettings> {
  if (!s.followOsTheme) return { scheme: key }
  return isDarkScheme(key) ? { darkScheme: key } : { lightScheme: key }
}

/**
 * 表示スタイルのメニューで配色を選んだとき。選んだ配色がすぐ見えるようにする:
 * OS に合わせていて、いまの OS と明るさの違う配色を選んだら(OS がダークのときに LINE ライトなど)、合わせるのをやめてその配色にする
 */
export function pickSchemeNow(s: AppSettings, key: ColorScheme): Partial<AppSettings> {
  if (s.followOsTheme && isDarkScheme(key) !== osDark()) return { followOsTheme: false, scheme: key }
  return pickScheme(s, key)
}

function apply(s: AppSettings, o: { font?: boolean } = {}) {
  const root = document.documentElement
  // 自分の配色を選んでいても、作っていなければ(読めなければ)ダークにしておく
  const custom = parseCustom(s.customScheme)
  if (custom) customDark = isCustomDark(custom)
  const want = effectiveScheme(s)
  const scheme: ColorScheme = want === 'custom' && !custom ? 'soft-dark' : want
  root.setAttribute('data-scheme', scheme)
  root.classList.toggle('dark', isDarkScheme(scheme))
  // 自分の配色: 6 色から作った色を <html> に直に入れる(テーマの CSS のどの指定よりも強い)。差し色を選んでいれば、強調の色はそちら。
  // 入れ直すと文書全体のスタイルを計算し直すので、変わったときだけ(apply はタブの切り替えなどでも走る)
  const customSig = scheme === 'custom' && custom ? `${s.customScheme}|${effectivePostStyle(s) === 'line'}|${s.accent}` : ''
  const customChanged = customSig !== customAppliedSig
  if (customChanged) {
    for (const n of customApplied) root.style.removeProperty(n)
    customApplied = []
    customAppliedSig = customSig
    // 強調の色は差し色と同じ変数なので、続けて入れ直す
    accentApplied = undefined
  }
  applyAccent(s.accent, isDarkScheme(scheme))
  if (customChanged && scheme === 'custom' && custom) {
    const vars: Record<string, string> = customVars(custom)
    if (effectivePostStyle(s) === 'line') vars['--c-thread-view-bg'] = customLineBg(custom)
    for (const [n, v] of Object.entries(vars)) {
      if (s.accent && n.startsWith('--c-accent') && !n.startsWith('--c-accent-self')) continue
      root.style.setProperty(n, v)
      customApplied.push(n)
    }
  }
  // カード・Discord 風はトーナル(面の濃淡)、専ブラ風は枠線(色の面なし)の部品の見た目にする
  root.setAttribute('data-pattern', effectivePostStyle(s) === 'classic' ? 'bordered' : 'tonal')
  root.setAttribute('data-post-style', effectivePostStyle(s))
  root.setAttribute('data-density', effectiveDensity(s))
  root.toggleAttribute('data-reduce-motion', s.reduceMotion)
  setHaptics(s.haptics)
  const base = baseFontPx(s)
  // 道具のウィンドウ(設定・NG)では、字の大きさは変えない(設定画面の字まで変わると、つまみの位置がずれて使いにくい)
  if (o.font !== false) root.style.fontSize = `${base}px`
  // スレ一覧・レスの本文・レスの頭の大きさ(px)。一覧と頭は中の字の大きさの比を保ったまま拡大・縮小する(zoom)。
  // 本文は字の大きさそのもの(サムネイルなどは大きさを変えない)
  const content = contentFontPx(s)
  root.style.setProperty('--list-zoom', String((s.listFontPx || content) / base))
  // スレ一覧の画像・アイコン(px で大きさを決めるもの)は、基本の文字の分を打ち消す
  root.style.setProperty('--list-unzoom', listUnzoom(base, content))
  root.style.setProperty('--post-head-zoom', String((s.postHeadPx || content) / base))
  root.style.setProperty('--post-body-size', `${s.postBodyPx || content}px`)
  root.style.setProperty('--reply-font-size', `${s.replyFontPx || replyFontDefaultPx(s)}px`)
  // スライダーの窓は、基本の文字を変えても大きさを変えない(打ち消す)
  root.style.setProperty('--dialog-zoom', isMobile ? '1' : String(16 / base))
  // ヘッダー・フッターの高さと文字(スマホ。文字は中身を比のまま拡大・縮小し、高さは拡大の分で割り戻して決めた高さに保つ)
  if (s.headerPx) root.style.setProperty('--header-height', `${s.headerPx}px`)
  else root.style.removeProperty('--header-height')
  if (s.footerPx) root.style.setProperty('--footer-bar-h', `${s.footerPx}px`)
  else root.style.removeProperty('--footer-bar-h')
  // 帯の字は基本の文字に従う(別に変える設定は持たない。barFontPx は古い保存の名残で読まない)
  root.style.setProperty('--bar-zoom', '1')
  if (s.postLineHeight) root.style.setProperty('--post-line-height', String(s.postLineHeight))
  else root.style.removeProperty('--post-line-height')
  // 余白(px)。決めていなければ、見た目・密度の既定のまま
  // --post-padding-y は既定のまま残す(スライダーの「元に戻す」が既定の値として読む)
  if (s.postPadPx >= 0) root.style.setProperty('--post-pad', `${s.postPadPx}px`)
  else root.style.removeProperty('--post-pad')
  if (s.listPadPx >= 0) {
    root.style.setProperty('--list-row-pad', `${s.listPadPx / 16}rem`)
    root.setAttribute('data-list-pad', '')
  } else {
    root.style.removeProperty('--list-row-pad')
    root.removeAttribute('data-list-pad')
  }
  const preset = FONT_FAMILIES.find((f) => f.key === s.fontFamily) ?? FONT_FAMILIES[0]
  // 用意した書体は host/fonts.ts が使えるようにする。自分で入れたファイルはその CSS を入れる
  if (s.fontFamily === 'file') ensureUserFont()
  else if (s.fontFamily !== 'custom') ensureFont(preset.key)
  // OS のフォント・自分のファイルにない文字(絵文字など)のために、既定のフォントを後ろに置く
  const css =
    s.fontFamily === 'custom' && s.customFont
      ? `'${s.customFont.replace(/'/g, "\\'")}', ${FONT_FAMILIES[0].css}`
      : s.fontFamily === 'file'
        ? `'OBB User Font', ${FONT_FAMILIES[0].css}`
        : preset.css
  root.style.setProperty('--app-font', css)
  // 背景画像がないときは透かさない(透かしても後ろは地の色なので、薄く見えるだけ)
  for (const v of THREAD_ALPHA_VARS) root.style.setProperty(v, String(s.backgroundImage ? s.panelOpacity : 1))
  for (const v of LIST_ALPHA_VARS) root.style.setProperty(v, String(s.backgroundImage && s.backgroundOnList ? s.backgroundListOpacity : 1))
  root.style.setProperty('--bg-image-opacity', String(s.backgroundOpacity))
  root.style.setProperty('--post-thumb-size', `${s.postThumbSize}px`)
  root.style.setProperty('--list-thumb-scale', String(s.listThumbScale))
}

/** 基本の文字の大きさを表す、applyCssVar の名前(変数ではなく <html> の font-size) */
export const ROOT_FONT_SIZE = 'font-size'

/** この画面(ウィンドウ)の変数(CSS)を書き換える(スライダーを動かしている間の見た目。data-* は属性) */
export function applyCssVar(name: string, value: string) {
  const root = document.documentElement
  if (name === ROOT_FONT_SIZE) root.style.fontSize = value
  else if (name.startsWith('data-')) root.setAttribute(name, value)
  else root.style.setProperty(name, value)
}

export type PaneMode = 'split' | 'single' | 'auto'

/**
 * before は NG(配列まるごとの項目)のときに渡す、value を作るもとになった配列。そこからの差分だけを今の値に重ねて保存し、同期へ積む。
 * 渡さないとき(設定の読み込み)は、消えた要素を全端末から消さない
 */
export type UpdateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K], before?: AppSettings[K]) => void

const REMOTE_SETTINGS_EVENT = 'obb-remote-settings'

/** 同期の適用で変わった設定を画面へ写す。DB へは適用が書いてあるので pendingWrites に入れない */
export function applyRemoteSettings(patch: Partial<AppSettings>): void {
  window.dispatchEvent(new CustomEvent(REMOTE_SETTINGS_EVENT, { detail: patch }))
  for (const [key, value] of Object.entries(patch)) void broadcast('settings-changed', { key, value })
}

/** 設定を変えてから DB に書くまで待つ時間 */
const SAVE_DELAY_MS = 400

/**
 * 設定を読み込み、変更を即座に画面へ反映して保存する。loaded は保存済みの値を読み終えたか。
 * opts.font: false なら、字の大きさは画面に当てない(道具のウィンドウ)。
 * 設定の変更は settings-changed でほかのウィンドウへ知らせ、ほかのウィンドウからの変更は受けて写す(DB に書くのは変えたウィンドウだけ)
 */
export function useSettings(store: LogStore | undefined, opts: { font?: boolean } = {}): [AppSettings, UpdateSetting, boolean] {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!store) return
    void store.getSettings().then((saved) => {
      // いまある項目だけを写し、消した項目は migrateOld で写す(写し先のない項目は捨てる)
      const known = Object.fromEntries(Object.entries(saved as Record<string, unknown>).filter(([k]) => k in DEFAULT_SETTINGS)) as Partial<AppSettings>
      // 基本の文字を本文から切り離す前に大きさを変えていた人は、見えていた大きさを本文の既定として引き継ぐ。
      // 既定のままの人も保存する(切り離したあとに変えた基本の文字を、次の起動で引き継がないように)
      for (const [content, font] of [['contentBasePx', 'fontPx'], ['mobileContentBasePx', 'mobileFontPx']] as const) {
        if (content in saved) continue
        const px = typeof known[font] === 'number' ? known[font] : DEFAULT_SETTINGS[content]
        known[content] = px
        void store.setSetting(content, px)
      }
      setSettings((s) => {
        const next = { ...s, ...known, ...migrateOld(saved as Record<string, unknown>) }
        const savedAny = saved as Record<string, unknown>
        // 前の形のキーワード(言葉の並び)を 1 度だけ keywordRules へ写す(写したあとに全部消しても、また写さないように印を残す)
        if (!next.keywordRulesMigrated) {
          if (next.keywordRules.length === 0) {
            const rules = migrateLegacyKeywords(next.keywords, next.keywordAuthors)
            if (rules.length > 0) {
              next.keywordRules = rules
              void store.setSetting('keywordRules', rules)
            }
          }
          next.keywordRulesMigrated = true
          void store.setSetting('keywordRulesMigrated', true)
        }
        // 一番下へを右下に浮かせるのを既定にした。︙ の中だけ(前の既定)に置いていた人も右下へ、帯に置いていた人はそのまま(1 度だけ。あとで ︙ に戻せるように)
        if (!next.barLayoutFabMigrated) {
          for (const k of ['barLayout', 'mobileBarLayout'] as const) {
            if (!(k in savedAny)) continue
            next[k] = migrateBarLayout(next[k])
            void store.setSetting(k, next[k])
          }
          next.barLayoutFabMigrated = true
          void store.setSetting('barLayoutFabMigrated', true)
        }
        // 試しの版の「下の隅の 1 つ上」は、同じ側の下の隅の上へ(隅は 1 か所にして、縦に積むようにした)
        for (const [lk, ok, mobile] of [['barLayout', 'barOrder', false], ['mobileBarLayout', 'mobileBarOrder', true]] as const) {
          const m = migrateFabUp(next[lk], next[ok], mobile)
          if (!m) continue
          next[lk] = m.layout
          next[ok] = m.order
          void store.setSetting(lk, m.layout)
          void store.setSetting(ok, m.order)
        }
        // 自分の帯の側(ownStyle)は migrateOld で前の決め方から写す。保存しておかないと起動のたびに写し直し、あとで人気の側を変えたときに自分の帯まで動くので 1 度書く
        if (!('ownStyle' in savedAny) || savedAny.ownStyle === 'auto') void store.setSetting('ownStyle', next.ownStyle)
        // 左のメニューの既定を改めた(未読・スレ検索を下に固定、URL を開くを隠す)。一度でも変えた人には、保存していない分を前の既定で書き留め、見え方を変えない
        if (SIDEBAR_LAYOUT_KEYS.some((k) => k in savedAny)) {
          for (const k of SIDEBAR_LAYOUT_KEYS) {
            if (k in savedAny) continue
            const old = OLD_SIDEBAR_DEFAULTS[k]
            ;(next as Record<string, unknown>)[k] = old
            void store.setSetting(k, old)
          }
        }
        return { ...next, ...migrateValues(next) }
      })
      setLoaded(true)
    })
  }, [store])

  useEffect(() => {
    apply(settings, opts)
    // opts は固定
  }, [settings])
  // まだ DB に書いていない NG の差分。ほかから来た値に重ねて、保存待ちの変更を画面から消さない
  const pendingNg = useRef<{ diff: NgDiff<NgRule>; at: number }[]>([])
  const ngNow = useRef(settings.ngRules)
  ngNow.current = settings.ngRules
  const withPendingNg = (rules: NgRule[]) => pendingNg.current.reduce((r, p) => applyNgDiff(r, p.diff), rules)
  // ほかのウィンドウで変えた設定を写す
  useEffect(() => {
    const off = onBroadcast<{ key: keyof AppSettings; value: unknown }>('settings-changed', ({ key, value }) => {
      if (key === 'ngRules') ngNow.current = withPendingNg(value as NgRule[])
      setSettings((s) => ({ ...s, [key]: key === 'ngRules' ? ngNow.current : (value as AppSettings[typeof key]) }))
    })
    const remote = (e: Event) => {
      const patch = (e as CustomEvent<Partial<AppSettings>>).detail
      if (patch.ngRules) ngNow.current = withPendingNg(patch.ngRules)
      // 同期が DB に書いた項目は、こちらの保存待ちの古い値で上書きしない(画面は同期の値なのに DB だけ古い値になった)。NG は差分で重ねるので別
      for (const k of Object.keys(patch) as (keyof AppSettings)[]) if (k !== 'ngRules') pendingWrites.current.delete(k)
      setSettings((s) => ({ ...s, ...patch, ...(patch.ngRules && { ngRules: ngNow.current }) }))
    }
    window.addEventListener(REMOTE_SETTINGS_EVENT, remote)
    return () => {
      window.removeEventListener(REMOTE_SETTINGS_EVENT, remote)
      void off.then((f) => f())
    }
  }, [])
  // 設定のウィンドウでスライダーを動かしている間の見た目(css-preview)を、メインの画面に映す(決めたら settings-changed で来る)
  useEffect(() => {
    if (opts.font === false) return
    const off = onBroadcast<{ name: string; value: string }>('css-preview', ({ name, value }) => applyCssVar(name, value))
    return () => void off.then((f) => f())
    // opts は固定
  }, [])
  // OS のダーク・ライトが切り替わったら、合わせて塗り直す
  useEffect(() => {
    if (!settings.followOsTheme) return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => apply(settings, opts)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [settings])

  // DB への保存は少し待ってまとめる(スライダーを動かすたび・1 文字打つたびに書かない)。同じ項目は最後の値だけ書く
  const pendingWrites = useRef(new Map<keyof AppSettings, unknown>())
  const writeTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const flush = useCallback(() => {
    if (writeTimer.current) clearTimeout(writeTimer.current)
    writeTimer.current = undefined
    if (!store) return
    const writes = [...pendingWrites.current.entries()]
    pendingWrites.current.clear()
    if (writes.length > 0) {
      // 許可リストの項目だけ送信待ちに積む。自動で書く項目(整理の時刻など)はここで弾かれる
      void (async () => {
        const prior = writes.some(([key]) => key === 'boardMeta') ? (await store.getSettings()).boardMeta : undefined
        await new UserOps(store).settingsWrite(writes.map(([key, value]) => ({ key, value, ops: settingOpsOf(key, value, prior) })))
      })().catch(backgroundError('設定の保存'))
    }
    if (pendingNg.current.length === 0) return
    const ng = pendingNg.current.splice(0)
    void (async () => {
      const ops = new UserOps(store)
      let saved: NgRule[] | undefined
      for (const p of ng) saved = await ops.ngChange(p.diff, p.at)
      // ほかの窓の変更と重ねた結果を、全部の窓へ揃える
      if (saved) {
        ngNow.current = withPendingNg(saved)
        const rules = ngNow.current
        setSettings((s) => ({ ...s, ngRules: rules }))
        void broadcast('settings-changed', { key: 'ngRules', value: saved })
      }
    })().catch(backgroundError('NG の保存'))
  }, [store])
  // 閉じるとき・裏に回ったときは、待っているぶんを書いてしまう
  useEffect(() => {
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [flush])
  const update = useCallback<UpdateSetting>(
    (key, value, before) => {
      if (key === 'ngRules') {
        const seen = (before ?? ngNow.current) as NgRule[]
        const diff = ngDiff(seen, value as NgRule[], todayDateString(), { keepRemoved: before === undefined })
        if (isEmptyNgDiff(diff)) return
        pendingNg.current.push({ diff, at: Date.now() })
        ngNow.current = applyNgDiff(ngNow.current, diff)
        const rules = ngNow.current
        setSettings((s) => ({ ...s, ngRules: rules }))
        void broadcast('settings-changed', { key, value: rules })
        if (!writeTimer.current) writeTimer.current = setTimeout(flush, SAVE_DELAY_MS)
        return
      }
      setSettings((s) => ({ ...s, [key]: value }))
      void broadcast('settings-changed', { key, value })
      pendingWrites.current.set(key, value)
      if (!writeTimer.current) writeTimer.current = setTimeout(flush, SAVE_DELAY_MS)
    },
    [flush],
  )

  // 選んだ書体の取得が終わったら切り替える。設定のウィンドウを閉じていても切り替わるよう、メインが受ける
  useEffect(() => {
    if (opts.font === false) return
    const off = onFontSwitch((key) => update('fontFamily', key as FontFamily))
    return () => void off.then((f) => f())
    // opts は固定
  }, [update])

  return [settings, update, loaded]
}
