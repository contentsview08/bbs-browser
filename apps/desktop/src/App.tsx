// 画面全体: サイドバー(板一覧)/ スレ一覧パネル / タブとスレ表示 の 3 カラム。
// データの流れはここに集め、見た目は components/ の各部品(web 版から移植)に任せる。
// ログは SQLite(LogStore)に保存し、開いたスレは手元のログを先に出してから差分を取りに行く。

import { loadErrorText } from './components/LoadFailed'
import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { getVersion, onBackButtonPress } from '@tauri-apps/api/app'
import { openUrl } from '@tauri-apps/plugin-opener'
import {
  allConnectors,
  createdAtOfKey,
  demoConnector,
  postNoInUrl,
  registerConnector,
  findConnector,
  siteDomain,
  type Board,
  type BoardInfo,
  type NewThreadInput,
  type Post,
  type PostConfirm,
  type PostInput,
  type PostResult,
  type SiteConfig,
  type ThreadSummary,
  type ListSort,
  type PostActionDef,
  searchServicesFor,
  type SearchService,
  archiveServicesFor,
  SEARCH_SERVICES,
  searchFf5ch,
} from '@bbs-browser/connectors'
import {
  type AccountRecord,
  type BoardFolder,
  applyFetch,
  type FavoriteThreadEntry,
  type HistoryEntry,
  type LogStore,
  type PostHistoryEntry,
  type ThreadLog,
  type ThreadState,
  type TrollMarkRecord,
  type UploadRecord,
  UserOps,
} from '@bbs-browser/logstore'
import type { SettingsTab } from './components/SettingsDialog'
import { QuickSetupDialog } from './components/QuickSetup'
import AddressBar from './components/AddressBar'
import Notifications from './components/Notifications'
import { anchorTargets, isAppBoardUrl, isAppThreadUrl, makeAnchorResolver, toImageUrl } from './utils/postBody'
import NgRuleDialog, { type NgDraft } from './components/NgRuleDialog'
import { newKeywordRule, sameKeyword, type KeywordRule } from './utils/keywords'
import KeywordEditDialog from './components/KeywordEditDialog'
import Sidebar from './components/Sidebar'
import PastTabs, { type PastTab } from './components/PastTabs'
import NotificationCenter, { NotificationList } from './components/NotificationCenter'
import { PostHistoryList } from './components/PostHistoryDialog'
import { BaseFontSlider, ListFontSliders } from './components/FontSizeSlider'
import { resolvePlacements } from './utils/toolbar'
import TabBar from './components/TabBar'
import { assignGroup, closable, dissolveGroup, insertTab, moveTab, newGroupId, nextGroupColor, pruneGroups, removeFromGroup, setPinned, type TabGroup } from './utils/tabs'
import { describeExtras, mergeNgRules, type BackupExtras } from './utils/backup'
import { describeChmate, parseChmate } from './utils/chmate'
import { pickChmateBackup, readChmateBackup } from './host/chmate'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { setLightboxCloseClick } from './components/Lightbox'
import ThreadListPanel, { threadId, type SortMode } from './components/ThreadListPanel'
import TabPane, { type Tab, type TabEvents } from './components/TabPane'
import type { ScrollPosition } from './components/ThreadView'
import { openLogStore } from './host/logStore'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { measureMainWindow, PROBE_REQUEST, PROBE_RESULT } from './utils/displayProbe'
import { broadcast, canOpenToolWindow, onBroadcast, openToolWindow, serveMain, REPLY_CONTEXT_EVENT, REPLY_INSERT_EVENT, REPLY_POPUP_EVENT, type ReplyContext } from './host/crossWindow'
import { setBoardLookup, tauriContext as ctx } from './host/tauriContext'
import { lazyComponent } from './utils/lazyComponent'
import { favoriteChange, favoriteKey, isFavoriteIn } from './utils/favoriteBoards'
import { isMobile } from './utils/platform'
import { useSwipeGesture, type SwipeMap } from './hooks/useSwipeGesture'
import { newRule, postMatcher, pruneExpired, threadMatcher, todayDateString, type NgRule, type NgTarget } from './utils/ng'
import { useWheelZoom } from './hooks/useWheelZoom'
import { useMouseGesture, PIE_DIRS, type MouseGestureMap, type PieDir } from './hooks/useMouseGesture'
import { canCheckUpdate, compareVersions, fetchLatestRelease, runAutoUpdate, type AutoUpdateProgress } from './host/update'
import { MouseGesturePieOverlay } from './components/MouseGesturePie'
import UrlPrompt from './components/UrlPrompt'
import { gestureActionName, mouseActionName } from './utils/gestures'
import { HISTORY_LIST_TABS, NOTIFICATION_LOG_MAX, NOTIFY_KIND_BY_ICON, COLOR_SCHEMES, FONT_PX_KEY, SCREEN_PX_RANGE, POST_STYLES, effectivePostStyle, baseVariant, baseFontPx, pickSchemeNow, useSettings, type AppSettings, type ListFilter, type ListTabKey, type ReplyLayout, type SavedTab, type StoredNotification, type UpdateSetting, effectiveBackground, THREAD_ALPHA_VARS, LIST_ALPHA_VARS, sidebarKeys } from './ui/settings'
import type { PaletteItem } from './components/CommandPalette'
import { useNarrow } from './hooks/useNarrow'
import { useEvent } from './hooks/useEvent'
import { ownUploadDeleteUrl, setOwnUploads, setUploadLookup } from './utils/uploadIndex'
import ThreadSearchDialog from './components/ThreadSearchDialog'
import { forgetKnownCounts, loadKnownCounts, unreadThreadsOf, usePersistKnownCounts, useSidebarUnread } from './hooks/useSidebarUnread'
import { rememberSearchPage, searchPageUrl } from './utils/searchPageMemory'
import { searchSourcesOf } from './utils/threadSearch'
import { installCopyFullUrls } from './utils/copyFullUrls'
import { useViewState } from './hooks/useViewState'
import { canBack, canForward, forget, nextAfterClose, selectQuietly, showList, showThread, step, updateNearest } from './utils/viewState'
import { useAccounts } from './hooks/useAccounts'
import { useSync } from './hooks/useSync'
import { forgetClosedPosition } from './hooks/useThreadScroll'
import { droppedTabIds, mergeSyncedHistory, mergeSyncedStates, syncedTabReadNo } from './utils/syncRead'
import { HISTORY_SHOWN, restoreThreadRead, type DroppedThread } from '@bbs-browser/sync'
import { useNotifications } from './hooks/useNotifications'
import { ensureNotifyPermission, onOsNotifyClick, sendOsNotification } from './utils/osNotify'
import { playNotifySound } from './host/notifySound'
import { OPEN_SETTINGS_EVENT, OPEN_SKINS_EVENT } from './components/StyleMenu'
import { SkinDialog } from './components/SkinPicker'
import { useSkinAutoUpdate } from './hooks/useSkinAutoUpdate'
import { useWatchLists } from './hooks/useWatchLists'
import { useKeywordWatch } from './hooks/useKeywordWatch'
import { backgroundImageUrl, currentBackgroundImage } from './host/backgroundImage'
import { initFavicons } from './host/favicon'
import { initOgp } from './host/ogp'
import { KEY_ACTIONS, modalOpen, actionFor, keyEventsOf, keyString, resolveKeymap, type KeyAction } from './utils/keymap'
import ConfirmDialog from './components/ConfirmDialog'
import { FolderNameDialog, useBoardStar } from './components/FolderDialogs'
import { applyFolderOp, FOLDERS_CHANGED, writeFolderOp, type FolderOp } from './utils/folders'
import { findNextThreads, nextUnreadThread } from './utils/nextThread'
import { favIncreases } from './utils/watch'
import { LIST_REFRESH_COOLDOWN_MS, REFRESH_COOLDOWN_MS } from './utils/cooldown'
import { isAppVisible } from './utils/visibility'
import { backoffMs, reachedMaxPosts, shouldAutoRefresh, updateCheckDue } from './utils/autoRefresh'
import { favUnread, threadUnread, treeFreshFrom, unreadCount } from './utils/unread'
import { backgroundError } from './utils/backgroundError'
import { applyPresets } from './presets'
import { backupDatabase, restoreDatabase } from './host/backup'
import { deleteUpload, uploadDeletion, type UploadedFile } from './host/uploader'
import { clearCookies } from './host/postCookies'
import LinkPanelFrame from './components/LinkPanelFrame'
import { setSavePlaceLookup } from './host/saveImage'
import { EMPTY_MARKS, bodyKey, type TrollMarks } from './utils/autoNg'
import { useTrollModel } from './hooks/useTrollModel'
import { aiModelStatus, configureAiNgEngine, removeOldModelFiles, startAiModel, stopAiModel, testScore } from './hooks/useAiNg'
import { aiTargetOf } from './host/ai'

/** 閉じたタブを覚えておく数(Shift+X で開き直す) */
const CLOSED_TABS_MAX = 20

/** 戻る・進むで行き来する場所 */
type ListTarget = { kind: 'board'; board: Board } | { kind: 'history'; filter?: ListFilter | null } | { kind: 'notifications' }
type NavValue = { type: 'list'; list: ListTarget } | { type: 'thread'; thread: ThreadSummary }
const listEntry = (list: ListTarget) => ({
  key: list.kind === 'board' ? `board:${list.board.url}` : list.kind,
  value: { type: 'list', list } as NavValue,
})
const threadEntry = (thread: ThreadSummary) => ({ key: `thread:${threadId(thread)}`, value: { type: 'thread', thread } as NavValue })

/** タブを押し続けて切り替えたとき、連打がこれだけ止まったら、選んでいたタブに切り替える */
const TAB_REPEAT_SETTLE_MS = 200
/** 前のタブ送りのキーからこれより短い間に押されたら、押し続けと同じ扱いにする(素早く何度も押すたびに切り替えると固まる) */
const TAB_QUICK_MS = 200
/** スマホ: スレ表示がすべり込む・すべって出ていく時間(下の duration-[250ms] と同じ) */
const SLIDE_MS = 250
/** スマホ: 引き出し(サイドバー)の中身の拡大率。PC 向けの小さな字のままだと、ほかの画面より小さく見える */
const DRAWER_ZOOM = 1.15

// 開発中のアプリだけ、お試しの掲示板(通信しない。https://demo.bbs-browser.invalid/board/)を足す
if (import.meta.env.DEV) registerConnector(demoConnector)

/** スレ一覧の並びを、その掲示板のサーバーに頼める並びにする(頼めなければ undefined = 手元で並べ替える) */
const serverSortFor = (b: Board, sort: { mode: SortMode; dir: 'desc' | 'asc' } | null): ListSort | undefined => {
  // スレ順はサーバーのいつもの並び(頼まずに取る)
  if (!sort || sort.mode === 'order') return undefined
  const want: ListSort =
    sort.mode === 'momentum' ? 'momentum' : sort.mode === 'newest' ? (sort.dir === 'desc' ? 'newest' : 'oldest') : sort.dir === 'desc' ? 'most' : 'fewest'
  return connectorOf(b.connectorId).serverSorts?.includes(want) ? want : undefined
}
const orderOf = (order: ListSort): { mode: SortMode; dir: 'desc' | 'asc' } =>
  order === 'momentum'
    ? { mode: 'momentum', dir: 'desc' }
    : order === 'newest' || order === 'oldest'
      ? { mode: 'newest', dir: order === 'newest' ? 'desc' : 'asc' }
      : { mode: 'count', dir: order === 'most' ? 'desc' : 'asc' }

/** 履歴の並びは変えずに、中身(既読・レス数・状態)だけ新しくする。消えたものは外し、新しいものは末尾に */
const HISTORY_CRAWL_MAX = 100

const mergeHistory = (prev: HistoryEntry[] | undefined, fresh: HistoryEntry[]): HistoryEntry[] => {
  if (!prev) return fresh
  const byId = new Map(fresh.map((h) => [threadId(h.thread), h]))
  const seen = new Set<string>()
  const kept: HistoryEntry[] = []
  for (const h of prev) {
    const id = threadId(h.thread)
    const f = byId.get(id)
    if (!f) continue
    seen.add(id)
    kept.push(f)
  }
  return [...kept, ...fresh.filter((h) => !seen.has(threadId(h.thread)))]
}
/** サイドバーの最近のスレ(10 件) */
const recentOf = (list: HistoryEntry[]) => list.slice(0, 10).map((h) => h.thread)

/** 板ごとにまとめる(閲覧履歴・お気に入りのスレの巡回) */
const groupByBoard = <T extends { thread: ThreadSummary }>(list: T[]) => {
  const out = new Map<string, T[]>()
  for (const x of list) {
    const group = out.get(x.thread.boardUrl)
    if (group) group.push(x)
    else out.set(x.thread.boardUrl, [x])
  }
  return out
}
/** スレごとのレス数に、多いほうを残して足す。増えなければ同じ Map を返す(描き直さない) */
const withMaxCounts = (m: Map<string, number>, counts: Iterable<readonly [string, number]>) => {
  let next = m
  for (const [id, n] of counts) {
    if (n <= (next.get(id) ?? 0)) continue
    if (next === m) next = new Map(m)
    next.set(id, n)
  }
  return next
}
/** map と同じ。1 つも変わらなければ元の配列を返す(描き直さない) */
const sameNos = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean => a.size === b.size && [...a].every((n) => b.has(n))

const mapKeep = <T,>(list: T[], f: (x: T) => T): T[] => {
  const next = list.map(f)
  return next.every((x, i) => x === list[i]) ? list : next
}
/** 空白を除く(書き込んだ本文・スレタイを、サーバーの整形を無視して比べる) */
const squeezeSpaces = (s: string) => s.replace(/\s+/g, '')

/** アプリの中でウェブページを読むときの名乗り(スマホなら Android の Chrome、PC なら Windows の Chrome) */
const BROWSER_UA = isMobile
  ? 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'
  : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'

// たまにしか開かない画面は、開いたときに読み込む(起動を軽くするため)
const SettingsDialog = lazyComponent(() => import('./components/SettingsDialog'))
const NewThreadDialog = lazyComponent(() => import('./components/NewThreadDialog'))
const MobileSettings = lazyComponent(() => import('./components/mobile/MobileSettings'))
const UploadHistoryDialog = lazyComponent(() => import('./components/UploadHistoryDialog'))
const PostHistoryDialog = lazyComponent(() => import('./components/PostHistoryDialog'))
const CommandPalette = lazyComponent(() => import('./components/CommandPalette'))
const KeyHelp = lazyComponent(() => import('./components/KeyHelp'))

const connectorOf = (id: string) => {
  const c = findConnector(id)
  if (!c) throw new Error(`コネクタ ${id} がありません`)
  return c
}

/** レスの数の上限まで来たスレか(2ch・したらばは 1000。上限のない掲示板はいつも false) */
const isFull = (t: ThreadSummary, posts: Post[]) => {
  return reachedMaxPosts(posts.length, findConnector(t.connectorId)?.maxPosts)
}

/**
 * URL から板(とスレ)を割り出す。開けないときは、理由を付けて投げる(右下にエラーとして出る)。
 * - どのコネクタも扱わない URL: 対応していない URL
 * - 形は合うが、板が見つからない・掲示板の板ではない: コネクタが調べた理由
 */
async function resolve(url: string) {
  const trimmed = url.trim()
  try {
    new URL(trimmed)
  } catch {
    throw new Error(`URL として読めません: ${trimmed}`)
  }
  const connector = allConnectors().find((c) => c.canHandle(trimmed))
  if (!connector) throw new Error(`対応していない URL です: ${trimmed}`)
  let r: Awaited<ReturnType<typeof connector.resolveUrl>>
  try {
    r = await connector.resolveUrl(trimmed, ctx)
  } catch (e) {
    throw new Error(`開けない URL です: ${trimmed}\n${e instanceof Error ? e.message : String(e)}`)
  }
  if (!r) throw new Error(`開けない URL です: ${trimmed}\n板やスレの URL の形ではありません`)
  return r
}

type Loading = 'threads' | 'posts'

/** スレ表示を残しておくタブの数(切り替えを軽くするため。多すぎると覚えておくぶん重くなる) */
const KEEP_TABS = 5

function newTab(thread: ThreadSummary): Tab {
  return { id: threadId(thread), thread, unreadFrom: 1, freshFrom: 1, readNo: 0, ownNos: new Set(), loading: false }
}

/** ログを読み終えるまでの、空のログ(スレごとに 1 つ作って使い回す。毎回作ると表示を作り直してしまう) */
const placeholders = new Map<string, ThreadLog>()
function placeholderLog(thread: ThreadSummary): ThreadLog {
  const id = threadId(thread)
  let log = placeholders.get(id)
  if (!log) {
    if (placeholders.size > 50) placeholders.clear()
    log = { title: thread.title, posts: [], cursor: null, postCount: 0, readNo: 0, status: 'active' }
    placeholders.set(id, log)
  }
  return log
}

function fromSaved(s: SavedTab): ThreadSummary {
  return { ...s, order: 0, createdAt: s.createdAt === undefined ? undefined : new Date(s.createdAt) }
}

/**
 * 設定(JSON)に保存してあったスレ(通知センターの行き先など)を、使える形に戻す。
 * Date は JSON にすると文字列になるので、createdAt を Date に戻す(戻さないとタブの保存の getTime で落ちる)
 */
function reviveThread(t: ThreadSummary): ThreadSummary {
  const raw = t.createdAt as unknown
  const createdAt = raw instanceof Date ? raw : typeof raw === 'string' || typeof raw === 'number' ? new Date(raw) : undefined
  return { ...t, createdAt: createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt : undefined }
}

export default function App() {
  const [store, setStore] = useState<LogStore>()
  const [settings, updateSetting, settingsLoaded] = useSettings(store)
  // 非同期の処理(取得の後始末など)から、いまの設定を見るための控え
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  /**
   * 残している(隠れている)タブのスレ表示には、隠れたときの設定を渡したままにする。設定の小さな変更(知らせが 1 件増えた、など)のたびに、
   * 残している全部のタブのスレ表示を描き直さないように。見せたときに今の設定で描き直す
   */
  const paneSettings = useRef(new Map<string, AppSettings>())
  const settingsForPane = (id: string, shown: boolean): AppSettings => {
    const kept = paneSettings.current.get(id)
    if (shown || !kept) {
      paneSettings.current.set(id, settings)
      return settings
    }
    return kept
  }
  const updateSettingRef = useRef(updateSetting)
  updateSettingRef.current = updateSetting
  const [sites, setSites] = useState<SiteConfig[]>([])
  const [favorites, setFavorites] = useState<Board[]>()
  /** 自分で作った板のフォルダ(お気に入りの下に並べる) */
  const [folders, setFolders] = useState<BoardFolder[]>([])
  const [board, setBoard] = useState<Board>()
  const [threads, setThreads] = useState<ThreadSummary[]>([])
  const [states, setStates] = useState(new Map<string, ThreadState>())
  /** 閲覧履歴の中身。裏の更新でも書き換わるので、これが変わっても画面は切り替えない */
  const [historyList, setHistory] = useState<HistoryEntry[]>()
  /** スレ一覧の所に閲覧履歴を出しているか。変えるのは、利用者が開いたとき・ほかの一覧へ移ったときだけ */
  const [historyShown, setHistoryShown] = useState(false)
  /** いま出している閲覧履歴(出していなければ undefined) */
  const history = historyShown ? historyList : undefined
  const historyShownRef = useRef(historyShown)
  historyShownRef.current = historyShown
  const [tabs, setTabs] = useState<Tab[]>([])
  /** タブグループ(名前・色・折りたたみ)。タブがなくなったグループは消える */
  const [groups, setGroups] = useState<TabGroup[]>([])
  /** Ctrl/Shift+クリックで選んだタブ */
  const [selectedTabs, setSelectedTabs] = useState<Set<string>>(new Set())
  const [refreshingAll, setRefreshingAll] = useState(false)
  /** 閲覧履歴を取り直した回数(「未読」で絞り込んだ顔ぶれを控え直すきっかけ) */
  const [historyVersion, setHistoryVersion] = useState(0)
  /** 「履歴」の一覧の絞り込みの頼み(サイドバーの「お気に入りのスレ」・「次の未読スレ」などから開くとき)。seq が変わると一覧が従う */
  const [filterRequest, setFilterRequest] = useState<{ key: ListFilter | null; seq: number }>()
  /** マウスジェスチャーからの、スレ一覧の上のタブの頼み(どのタブか、または隣へ) */
  const [tabRequest, setTabRequest] = useState<{ key: ListTabKey | 'next' | 'prev'; seq: number }>()
  /** 「履歴」の一覧がいま見せている絞り込み(一覧から知らされる。戻る・進む と、スマホの帯の印に使う) */
  const [pastFilter, setPastFilter] = useState<ListFilter | null>(null)
  /** 板ごとの設定(名無しの名前など)。板ごとに一度だけ取る */
  const [boardInfos, setBoardInfos] = useState(new Map<string, BoardInfo>())
  const boardInfoAsked = useRef(new Set<string>())
  const [loading, setLoading] = useState(new Set<Loading>())
  const [error, setError] = useState<string>()
  /** 開いている設定画面の分類。undefined なら閉じている */
  const [settingsTab, setSettingsTab] = useState<SettingsTab>()
  const [newThreadOpen, setNewThreadOpen] = useState(false)
  /** サイドバーに出す直近の閲覧履歴 */
  const [recentHistory, setRecentHistory] = useState<ThreadSummary[]>([])
  const recentHistoryRef = useRef(recentHistory)
  recentHistoryRef.current = recentHistory
  /** 閲覧履歴の控え(最後に DB から読んだもの)。「履歴」のタブを切り替えたとき、DB から読み直す前にまずこれを出す(直前の板の一覧が一瞬映らないように) */
  const historyCache = useRef<HistoryEntry[] | undefined>(undefined)
  /** 閲覧履歴を DB から読み、控えも新しくする */
  const loadHistory = async (s: LogStore) => {
    const list = (await s.history(HISTORY_SHOWN)).filter((h) => findConnector(h.thread.connectorId))
    historyCache.current = list
    sidebarUnread.setHistory(list)
    return list
  }
  // 左のメニューの未読(元は DB の閲覧履歴。hooks/useSidebarUnread)
  const sidebarUnread = useSidebarUnread({
    readHistory: async (s) => (await s.history(HISTORY_SHOWN)).filter((h) => findConnector(h.thread.connectorId)),
    isDeleted: (id) => deletedIds.current.has(id),
  })
  const historyEntries = sidebarUnread.entries
  const reloadUnreadSoon = sidebarUnread.reloadSoon
  /** サイドバーの最近のスレ(10 件)。閲覧履歴の全部を読んで控えにし、その先頭を使う(「履歴」を開くときの先読みを兼ねる) */
  const reloadRecent = async (s: LogStore) => setRecentHistory(recentOf(await loadHistory(s)))
  /** 画像のアップロード履歴(開いているときだけ中身を持つ) */
  const [uploads, setUploads] = useState<UploadRecord[]>()
  // アカウント(5ch の BE など)
  const { accounts, loginStatus, loadAndAutoLogin, saveAndLogin, saveAccount, deleteAccount, reloadAccounts, postAccountsOf, postAccountIds } = useAccounts(
    store,
    settings.postAccounts,
  )

  /** 書き込み履歴(開いているときだけ中身を持つ) */
  const [postHistory, setPostHistory] = useState<PostHistoryEntry[]>()
  /** スマホ: 書き込み履歴のページを出しているか */
  const [postHistoryOpen, setPostHistoryOpen] = useState(false)
  const openPostHistory = () =>
    run(null, async () => {
      if (store) setPostHistory(await store.listPostHistory())
      setPostHistoryOpen(true)
    })
  /** 自分が書き込んだスレ(「履歴」の「書き込んだ」の絞り込み) */
  const postedIds = useMemo(() => new Set(postHistory?.map((e) => threadId(e.thread))), [postHistory])
  /** アプリ内の通知(右下)。裏の処理の失敗もここに出る */
  const { notifications, notify: notifyInApp, dismiss } = useNotifications()
  /**
   * 知らせる。いつもアプリの中(右下)に出す。知らせの種類(お気に入りの新着・キーワード・自分への返信・新しい版)のものは、
   * 設定でオンなら通知音を鳴らし(PC)、アプリを見ていないときは OS の通知でも出す(押すとそのスレを開く)。
   * 失敗の知らせや操作の結果(保存した、など)は、アプリを見ているときに分かればよいので OS には出さない
   */
  const notify = useCallback(
    (n: Parameters<typeof notifyInApp>[0] & { keep?: StoredNotification['link'] | true }) => {
      const { keep, ...rest } = n
      // 設定 → 通知 でオフにした種類は出さない(種類はアイコンから)
      const kind = NOTIFY_KIND_BY_ICON[n.icon]
      if (kind && settingsRef.current.notifyKinds[kind] === false) return
      notifyInApp(rest)
      if (kind) {
        const s = settingsRef.current
        const sound = !isMobile && s.notifySound
        if (sound) void playNotifySound(s.notifySoundPath).catch(() => undefined)
        if (s.osNotify && (isMobile || !document.hasFocus())) void sendOsNotification(n.title, n.body, keep && keep !== true ? keep : undefined, sound).catch(() => undefined)
      }
      // あとで見たい知らせ(あなた宛てのレス・お気に入りの新着)は通知センターにも残す
      if (keep) {
        const log = settingsRef.current.notificationLog
        const entry: StoredNotification = { id: Date.now() + Math.random(), at: Date.now(), icon: n.icon, title: n.title, body: n.body, read: false, link: keep === true ? undefined : keep }
        const next = [...log, entry].slice(-NOTIFICATION_LOG_MAX)
        // 同じ処理の中で続けて知らせたとき(1 回の更新で返信が 3 件など)、次の知らせが描き直す前の古い配列から作って前の 1 件を消さないよう、控えもすぐ進める
        settingsRef.current = { ...settingsRef.current, notificationLog: next }
        updateSettingRef.current('notificationLog', next)
      }
    },
    [notifyInApp],
  )
  /** スレ一覧のヘッダーの ︙「この掲示板の Cookie を消す」: 板の URL の主ドメイン(サブドメインも)の書き込み・ログインの Cookie を消す */
  const clearBoardCookies = (boardUrl: string) => {
    const domain = siteDomain(boardUrl)
    if (!domain) return
    void clearCookies(domain).then(
      (n) => notify({ icon: 'cookie_off', title: n > 0 ? `${domain} の Cookie を ${n} 件消しました` : `${domain} の Cookie はありません` }),
      backgroundError('Cookie を消す'),
    )
  }
  /** 通知センター(スマホ: ポップアップ)を開いているか */
  const [notifOpen, setNotifOpen] = useState(false)
  /** 通知をスレ一覧の所に出しているか(PC) */
  const [notifView, setNotifView] = useState(false)
  const notifUnread = settings.notificationLog.reduce((n, x) => n + (x.read ? 0 : 1), 0)
  // スマホ: OS の通知をオンにしていれば、起動したときに一度だけ許可を求める(もう許可していれば聞かない)
  useEffect(() => {
    if (isMobile && settingsLoaded && settingsRef.current.osNotify) void ensureNotifyPermission().catch(() => undefined)
  }, [settingsLoaded])
  /** 通知から、そのタブのそのレスへ飛ぶ */
  const [jump, setJump] = useState<{ tabId: string; no: number; seq: number; flash?: boolean }>()
  /** NG を登録する画面(元の文字を入れて開く) */
  const [ngDraft, setNgDraft] = useState<NgDraft>()
  /** キーワードを足す窓(スレの右クリック「キーワードに登録」。元の文字を入れて開く) */
  const [keywordDraft, setKeywordDraft] = useState<KeywordRule>()
  /** 帯の右クリック「キーワードを直す」で開いているキーワードの id */
  const [keywordEdit, setKeywordEdit] = useState<string>()
  /** キーワードを足す・直す(同じ id があれば差し替え) */
  const saveKeywordRule = (r: KeywordRule) => {
    const cur = settings.keywordRules
    updateSetting('keywordRules', cur.some((x) => x.id === r.id) ? cur.map((x) => (x.id === r.id ? r : x)) : [...cur, r], settings.keywordRules)
  }
  const removeKeywordRule = (id: string) => updateSetting('keywordRules', settings.keywordRules.filter((x) => x.id !== id), settings.keywordRules)
  /** キー操作の一覧(? キー) */
  const [keyHelpOpen, setKeyHelpOpen] = useState(false)
  /** コマンドパレット(Ctrl+K・:) */
  const [paletteOpen, setPaletteOpen] = useState(false)
  /** 消そうとしている自分の書き込み(確かめるダイアログを出している間) */
  const [postDeleteConfirm, setPostDeleteConfirm] = useState<{ t: ThreadSummary; p: Post }>()
  /** 確かめてから実行するレスへの操作(通報など。コネクタの postActions の confirm) */
  const [postActionConfirm, setPostActionConfirm] = useState<{ t: ThreadSummary; p: Post; def: PostActionDef }>()
  /** レスへの操作を実行して、結果を知らせる */
  const runPostAction = (t: ThreadSummary, p: Post, def: PostActionDef) => {
    const c = findConnector(t.connectorId)
    if (!c?.runPostAction) return
    void c.runPostAction(t, p, def.id, ctx).then(
      (r) => notify(r.status === 'ok' ? { icon: def.icon, title: r.message || `${def.label}しました` } : { icon: 'error', title: `${def.label}できませんでした`, body: r.message }),
      backgroundError(def.label),
    )
  }
  /** Shift+Delete で消そうとしているタブ(確かめるダイアログを出している間) */
  const [deleteConfirm, setDeleteConfirm] = useState<{ ids: string[]; extra: ThreadSummary[]; stayOnList?: boolean; after?: () => void }>()
  // 縦長のときは 1 画面にする(設定が auto のとき)
  const narrow = useNarrow()
  /** 1 画面(スレ一覧とスレ表示のどちらか一方だけを出す)か。設定と、ウィンドウの形で決まる */
  const single = isMobile || settings.paneMode === 'single' || (settings.paneMode === 'auto' && narrow)
  /** スマホ: サイドバーの引き出しを開いているか(左上のメニュー・左の端からのスワイプで開き、何か開いたら閉じる) */
  const [drawerOpen, setDrawerOpen] = useState(false)
  /** アプリの中で開いているリンク(リーダー表示) */
  /** スマホ: URL を入れて開く小さな画面(URL 欄の帯の代わり)。開いている間は入れている文字 */
  const [urlPrompt, setUrlPrompt] = useState<string>()
  /** キー操作の割り当て(スレ表示とスレ一覧で同じものを使う) */
  const keymap = useMemo(() => resolveKeymap(settings.keymap), [settings.keymap])
  // ── 画面の状態 ──
  // 選んでいるタブ・1 画面でスレ一覧を出しているか・戻る/進むの履歴。3 つは utils/viewState.ts の関数でいっしょに変える
  const { view, update: updateView } = useViewState<NavValue>()
  const { activeId, listOpen } = view.current

  // 見たもの(スレ一覧・スレ)を見た順に覚え、上の帯の ← →・マウスの戻る/進むボタン・Alt+← → で行き来する
  /** 検索の窓から開いたスレ(タブの id)か板と、そのとき窓で開いていたページ(戻るで開き直す) */
  const captureReturn = useRef<{ url: string; thread?: string; board?: string; memory?: { service: SearchService; boardUrl: string } }>(undefined)
  const goNav = (d: -1 | 1) => {
    // スレ表示から離れる前に、見えている所までの既読をすぐ知らせる
    // (既読はスクロールが止まって少し後に知らせるので、開いてすぐ戻ると一覧に新着の印が残る)
    readFlush.current?.()
    // 検索の窓(外部の検索サイト)から開いたスレ・板を見ているときの「戻る」は、検索の窓をそのときのページで開き直す
    const cr = captureReturn.current
    if (d === -1 && cr) {
      const target = currentListTarget()
      const here = cr.thread ? keyRef.current.activeId === cr.thread : target?.kind === 'board' && target.board.url === cr.board
      captureReturn.current = undefined
      if (here) return setLinkPanel({ url: cr.url, capture: true, memory: cr.memory })
    }
    const r = step(view.current, d)
    if (!r) return
    updateView(() => r.state)
    applyNav(r.entry.value)
  }
  /** 覚えておいた場所を見せる(戻る・進むのとき。履歴には積まない) */
  const applyNav = (v: NavValue) => {
    if (v.type === 'thread') {
      const open = tabsRef.current.find((t) => t.id === threadId(v.thread))
      if (open) selectTab(open.id, false)
      else void openThread(v.thread, { record: false }) // 閉じたタブのスレは開き直す
      return
    }
    const cur = currentListTarget()
    const same =
      cur?.kind === v.list.kind &&
      (v.list.kind !== 'board' || (cur.kind === 'board' && cur.board.url === v.list.board.url)) &&
      (v.list.kind !== 'history' || (cur.kind === 'history' && (cur.filter ?? null) === (v.list.filter ?? null)))
    if (same) updateView((s) => showList(s, undefined))
    else if (v.list.kind === 'board') void openBoard(v.list.board, false)
    else if (v.list.kind === 'history') void openHistory(false, v.list.filter ?? null)
    else openNotifications(false)
  }
  /** いま出しているスレ一覧へ戻る(1 画面のとき。スレタイの左の ← や、削除したあと) */
  const returnToList = () => {
    readFlush.current?.()
    const cur = currentListTarget()
    updateView((s) => showList(s, cur && listEntry(cur)))
  }
  /** 1 画面のとき、スレ表示を(スレ一覧の上に)出しているか。開いているスレがあって、一覧に戻っていないとき */
  const threadShown = (activeId !== undefined) && !listOpen
  /**
   * 2 画面のとき、キー操作(F5・Ctrl+R、PageUp・PageDown・Home・End など)をスレ一覧とスレ表示のどちらが受け取るか。
   * 押した(触った)方に移り、スレを開けばスレ表示、板などを開けばスレ一覧に移る。1 画面では見えている方
   */
  const [focusPane, setFocusPane] = useState<'list' | 'thread'>('thread')
  const listFocused = single ? !threadShown : focusPane === 'list' || activeId === undefined

  const zoomHintRef = useWheelZoom(listFocused, updateSetting, settingsRef)

  // 非同期の処理の途中で最新の値を見るための控え
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const activeTab = tabs.find((t) => t.id === activeId)
  /** スレ一覧に見えているスレの並び(スレの最後の「次の未読スレへ」が探す順) */
  const [shownList, setShownList] = useState<ThreadSummary[]>([])
  // 一覧は描き直しのたびに作り直されるので、顔ぶれ・並び・レス数が同じなら差し替えない(描き直しが続かないように)
  const onShownChange = useCallback((list: ThreadSummary[]) => {
    setShownList((prev) =>
      prev.length === list.length && prev.every((t, i) => threadId(t) === threadId(list[i]) && t.postCount === list[i].postCount) ? prev : list,
    )
  }, [])
  const nextUnreadRef = useRef<{ thread: ThreadSummary; unread: number } | undefined>(undefined)
  /** スレ一覧を読めなかった理由(一覧が空のとき、取り直しのボタンと一緒に出す) */
  const [listError, setListError] = useState<string>()

  // 最初から入れておく掲示板・板(packages/presets/sites.json)を足す。DB と設定がそろったときに 1 回
  useEffect(() => {
    if (!store || !settingsLoaded) return
    void applyPresets(store, settingsRef.current.presetsApplied ?? [])
      .then(async (done) => {
        if (!done) return
        updateSetting('presetsApplied', done)
        setSites(await store.listSites())
        setFavorites(await store.listFavorites())
      })
      .catch(backgroundError('最初の掲示板の追加'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, settingsLoaded])

  const loadingCount = useRef<Partial<Record<Loading, number>>>({})
  const run = async (kind: Loading | null, fn: () => Promise<void>) => {
    if (kind) {
      loadingCount.current[kind] = (loadingCount.current[kind] ?? 0) + 1
      setLoading((s) => new Set(s).add(kind))
    }
    setError(undefined)
    if (kind === 'threads') setListError(undefined)
    try {
      await fn()
    } catch (e) {
      setError(loadErrorText(e))
      // スレ一覧が読めなかったときは、一覧の所にも取り直しのボタンと一緒に出す
      if (kind === 'threads') setListError(loadErrorText(e))
    } finally {
      // 同じ種類の読み込みが重なっていたら、全部終わるまで印を残す
      if (kind && --loadingCount.current[kind]! <= 0)
        setLoading((s) => {
          const next = new Set(s)
          next.delete(kind)
          return next
        })
    }
  }

  // 起動: DB を開いてサイト一覧とお気に入りを読む。
  // 開発中(StrictMode)は effect が 2 回走るので、1 回だけにする(DB を 2 回開き、BE に 2 回ログインしないように)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void run(null, async () => {
      const s = await openLogStore()
      initFavicons(s)
      initOgp(s)
      void reloadRecent(s)
      const [list, favs, favThreadList, folderList] = await Promise.all([s.listSites(), s.listFavorites(), s.listFavoriteThreads(), s.listFolders()])
      setStore(s)
      // 5ch の板のサーバーを、itest に聞かずに手元の板の一覧から探せるように
      setBoardLookup((dir) => s.boardUrlsByDir(dir))
      setSites(list)
      setFavorites(favs)
      setFolders(folderList)
      setFavThreads(favThreadList)
      void s
        .listTrollMarks()
        .then(setMarkRecords)
        .catch(backgroundError('自動 NG の印の読み込み'))
      // アカウントは裏でログインしておく(失敗したら通知だけ出し、起動は止めない)
      await loadAndAutoLogin(s, (a, r) =>
        notify({ icon: 'error', title: `${a.accountId.toUpperCase()} にログインできませんでした`, body: r.message }),
      )
    })
  }, [])
  // PC: 起動時の自動更新。新しい版があれば全面に進み具合を出して入れ替える。つながらない・失敗したときは閉じて、そのまま使える
  // (失敗したときは、下の 1 日 1 回の確認が新しい版を知らせる)
  const [autoUpdating, setAutoUpdating] = useState<AutoUpdateProgress>()
  const autoUpdateStarted = useRef(false)
  useEffect(() => {
    if (!settingsLoaded || autoUpdateStarted.current) return
    autoUpdateStarted.current = true
    if (!canCheckUpdate || import.meta.env.DEV || !settingsRef.current.autoUpdate) return
    void runAutoUpdate(setAutoUpdating)
      .catch((e) => console.warn('自動更新をやめました', e))
      .finally(() => setAutoUpdating(undefined))
  }, [settingsLoaded])
  // PC: 起動して少ししたら、1 日に 1 回だけ GitHub の最新のリリースと版を比べ、新しければ知らせる(押すと 設定 → このアプリについて → 更新)
  useEffect(() => {
    if (!canCheckUpdate || isMobile) return
    const t = setTimeout(async () => {
      if (!updateCheckDue(settingsRef.current.lastUpdateCheckAt, Date.now())) return
      updateSetting('lastUpdateCheckAt', Date.now())
      try {
        const [release, current] = await Promise.all([fetchLatestRelease(), getVersion()])
        if (compareVersions(release.version, current) > 0)
          notify({
            icon: 'system_update',
            title: `新しい版 v${release.version} があります`,
            body: '押すと 設定 → このアプリについて → 更新 を開きます',
            onClick: () => openSettings('about'),
          })
      } catch {
        // つながらないときは黙っておく(次の起動で確かめる)
      }
    }, 20000)
    return () => clearTimeout(t)
  }, [])

  /** BBS メニューの板一覧(設定画面の板選びで使う)。保存してあるものを返し、なければ・refresh なら取りに行く */
  const loadBoards = async (target: SiteConfig, refresh: boolean): Promise<Board[]> => {
    if (!store) return []
    if (!refresh) {
      const cached = await store.getBoards(target.menuUrl)
      if (cached.length > 0) return cached
    }
    const list = await connectorOf(target.connectorId).listBoards(target, ctx)
    await store.replaceBoards(target.menuUrl, list)
    return list
  }

  // 既読状態は「いま開いている板」のものだけを持つ。別の板のスレを読んでいても混ざらないように
  const boardRef = useRef<Board | undefined>(undefined)
  boardRef.current = board

  // 裏の処理(お気に入りのスレの確認・キーワードの見張り)が使うスレ一覧の使い回し
  const { remember: rememberList, listForWatch } = useWatchLists()
  /** いま出している板で「新」の印を付ける境目の時刻(前回その板の一覧を取った時刻)。初めての板なら undefined */
  const [newSince, setNewSince] = useState<number>()
  const lastBoardUrl = useRef(settings.lastBoardUrl)
  lastBoardUrl.current = settings.lastBoardUrl
  /**
   * いまのスレ一覧を、サーバーがどの並びで返したか(ふたばのカタログの勢順など。ふつうの掲示板はいつも undefined)。
   * スレ一覧で並びを変えたら、サーバーに並べ替えを頼める掲示板なら、その並びで取り直す
   */
  const [listOrder, setListOrder] = useState<ListSort>()
  /** 頼んでいる並び(取り直しの途中なら、まだ listOrder と違う) */
  const listOrderRef = useRef<ListSort | undefined>(undefined)
  /** 取り直した一覧を画面にも出すときに頼む並び。その板を開いていれば、いまの並び(違う並びの一覧を出すと順が崩れる) */
  const listOrderOf = (boardUrl: string) => (boardRef.current?.url === boardUrl ? listOrderRef.current : undefined)
  /** スレ一覧で並びを変えた。サーバーに頼める並びが変わったら、その並びで取り直す */
  const onListSort = (sort: { mode: SortMode; dir: 'desc' | 'asc' } | null) => {
    const b = boardRef.current
    if (!b) return
    const order = serverSortFor(b, sort)
    if (order === listOrderRef.current) return
    // 届くまでは、今の一覧を手元で並べ替えて見せる(listOrder は届いた一覧と一緒に変える)
    listOrderRef.current = order
    void run('threads', async () => {
      const startedAt = Date.now()
      const list = await connectorOf(b.connectorId).listThreads(b, ctx, { sort: order })
      if (boardRef.current?.url !== b.url || listOrderRef.current !== order) return
      rememberList(b.url, list, startedAt)
      setThreads(list)
      setListOrder(order)
      mergeKnownCounts(list)
    })
  }
  /**
   * スレ一覧から分かったレス数を、閲覧履歴(「未読」の絞り込み)にも反映する。
   * 開いていないスレの未読も、板を見た時点で分かっているものは、裏の確かめを待たずに「未読」に出す
   */
  const mergeKnownCounts = (list: ThreadSummary[]) => setHistoryCounts((m) => withMaxCounts(m, list.map((t) => [threadId(t), t.postCount])))

  /** いちばん新しい openBoard の番号(古い板の遅い応答で、いま開いている板を上書きしない) */
  const boardSeq = useRef(0)
  /** 板のスレ一覧を開く。record が false(一覧の更新・戻る/進む)なら、戻る・進むの履歴には覚えない */
  const openBoard = (saved: Board, record = true) =>
    run('threads', async () => {
      if (!store) return
      // 保存済みの板がドメインを移っていれば、いまの URL で開く
      const url = connectorOf(saved.connectorId).canonicalBoardUrl?.(saved.url) ?? saved.url
      const b = url === saved.url ? saved : { ...saved, url }
      const seq = ++boardSeq.current
      // 1 画面のとき、選んだ板のスレ一覧を見せる
      updateView((s) => showList(s, record ? listEntry({ kind: 'board', board: b }) : undefined))
      if (record) setFocusPane('list')
      setBoard(b)
      // 「起動時に前回の板を開く」ために覚えておく
      if (lastBoardUrl.current !== b.url) updateSetting('lastBoardUrl', b.url)
      // 同じ板の取り直しなら、今の並びのまま、届くまで今の一覧を残す(消して待たせない。上に細い帯が流れる)。
      // 別の板なら、設定の「最初の並び順」で(サーバーに頼める掲示板だけ)
      const sameBoard = boardRef.current?.url === b.url && !history
      const order = sameBoard
        ? listOrderRef.current
        : serverSortFor(b, settingsRef.current.threadSort === 'subject' ? null : { mode: settingsRef.current.threadSort, dir: 'desc' })
      listOrderRef.current = order
      setHistoryShown(false)
      setNotifView(false)
      if (!sameBoard) {
        setThreads([])
        setListOrder(order)
      }
      // 前回この板の一覧を取った時刻より後に立ったスレに「新」の印を付ける。今回の時刻を次のために覚える
      setNewSince(settingsRef.current.boardVisits[b.url])
      updateSetting('boardVisits', { ...settingsRef.current.boardVisits, [b.url]: Date.now() })
      const startedAt = Date.now()
      // 取得に失敗しても未読の数は DB の最新にする
      if (sameBoard) setStates(await store.getThreadStates(b.url))
      const list = await connectorOf(b.connectorId).listThreads(b, ctx, { sort: order }).catch((e: unknown) => {
        if (seq === boardSeq.current) throw e
        return undefined
      })
      // 待っている間に同期が書いた既読を落とさないよう、取得のあとで読む
      const st = list && (await store.getThreadStates(b.url))
      // 待っているあいだに別の板を開いた・並びを変えた(そちらを使う)
      if (!list || !st || seq !== boardSeq.current || listOrderRef.current !== order) return
      rememberList(b.url, list, startedAt)
      setThreads(list)
      setListOrder(order)
      setStates(st)
      mergeKnownCounts(list)
    })

  /** スレ一覧(subject.txt)から分かったレス数(スレの id → レス数。板を移っても残す)。ログには入れず、未読の数にだけ使う */
  // アプリを閉じても覚えておく(スマホの remoteCounts と同じ。起動してすぐ、確かめ直す前から未読の数が合うように)
  const [historyCounts, setHistoryCounts] = useState(loadKnownCounts)
  /** 閲覧履歴の新着を板ごとに確かめている進み具合(確かめていないときは undefined) */
  const [historyProgress, setHistoryProgress] = useState<{ done: number; total: number }>()

  /**
   * 閲覧履歴の更新。dat を 1 つずつ取りに行くとサーバーの負担が大きいので、
   * 板ごとにスレ一覧(subject.txt)を 1 回だけ取り、載っていればそのレス数を新しい数として使う。
   * 載っていないスレだけ、dat 落ちかもしれないので dat を見に行く(落ちていれば dat 落ちに、残っていれば新着を取る)
   */
  const historyRefreshing = useRef(false)
  const refreshHistory = (resort = true) =>
    run(null, async () => {
      // 裏で動かす(一覧の読み込み中にはしない。確かめている間もスレを開く・切り替えるが止まらない)。重ねて頼まれたら 1 回だけ
      if (!store || historyRefreshing.current) return
      historyRefreshing.current = true
      try {
        await crawlHistory(store, resort)
      } finally {
        historyRefreshing.current = false
      }
    })
  /** 履歴を見た順に並べ直す(見た順のタブをもう一度押したとき) */
  const resortHistory = () =>
    run(null, async () => {
      if (store) setHistory(await loadHistory(store))
      setHistoryVersion((v) => v + 1)
    })
  /** 閲覧履歴の新着を、板ごとのスレ一覧で確かめる(dat を 1 つずつ取りに行かない) */
  const crawlHistory = async (store: LogStore, resort: boolean) => {
    try {
      // 利用者が更新したときだけ、見た順に並べ直す。定期の確認(resort が false)と、板ごとに確かめている途中は並びを変えない(読んでいる間に入れ替わる)
      const list = await loadHistory(store)
      setHistory((prev) => (resort ? list : mergeHistory(prev, list)))
      // 出す数と確かめる数は別。自動の確認で掲示板への要求を増やさない
      const byBoard = groupByBoard(list.slice(0, HISTORY_CRAWL_MAX))
      const counts = new Map<string, number>()
      // 巡回の間に板を開いて分かった数を消さないよう、分かった分だけを足す
      const publishCounts = () => setHistoryCounts((m) => withMaxCounts(m, counts))
      // 途中の読み直しは、履歴を出しているときだけ(出していなければ最後に 1 回読めば足りる)
      const reloadShownHistory = async () => {
        if (!historyShownRef.current) return
        const fresh = await loadHistory(store)
        setHistory((prev) => mergeHistory(prev, fresh))
      }
      // まとめ取りができる掲示板(hono-bbs の POST /threads/status): 板ごとに一覧を取り直さず、コネクタごとに 1 回で確かめる
      const bulk = new Map<string, HistoryEntry[]>()
      for (const [boardUrl, entries] of byBoard) {
        const c = connectorOf(entries[0].thread.connectorId)
        if (!c.threadStatus) continue
        bulk.set(c.id, [...(bulk.get(c.id) ?? []), ...entries])
        byBoard.delete(boardUrl)
      }
      let done = 0
      setHistoryProgress({ done, total: byBoard.size + bulk.size })
      for (const [connectorId, entries] of bulk) {
        setHistoryProgress({ done: done++, total: byBoard.size + bulk.size })
        try {
          const statuses = await connectorOf(connectorId).threadStatus!(entries.map((h) => h.thread), ctx)
          const got = new Map(statuses.map((s) => [`${s.boardUrl}|${s.key}`, s]))
          for (const h of entries) {
            const s = got.get(`${h.thread.boardUrl}|${h.thread.key}`)
            if (s) counts.set(threadId(h.thread), s.postCount)
            // 返らなかった = 消えた・見えない。dat を 1 つずつ取りに行って確かめず、dat 落ちの印だけ付ける(履歴が多いと要求が何百にもなる)
            else if (h.status !== 'archived') await store.saveFetch(h.thread, { status: 'archived', posts: [], cursor: null }).catch(() => undefined)
          }
          publishCounts()
          await reloadShownHistory()
        } catch {
          // まとめ取りに失敗したら、この掲示板は今回は見送る
        }
      }
      for (const [boardUrl, entries] of byBoard) {
        setHistoryProgress({ done: done++, total: byBoard.size + bulk.size })
        const connectorId = entries[0].thread.connectorId
        let subject: Map<string, ThreadSummary> | undefined
        try {
          const threads = await connectorOf(connectorId).listThreads({ connectorId, url: boardUrl, name: '' }, ctx)
          subject = new Map(threads.map((t) => [t.key, t]))
        } catch {
          subject = undefined // 板ごと取れなかったら、この板は今回は見送る
        }
        if (!subject) continue
        for (const h of entries) {
          const live = subject.get(h.thread.key)
          if (live) counts.set(threadId(h.thread), live.postCount)
          // 板のスレ一覧にない = dat 落ち。開いて確かめずに印だけ付ける(開けば取り直して、間違いなら直る)
          else if (h.status !== 'archived') await store.saveFetch(h.thread, { status: 'archived', posts: [], cursor: null }).catch(() => undefined)
        }
        publishCounts()
        await reloadShownHistory()
        // 札の数はここで増えるので、一覧の未読の顔ぶれもここで更新する(前は巡回の最後だけで、札にあるスレが一覧に出なかった)
        setHistoryVersion((v) => v + 1)
      }
      const fresh = await loadHistory(store)
      setHistory((prev) => mergeHistory(prev, fresh))
      setHistoryVersion((v) => v + 1)
      setRecentHistory(recentOf(fresh))
    } finally {
      setHistoryProgress(undefined)
    }
  }

  /**
   * 「履歴」の画面(閲覧履歴とお気に入りのスレの 1 つの一覧。未読・書き込んだ・お気に入り は一覧のタブで絞り込む)。
   * filter を渡すと、その絞り込みにして開く(undefined ならいまのまま)
   */
  const openHistory = (record = true, filter?: ListFilter | null) => {
    // 履歴を出しているときに押し直しても、引き出しを閉じる
    if (isMobile) setDrawerOpen(false)
    if (filter !== undefined) {
      setFilterRequest({ key: filter, seq: Date.now() })
      // 一覧がまだないときは onFilterChange が来ないので、ここでもそろえる
      setPastFilter(filter)
    }
    setNotifView(false)
    return run('threads', async () => {
      updateView((s) => showList(s, record ? listEntry({ kind: 'history', filter: filter !== undefined ? filter : pastFilter }) : undefined))
      if (record) setFocusPane('list')
      // DB から読み直す前に、控え(なければ空)をすぐ出す。ここで履歴を undefined のままにすると、読み終えるまで直前の板の一覧が映る
      if (!history) setHistory(historyCache.current ?? historyList ?? [])
      setHistoryShown(true)
      if (!store) return
      const [list, posts] = await Promise.all([loadHistory(store), store.listPostHistory()])
      setHistory(list)
      setPostHistory(posts)
      setHistoryVersion((v) => v + 1)
      // お気に入りのスレは、新着の数も合わせて取り直す(絞り込みがお気に入りのとき)
      if (filter === 'fav') {
        await reloadFavThreads(store)
        setFavVersion((v) => v + 1)
      }
    })
  }

  /** 設定を開く。PC は自分のウィンドウ(メインの外へ出せる)、スマホ・web 版は画面の中 */
  const openSettings = (tab: SettingsTab) => {
    if (isMobile || !canOpenToolWindow) return setSettingsTab(tab)
    void openToolWindow('settings', { tab }).catch(backgroundError('設定のウィンドウ'))
  }
  /** いまスレ一覧に出しているもの(戻る・進むで覚える) */
  const currentListTarget = (): ListTarget | undefined =>
    notifView ? { kind: 'notifications' } : history ? { kind: 'history', filter: pastFilter } : board ? { kind: 'board', board } : undefined
  /** 一覧のタブで絞り込みを変えた。戻る・進むで同じ絞り込みに戻せるよう、履歴の項目も変える */
  const changePastFilter = (filter: ListFilter | null) => {
    setPastFilter(filter)
    updateView((s) => updateNearest(s, listEntry({ kind: 'history', filter })))
  }
  /** 通知(溜めた知らせ)をスレ一覧の所に出す(PC)。スマホはポップアップ */
  const openNotifications = (record = true) => {
    if (isMobile) return setNotifOpen(true)
    updateView((s) => showList(s, record ? listEntry({ kind: 'notifications' }) : undefined))
    if (record) setFocusPane('list')
    setHistoryShown(false)
    setNotifView(true)
    const log = settingsRef.current.notificationLog
    if (log.some((n) => !n.read)) updateSetting('notificationLog', log.map((n) => (n.read ? n : { ...n, read: true })))
  }
  /** 画像のアップロード履歴(独立したポップアップ)。画像には貼ったレスを添えるので、書き込み履歴も一緒に読む */
  const openUploads = () =>
    run(null, async () => {
      if (!store) return
      const [u, posts] = await Promise.all([store.listUploads(), store.listPostHistory()])
      setPostHistory(posts)
      setUploads(u)
    })
  /** 書き込み履歴の行から: スレを開いてから、番号が分かっていればそのレスへ飛ぶ(開いたときの位置合わせのあとに) */
  const openPostEntry = (e: PostHistoryEntry) =>
    void openThread(e.thread).then(() => {
      if (e.no !== undefined) setJump({ tabId: tabIdOf(e.thread), no: e.no, seq: Date.now() })
    })
  const deletePostEntry = async (id: number) => {
    if (!store) return
    const entry = (await store.listPostHistory()).find((p) => p.id === id)
    if (entry) await new UserOps(store).postRemove(entry)
    setPostHistory(await store.listPostHistory())
  }
  /** その画像を貼ったレス(書き込み履歴の本文に URL があるもの) */
  const postedIn = (url: string) => {
    const e = postHistory?.find((p) => typeof p.body === 'string' && p.body.includes(url))
    return e ? { title: e.thread.title, no: e.no, open: () => openPostEntry(e) } : undefined
  }

  // ── お気に入りのスレ ──

  /** お気に入りのスレ。サイドバーの新着の数と ☆ の印に使うので、いつも読み込んでおく */
  const [favThreads, setFavThreads] = useState<FavoriteThreadEntry[]>([])
  // 掲示板で分かったレス数を覚える(閲覧履歴・お気に入りのスレの分だけ。hooks/useSidebarUnread)
  usePersistKnownCounts(historyCounts, historyEntries, useMemo(() => favThreads.map((f) => threadId(f.thread)), [favThreads]), sidebarUnread.loaded)
  /** お気に入り板を並べ替える(サイドバーのドラッグ・設定の一覧から)。先に並べ替えて見せてから保存する */
  const reorderFavorites = (urls: string[]) =>
    void run(null, async () => {
      if (!store || !favorites) return
      // いまの一覧から並べる(直前に足した板が、作ったときの古い一覧になくても消えないように)
      setFavorites((list) => (list ? urls.flatMap((u) => list.filter((f) => f.url === u)) : list))
      await new UserOps(store).favoriteBoardReorder(urls)
    })
  /** スレ一覧(subject.txt)から分かったレス数(スレの id → レス数)。ログには入れず、未読の数にだけ使う */
  const [favCounts, setFavCounts] = useState(new Map<string, number>())
  /** 自動 NG にユーザーが付けた印。起動時に DB から読む */
  const [markRecords, setMarkRecords] = useState<TrollMarkRecord[]>([])
  const trollMarks = useMemo<TrollMarks>(
    () =>
      markRecords.length === 0
        ? EMPTY_MARKS
        : {
            troll: new Set(markRecords.filter((m) => m.troll).map((m) => m.bodyKey)),
            notTroll: new Set(markRecords.filter((m) => !m.troll).map((m) => m.bodyKey)),
          },
    [markRecords],
  )
  /** 印を付ける・外す。画面にはすぐ出し、DB には裏で書く */
  const markTroll = (t: ThreadSummary, p: Post, troll: boolean | null, reason?: string) => {
    const key = bodyKey(p.body)
    const record: TrollMarkRecord | undefined =
      troll === null ? undefined : { bodyKey: key, troll, body: p.body, boardUrl: t.boardUrl, reason, createdAt: Date.now() }
    setMarkRecords((list) => [...list.filter((m) => m.bodyKey !== key), ...(record ? [record] : [])])
    if (!store) return
    void (record ? store.setTrollMark(record) : store.removeTrollMark(key)).catch(backgroundError('自動 NG の印の保存'))
  }
  // 印から育つ判定(utils/trollModel.ts)。ログの数え上げと学習は画面の外(workers/trollWorker.ts)で行う
  const trollJudge = useTrollModel(store, settings.autoNg, markRecords)
  // AI NG のモデルは、使う設定で、効く条件が 1 つ以上あるときだけ動かす(取ってあれば通信しない)。条件がないのに 355MB を読み込まない
  const aiNgWanted = settings.aiNgEnabled && settings.aiNgRules.some((r) => r.enabled && r.prompt.trim() !== '')
  // AI NG は AI の接続(設定 → AI の LLM)で判定する。接続先・条件・印が変わったら入れ直す
  const aiNgTarget = aiTargetOf(settings)
  useEffect(() => {
    configureAiNgEngine({ target: aiNgTarget, rules: settings.aiNgRules, overrides: settings.aiNgOverrides })
    // 接続先は中身で見る(aiTargetOf は描くたびに新しい)
  }, [aiNgTarget.provider.id, aiNgTarget.baseUrl, aiNgTarget.model, settings.aiNgRules, settings.aiNgOverrides])
  useEffect(() => {
    if (aiNgWanted) startAiModel()
    else stopAiModel()
  }, [aiNgWanted])
  // 前の判定モデル(約 355MB)のファイルを一度だけ消す
  useEffect(() => removeOldModelFiles(), [])
  /** 一覧・お気に入りスレ・履歴の取り直しで分かったレス数のうち、一番新しいもの(多いもの) */
  const knownCount = (id: string) => Math.max(favCounts.get(id) ?? 0, historyCounts.get(id) ?? 0)
  const favCountsRef = useRef(favCounts)
  favCountsRef.current = favCounts
  const [favVersion, setFavVersion] = useState(0)
  const favIds = useMemo(() => new Set(favThreads.map((f) => threadId(f.thread))), [favThreads])
  const reloadFavThreads = async (s: LogStore) => setFavThreads(await s.listFavoriteThreads())
  /** 手元の既読・レス数が変わったら、お気に入りの行にも写す(未読の数がずれないように) */
  const patchFav = (t: ThreadSummary, patch: (f: FavoriteThreadEntry) => FavoriteThreadEntry) => {
    const id = threadId(t)
    setFavThreads((list) => (list.some((f) => threadId(f.thread) === id) ? list.map((f) => (threadId(f.thread) === id ? patch(f) : f)) : list))
  }

  const syncRpc = useSync(store, {
    favoriteThreads: (s) => void reloadFavThreads(s),
    favoriteBoards: (s) => void reloadFavorites(s),
    sites: (s) => void s.listSites().then(setSites),
    uploads: (s) => void s.listUploads().then((list) => setUploads((cur) => (cur ? list : cur))),
    posts: (s) => void s.listPostHistory().then((list) => setPostHistory((cur) => (cur ? list : cur))),
    ownPosts: (s) => void syncedOwnPosts(s),
    folders: (s) => void s.listFolders().then(setFolders),
    reads: (s, dropped) => void syncedReads(s, dropped),
    retentionDays: () => settingsRef.current.logRetentionDays,
  })

  /**
   * 別の端末の履歴と既読を写す。DB は適用が書いてある。開いているタブの位置は上がるときだけ追い、下がっても読んでいる画面を動かさない。
   * 他の端末のログの削除が写ったスレ(dropped)は、タブも閉じる(消した端末と同じ見え方。開き直すと先頭から)。
   * 行がないことからは推し量らない(取得中・取得に失敗したタブにも行はない)
   */
  const syncedReads = async (s: LogStore, dropped: readonly DroppedThread[]) => {
    await reloadRecent(s)
    await reloadFavThreads(s)
    const list = await loadHistory(s)
    setHistory((cur) => (cur ? mergeSyncedHistory(cur, list) : cur))
    historyCache.current = list
    const b = boardRef.current
    if (b) {
      const st = await s.getThreadStates(b.url)
      // 画面が先に進めた既読(DB への書き込みがまだのもの)を戻さない
      if (boardRef.current?.url === b.url) setStates((cur) => mergeSyncedStates(cur, st))
    }
    const boards = [...new Set(tabsRef.current.map((x) => x.thread.boardUrl))]
    const known = new Map<string, number>()
    for (const url of boards) for (const [key, state] of await s.getThreadStates(url)) known.set(`${url}\t${key}`, state.readNo)
    const goneIds = new Set(droppedTabIds(tabsRef.current, dropped))
    // 同期は利用者の操作ではないので、フォーカスも戻るの履歴も動かさない
    if (goneIds.size > 0) dropThreads(new Map(tabsRef.current.filter((x) => goneIds.has(x.id)).map((x) => [x.id, x.thread])), true)
    // ログの既読も上げる。開き直すときの位置(既読の次)と、更新で届くレスの新着の判定がログの値を見るため
    setTabs((ts) => mapKeep(ts, (x) => {
      const next = syncedTabReadNo(x.readNo, known.get(`${x.thread.boardUrl}\t${x.thread.key}`))
      const log = x.log && next > x.log.readNo ? { ...x.log, readNo: next } : x.log
      return next === x.readNo && log === x.log ? x : { ...x, readNo: next, log }
    }))
  }

  /** 別の端末の自分のレスの印を、開いているタブへ写す(ミニマップの点と強調が変わる) */
  const syncedOwnPosts = async (s: LogStore) => {
    for (const x of tabsRef.current) {
      const own = new Set(await s.getOwnPosts(x.thread))
      setTabs((ts) => mapKeep(ts, (y) => (y.id !== x.id || sameNos(y.ownNos, own) ? y : { ...y, ownNos: own })))
    }
  }

  /** 履歴から外す。ログと既読は残す。全端末の履歴から外れる */
  const removeFromHistory = (t: ThreadSummary) => {
    if (!store) return
    const id = threadId(t)
    setRecentHistory((list) => list.filter((x) => threadId(x) !== id))
    setHistory((list) => list?.filter((h) => threadId(h.thread) !== id))
    historyCache.current = historyCache.current?.filter((h) => threadId(h.thread) !== id)
    void run(null, () => new UserOps(store).historyRemove(t))
  }

  /** お気に入りのスレの並び(id の順)。履歴のお気に入りの絞り込みで、この順に出す */
  const favOrderIds = useMemo(() => favThreads.map((f) => threadId(f.thread)), [favThreads])
  /** お気に入りのスレをつかんで動かした。見えている並びを先に映し、DB の sort を振り直す(並びは端末ごと。同期しない) */
  const reorderFavThreads = (list: ThreadSummary[]) => {
    if (!store) return
    const rank = new Map(list.map((t, i) => [threadId(t), i]))
    const next = [...favThreads].sort((a, b) => (rank.get(threadId(a.thread)) ?? Infinity) - (rank.get(threadId(b.thread)) ?? Infinity))
    setFavThreads(next)
    void run(null, async () => {
      await store.reorderFavoriteThreads(next.map((f) => f.thread))
      setFavVersion((v) => v + 1)
    })
  }

  const toggleFavoriteThread = (t: ThreadSummary) => {
    if (!store) return
    const on = favIds.has(threadId(t))
    void run(null, async () => {
      const ops = new UserOps(store)
      await (on ? ops.favoriteThreadRemove(t) : ops.favoriteThreadAdd(t))
      await reloadFavThreads(store)
    })
  }

  /**
   * お気に入りのスレの新着を確かめる。閲覧履歴と同じく、板ごとにスレ一覧(subject.txt)を 1 回だけ取り、
   * 載っていればそのレス数を新しい数にする(本文は取りに行かないので軽い)。
   * fetchDats(まとめて更新)のときは、新着のあるスレと、一覧に載っていない(dat 落ちかもしれない)スレの本文も取る
   */
  const checkFavThreads = async (s: LogStore, fetchDats: boolean) => {
    const list = await s.listFavoriteThreads()
    const before = new Map(favCountsRef.current)
    const byBoard = groupByBoard(list)
    const counts = new Map(favCountsRef.current)
    for (const [boardUrl, entries] of byBoard) {
      const connectorId = entries[0].thread.connectorId
      let subject: Map<string, ThreadSummary>
      try {
        // 裏で確かめるときは、少し前に取った一覧を使い回す(まとめて更新は取り直す)
        const b = { connectorId, url: boardUrl, name: '' }
        const startedAt = Date.now()
        const threads = fetchDats ? await connectorOf(connectorId).listThreads(b, ctx) : (await listForWatch(b)).list
        if (fetchDats) rememberList(boardUrl, threads, startedAt)
        subject = new Map(threads.map((t) => [t.key, t]))
      } catch {
        continue // 板ごと取れなかったら、この板は今回は見送る
      }
      for (const f of entries) {
        const live = subject.get(f.thread.key)
        if (live) counts.set(threadId(f.thread), live.postCount)
        if (!fetchDats || f.status === 'archived') continue
        if (!live || live.postCount > f.postCount) await fetchThread(s, f.thread, { auto: true }).catch(() => undefined)
      }
      setFavCounts(new Map(counts))
    }
    await reloadFavThreads(s)
    // 札の数が変わったので、一覧の未読の顔ぶれも更新する
    setFavVersion((v) => v + 1)
    // 裏で確かめたときだけ、新着を知らせる(まとめて更新は、利用者が一覧を見ているので知らせない)
    if (!fetchDats) {
      const byId = new Map(list.map((f) => [threadId(f.thread), f]))
      const added = favIncreases(
        list.filter((f) => f.postCount > 0).map((f) => ({ id: threadId(f.thread), title: f.thread.title, readNo: f.readNo, localCount: f.postCount })),
        before,
        counts,
      )
      if (added.length === 1) {
        const f = byId.get(added[0].id)!
        // 押したら、最初の新着のレスへ飛ぶ(開く位置の設定が一番下などでも、新着の頭から読める)
        notify({ icon: 'bookmark', title: `お気に入りのスレに新着 +${added[0].added}`, body: f.thread.title, onClick: () => latest.current.openPost(f.thread, f.readNo + 1), keep: { thread: f.thread, no: f.readNo + 1 } })
      } else if (added.length > 1) {
        notify({
          icon: 'bookmark',
          title: `お気に入りのスレ ${added.length} 件に新着`,
          body: added
            .slice(0, 3)
            .map((a) => `+${a.added} ${a.title}`)
            .join('\n') + (added.length > 3 ? `\n(ほか ${added.length - 3} 件)` : ''),
          onClick: () => latest.current.openFavThreads(),
          keep: true,
        })
      }
    }
  }

  /**
   * 定期的な見張りと、あとで押される通知から呼ぶ関数は、いつもいまのものを使う
   * (見張りを始めたときの関数を持ち続けると、そのころの状態(開いていたタブなど)で動いてしまうため)
   */
  const latest = useRef({
    openThread: (t: ThreadSummary) => void openThread(t),
    openPost: (t: ThreadSummary, no: number) => void openPost(t, no),
    openFavThreads: () => void openFavThreads(),
    checkFavThreads,
  })
  latest.current = {
    openThread: (t: ThreadSummary) => void openThread(t),
    openPost: (t: ThreadSummary, no: number) => void openPost(t, no),
    openFavThreads: () => void openFavThreads(),
    checkFavThreads,
  }

  /** まとめて更新(スレ一覧の更新ボタン・引っぱって更新) */
  const refreshFavThreads = () =>
    run('threads', async () => {
      if (!store) return
      await checkFavThreads(store, true)
      setFavVersion((v) => v + 1)
    })

  /** お気に入りのスレ: 「履歴」をお気に入りの絞り込みで開く */
  const openFavThreads = (record = true) => openHistory(record, 'fav')

  // 数分おきに、お気に入りのスレの新着の数だけを確かめる(起動してしばらくしたら一度)。
  // 窓を小さくしているあいだも確かめる(新着を OS の通知で知るため。前は見えていないあいだ休み、戻したときに溜まった知らせが一度に出ていた)
  const hasFavThreads = favThreads.length > 0
  useEffect(() => {
    if (!store || settings.favCheckMin <= 0 || !hasFavThreads) return
    const check = () => void latest.current.checkFavThreads(store, false).catch(() => undefined)
    const first = setTimeout(check, 5000)
    const timer = setInterval(check, settings.favCheckMin * 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [store, settings.favCheckMin, hasFavThreads])

  // 閲覧履歴(既読のスレ)の新着を、設定の分ごとに板のスレ一覧で確かめる
  const refreshHistoryRef = useRef(refreshHistory)
  refreshHistoryRef.current = refreshHistory
  useEffect(() => {
    if (!store || settings.historyCheckMin <= 0) return
    const minutes = Math.max(5, settings.historyCheckMin)
    const check = () => {
      if (isAppVisible()) void refreshHistoryRef.current(false)
    }
    const first = setTimeout(check, 30_000)
    const timer = setInterval(check, minutes * 60_000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [store, settings.historyCheckMin])

  // ── タブ ──

  const patchTab = (id: string, patch: Partial<Tab>) => {
    const keys = Object.keys(patch) as (keyof Tab)[]
    setTabs((ts) => mapKeep(ts, (t) => (t.id === id && keys.some((k) => t[k] !== patch[k]) ? { ...t, ...patch } : t)))
  }

  const inflight = useRef(new Map<string, Promise<ThreadLog>>())
  /** ログを削除したスレ。削除の前に始まった取得・既読の記録が、あとから一覧の印を書き戻さないように覚えておく(開き直したら外す) */
  const deletedIds = useRef(new Set<string>())
  /**
   * スレを取りに行って保存し、そのタブの表示を差し替える。
   * 同じスレを取りに行っている最中なら、それを待つ。force なら、待ったあとでもう一度取りに行く
   * (書き込んだ直後は、自分のレスが入った状態を必ず取りたいので)
   */
  const fetchThread = async (
    s: LogStore,
    t: ThreadSummary,
    // keepUnread: 「ここから未読」を動かさない(開いたときの取得。線は更新したときだけ引き直す)
    // local: 呼ぶ側で読んだばかりの DB のログ(読み直さないため)
    // auto: 自動更新・裏での取得(何も届かなければ、ツリーの新着の印を残す)
    opts: { force?: boolean; keepUnread?: boolean; local?: ThreadLog | null; auto?: boolean } = {},
  ): Promise<ThreadLog | undefined> => {
    const id = threadId(t)
    const running = inflight.current.get(id)
    if (running) {
      await running
      if (!opts.force) return undefined
    }
    const job = (async () => {
      patchTab(id, { loading: true, error: undefined })
      try {
        // 手元のログ(タブで開いていればそれ、なければ DB)に、取ってきた差分を当てはめる。
        // 取得のたびにスレ全体を DB から読み直さないため(1000 レスのスレほど効く)
        const inTab = tabsRef.current.find((x) => x.id === id)?.log
        // 別の取得を待ったときは、local はもう古い
        const before = inTab && inTab.cursor !== null ? inTab : !running && opts.local !== undefined ? opts.local : await s.loadThread(t)
        const r = await connectorOf(t.connectorId).fetchPosts(t, before?.cursor ?? null, ctx)
        await s.saveFetch(t, r)
        // 左のメニューの未読(届いた分だけ未読が増える)
        reloadUnreadSoon(s)
        const saved = applyFetch(before, t, r)
        const changed = saved !== before
        // 「ここから未読」は、更新のときその時点の既読位置の次へ引き直す(開いた時点のままだと、読み終えても線が残る)。
        // 開いたときの取得では動かさない(開いた直後に見えたレスが既読になり、線が下へずれる)。
        // 変わらなければログを差し替えない(描き直さない)。
        // レスへの反応(ふたばのそうだねなど)は新着がなくても増えるので、届いたら写す
        const reactions = r.reactions && new Map(Object.entries(r.reactions).map(([k, v]) => [Number(k), v] as const))
        setTabs((ts) =>
          mapKeep(ts, (x) => {
            if (x.id !== id) return x
            const unreadFrom = opts.keepUnread ? x.unreadFrom : x.readNo + 1
            // ツリーの新着の印は、この更新で届いた分だけ(既読の次から全部ではない。ツリーの既読は途切れずに見た所までしか進まないため)
            const freshFrom = opts.keepUnread
              ? x.freshFrom
              : treeFreshFrom({ current: x.freshFrom, readNo: x.readNo, lastBefore: before?.posts.at(-1)?.no ?? 0, arrived: changed, manual: !opts.auto })
            if (!changed && x.log && unreadFrom === x.unreadFrom && freshFrom === x.freshFrom && !reactions) return x
            return {
              ...x,
              log: changed || !x.log ? saved : x.log,
              unreadFrom,
              freshFrom,
              ...(reactions && { reactions: new Map([...(x.reactions ?? []), ...reactions]) }),
            }
          }),
        )
        // 別の端末で付けた自分のレスの印は、取り直すたびに写す(同期の適用と更新が前後しても揃う)
        const own = new Set(await s.getOwnPosts(t))
        setTabs((ts) => mapKeep(ts, (x) => (x.id !== id || sameNos(x.ownNos, own) ? x : { ...x, ownNos: own })))
        // 自分宛てのレスが新しく届いたら知らせる(初めて開いたスレの、もとからあるレスでは知らせない)
        if (changed && before) await notifyReplies(s, t, saved, before.postCount)
        if (changed) {
          patchFav(t, (f) => ({ ...f, postCount: saved.postCount, status: saved.status, thread: { ...f.thread, postCount: saved.postCount } }))
          // 閲覧履歴の一覧の行も、取ってきたレス数と dat 落ちを写す
          setHistory((list) =>
            list &&
            mapKeep(list, (h) =>
              threadId(h.thread) === id ? { ...h, postCount: saved.postCount, status: saved.status, thread: { ...h.thread, postCount: saved.postCount } } : h,
            ),
          )
        }
        // スレ一覧の印(レス数・dat 落ち)は、このスレの 1 行だけ書き換える(板全体を読み直さない)。
        // 取っている間にログを削除したスレは書き戻さない(一覧で「見たスレ」に戻ってしまう)
        if (changed && boardRef.current?.url === t.boardUrl && !deletedIds.current.has(id))
          setStates((m) => {
            const cur = m.get(t.key)
            // 既読は、一覧の値・取った時点の値・開いているタブの値の大きい方(1 画面に収まるスレは開いてすぐ全部既読になり、
            // 取得より先に既読を書くので、取った時点の値だけだと未読が残って見えた)
            const tabRead = tabsRef.current.find((x) => x.id === id)?.readNo ?? 0
            return new Map(m).set(t.key, { postCount: saved.postCount, readNo: Math.max(cur?.readNo ?? saved.readNo, tabRead), status: saved.status })
          })
        return saved
      } catch (e) {
        // 読めなかった理由をタブに覚える(レスがまだないときは、スレ表示に取り直しのボタンと一緒に出す)
        patchTab(id, { error: loadErrorText(e) })
        throw e
      } finally {
        patchTab(id, { loading: false })
      }
    })()
    inflight.current.set(id, job)
    try {
      return await job
    } finally {
      if (inflight.current.get(id) === job) inflight.current.delete(id)
    }
  }

  /** 新着の中に、自分の書き込みへのアンカーがあれば通知する。たくさんあるときは 3 件までにしてまとめる */
  const notifyReplies = async (s: LogStore, t: ThreadSummary, log: ThreadLog, beforeCount: number) => {
    const own = new Set(await s.getOwnPosts(t))
    if (own.size === 0) return
    const resolve = makeAnchorResolver(log.posts, findConnector(t.connectorId)?.anchorTarget)
    const replies = log.posts.filter((p) => p.no > beforeCount && !own.has(p.no) && anchorTargets(p.body, resolve).some((n) => own.has(n)))
    replies.slice(0, 3).forEach((p, i) =>
      notify({
        icon: 'alternate_email',
        title: `あなた宛てのレス: ${log.title}`,
        body: `${p.no}: ${p.body}${i === 2 && replies.length > 3 ? `\n(ほか ${replies.length - 3} 件)` : ''}`,
        onClick: () => latest.current.openPost(t, p.no),
        keep: { thread: t, no: p.no },
      }),
    )
  }

  /** スレを(タブがなければ開いて)そのレスへ飛ぶ */
  const openPost = async (t: ThreadSummary, no: number) => {
    await openThread(t)
    setJump({ tabId: tabIdOf(t), no, seq: Date.now() })
  }

  /** タブにログを読み込み(手元のものをすぐ出す)、差分を取りに行く */
  const loadTab = async (s: LogStore, t: ThreadSummary) => {
    const id = threadId(t)
    const started = performance.now()
    const [first, own] = await Promise.all([s.loadThread(t), s.getOwnPosts(t)])
    // 整理で消えたログは、同期の表から既読と履歴を戻す。ログの削除はリセットがあるので戻らない
    const local = first ?? ((await restoreThreadRead(s.db, { boardUrl: t.boardUrl, key: t.key, connectorId: t.connectorId, title: t.title, createdAt: t.createdAt?.getTime() ?? null }).catch(() => false)) ? await s.loadThread(t) : null)
    // スマホ: スレ表示が右からすべり込んでいる間(SLIDE_MS)はレスを並べない。並べるのは重く、すべりがカクつくので、
    // すべり込み終わってから並べる(その間はヘッダーと書き込み欄だけの軽い画面)
    if (isMobile) {
      const wait = SLIDE_MS - (performance.now() - started)
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    }
    // レスを並べるのは重いので、急ぎでない更新にする(先に出したヘッダー・書き込み欄の操作を止めない)
    startTransition(() => patchTab(id, {
      log: local ?? { title: t.title, posts: [], cursor: null, postCount: 0, readNo: 0, status: 'active' },
      unreadFrom: (local?.readNo ?? 0) + 1,
      freshFrom: (local?.readNo ?? 0) + 1,
      readNo: local?.readNo ?? 0,
      ownNos: new Set(own),
    }))
    const fetched = await fetchThread(s, t, { keepUnread: true, local })
    if (fetched && fetched.posts.length > 0) return
    // 手元にもサーバーにもレスがなければ、ないスレ(番号の間違い・とうに消えたスレ)として知らせる
    const after = await s.loadThread(t)
    if (!after || (after.posts.length === 0 && after.status === 'archived'))
      notify({ icon: 'error', title: 'スレが見つかりませんでした', body: `${t.title || t.key}\ndat 落ちして過去ログもないか、ない番号のスレです` })
  }

  /** タブを選んで、そのスレを見せる(1 画面でスレ一覧を出していても、スレ表示に切り替える)。record が false なら履歴に積まない */
  const selectTab = (id: string, record = true) => {
    setFocusPane('thread')
    const tab = tabsRef.current.find((t) => t.id === id)
    updateView((s) => showThread(s, id, record && tab ? threadEntry(tab.thread) : undefined))
    if (store && tab && !tab.log) void run('posts', () => loadTab(store, tab.thread))
  }

  /** そのスレを開いているタブ。板の URL の書き方(5ch.net と 5ch.io、http と https、末尾の / など)が違っても同じスレとみなす */
  const findTab = (t: ThreadSummary) => tabsRef.current.find((x) => x.id === threadId(t)) ?? tabsRef.current.find((x) => x.thread.key === t.key && favoriteKey(x.thread.boardUrl) === favoriteKey(t.boardUrl))
  /** 開いたあとに飛ぶ先のタブの id(書き方の違う URL から開いたときは、もとからあるタブ) */
  const tabIdOf = (t: ThreadSummary) => findTab(t)?.id ?? threadId(t)
  /** スレを開く。record が false(戻る・進む)なら履歴に積まない */
  const openThread = (t: ThreadSummary, opts: { newTab?: boolean; record?: boolean } = {}) =>
    run('posts', async () => {
      if (!store) return
      const id = threadId(t)
      // 同じスレを別の書き方の URL(5ch.net と 5ch.io、http と https など)で開いたときも、開いているタブを使う(同じスレのタブを 2 つ作らない)
      const existing = findTab(t)
      if (existing) {
        // もう開いているスレは、そのタブに移って差分を取りに行く(スレ一覧で新着があるのを見て押したとき)
        selectTab(existing.id, opts.record ?? true)
        // 実況モード中のタブは、実況モードの間隔で取りに行くので、ここでは取りに行かない
        if (existing.log && !inLive(existing)) await fetchThread(store, existing.thread)
        return
      }
      // スマホはタブを使わない(閲覧履歴が代わり)。いつも今のスレを置き換える
      const current = view.current.activeId
      const currentTab = tabsRef.current.find((x) => x.id === current)
      // 固定したタブからは、いつも新しいタブで開く(固定したスレを置き換えてしまわないように)
      const inNew = settings.tabsEnabled && !isMobile && (!!currentTab?.pinned || (opts.newTab ?? settings.openInNewTab))
      setTabs((ts) => {
        const i = ts.findIndex((x) => x.id === current)
        if (i < 0) return [...ts, newTab(t)]
        // 置き換えるときは、固定・グループはそのタブのまま(Chrome の固定したタブで別のページへ移るのと同じ)
        if (!inNew) return ts.map((x, j) => (j === i ? { ...newTab(t), pinned: x.pinned, groupId: x.groupId } : x))
        // 新しいタブは開いているタブの右に(同じグループに入る。固定したタブの右なら固定の列の外に)
        return insertTab(ts, newTab(t), current)
      })
      // 1 画面のときは、スレ一覧を閉じてスレ表示に切り替える(通知や本文のリンクから開いたときも)
      updateView((s) => showThread(s, id, (opts.record ?? true) ? threadEntry(t) : undefined))
      setFocusPane('thread')
      deletedIds.current.delete(id)
      await loadTab(store, t)
      // 読み込んでいる間にログを削除したら、閲覧履歴を読み直さない(消す前の DB から、消したスレが戻ってくる)
      if (deletedIds.current.has(id)) return
      // 閲覧履歴を出していても、開いただけでは並びを変えない(見た順に動かすのは、利用者が更新したとき)。
      // まだ並びにないスレ(板から開いた)だけ、末尾に足す
      if (history && !history.some((h) => threadId(h.thread) === id)) {
        const fresh = await loadHistory(store)
        const added = fresh.find((h) => threadId(h.thread) === id)
        if (added) setHistory((list) => (list ? [...list, added] : list))
      }
      await reloadRecent(store)
    })

  /** 閉じたタブのスレ(新しいものが後ろ)。Shift+X で開き直す */
  const closedTabs = useRef<ThreadSummary[]>([])
  /** タブを閉じる。stayOnList なら(1 画面でスレ一覧に戻るとき)、隣のタブは裏で選ぶだけにして、スレ表示も戻るの履歴も変えない */
  const closeTabs = (ids: string[], stayOnList = single && view.current.listOpen, remember = true) => {
    const ts = tabsRef.current
    setTabs(ts.filter((t) => !ids.includes(t.id)))
    // 閉じたタブは、開き直せるように覚えておく(ログを消して閉じたものは覚えない)
    if (remember) closedTabs.current = [...closedTabs.current, ...ts.filter((t) => ids.includes(t.id)).map((t) => t.thread)].slice(-CLOSED_TABS_MAX)
    // 選んでいたタブを閉じたら、右隣(なければ左隣)へ移る
    const next = nextAfterClose(view.current.activeId, ts.map((t) => t.id), ids)
    if (!next.changed) return
    if (next.id && !stayOnList) selectTab(next.id)
    else {
      updateView((s) => selectQuietly(s, next.id))
      // 裏で選んだタブがそのまま表に出るとき(2 画面・同期で閉じたとき)は、まだ読み込んでいなければ読み込む
      const tab = ts.find((t) => t.id === next.id)
      if (store && tab && !tab.log && !(single && view.current.listOpen)) void run('posts', () => loadTab(store, tab.thread))
    }
  }

  /**
   * ログを消したスレを画面から外す(手元の削除と、他の端末の削除が写ったときの両方)。
   * タブを閉じ(開き直すの一覧に入れない)、覚えた位置を捨て、戻る・進むの履歴・閲覧履歴・一覧の印から外す
   */
  const dropThreads = (targets: Map<string, ThreadSummary>, stayOnList?: boolean) => {
    // 消す前に始まった取得・既読の記録と、閉じるときに届く既読を書き戻さない
    for (const id of targets.keys()) {
      deletedIds.current.add(id)
      forgetClosedPosition(id)
    }
    // スマホはタブを使わない: 開いているスレを消したら、隣のタブを選ぶのではなく、消したスレを履歴から外して前の画面へ戻る
    const closingShown = isMobile && !!view.current.activeId && targets.has(view.current.activeId)
    closeTabs([...targets.keys()].filter((id) => tabsRef.current.some((t) => t.id === id)), closingShown || stayOnList, false)
    // 消したスレは戻る・進むの履歴からも外す(戻るで開き直さないように)
    updateView((s) => forget(s, new Set([...targets.values()].map((t) => threadEntry(t).key))))
    if (closingShown) {
      const back = view.current.stack[view.current.index]
      if (back) applyNav(back.value)
      else returnToList()
    }
    const gone = (t: ThreadSummary) => targets.has(threadId(t))
    setRecentHistory((list) => list.filter((t) => !gone(t)))
    setHistory((list) => list?.filter((h) => !gone(h.thread)))
    historyCache.current = historyCache.current?.filter((h) => !gone(h.thread))
    // 左のメニューの未読からもすぐ外す(DB の削除が終わったら読み直す。deleteLogs)
    sidebarUnread.drop(gone)
    forgetKnownCounts(targets.keys())
    // お気に入りのスレは、ログが消えると手元のレス数が 0(まだ取っていない扱い)。DB を読み直す前にサイドバーの札から外す
    setFavThreads((list) => list.map((f) => (gone(f.thread) ? { ...f, postCount: 0, readNo: 0 } : f)))
    // 掲示板で分かった数も捨てる(残すと、開き直したときに古い数で未読が出る)
    const without = (m: Map<string, number>) => {
      if (![...targets.keys()].some((id) => m.has(id))) return m
      const next = new Map(m)
      for (const id of targets.keys()) next.delete(id)
      return next
    }
    setHistoryCounts(without)
    setFavCounts(without)
    setStates((m) => {
      const boardUrl = boardRef.current?.url
      const keys = [...targets.values()].filter((t) => t.boardUrl === boardUrl).map((t) => t.key)
      if (keys.length === 0) return m
      const next = new Map(m)
      keys.forEach((k) => next.delete(k))
      return next
    })
  }

  /** ログを消してタブを閉じる(Delete キー・タブの右クリック・スレ表示のボタン) */
  const deleteLogs = (ids: string[], extra: ThreadSummary[] = [], stayOnList?: boolean) => {
    if (!store) return
    // タブで開いているスレに加えて、閲覧履歴から選んだスレ(タブにないもの)も消す
    const targets = new Map<string, ThreadSummary>()
    for (const t of tabsRef.current) if (ids.includes(t.id)) targets.set(t.id, t.thread)
    for (const t of extra) targets.set(threadId(t), t)
    // 先に画面から消す(DB の処理を待たない)
    dropThreads(targets, stayOnList)
    // DB は裏で消す。取りに行っている最中のスレは、終わるのを待ってから(消したあとに書き戻されないように)
    void run(null, async () => {
      await Promise.all([...targets.keys()].map((id) => inflight.current.get(id)?.catch(() => undefined)))
      await new UserOps(store).deleteLogs([...targets.values()])
      reloadUnreadSoon(store)
    })
  }

  /** 開いているタブの「いま見えているところまでの既読をすぐ知らせる」関数(スレ表示が預ける) */
  const readFlush = useRef<(() => void) | undefined>(undefined)
  /**
   * 開いているスレを手で更新する(更新ボタン・R キー・引っぱって更新)。
   * 続けて押してもサーバーに何度も取りに行かないよう、同じスレは REFRESH_COOLDOWN_MS あける(自動更新は別)
   */
  const refreshThread = () =>
    run('posts', async () => {
      if (!store || !activeTab) return
      // 実況モードの間は、実況モードの間隔で取りに行くので、手では取りに行かない(更新ボタンは残りの時間を出して押せなくしている)。
      // まだレスがない(最初の読み込みに失敗した)ときは、取り直しのボタンが効くように通す
      if (inLive(activeTab)) return
      const now = Date.now()
      // 既読の記録が間に合っていないと、「ここから未読」を古い位置で引き直してしまうので、先に記録する
      readFlush.current?.()
      if (now < (activeTab.refreshReadyAt ?? 0)) {
        // クールダウン中は取りに行かず、「ここから未読」だけ、いま読んだところの次に引き直す
        // (一番下まで読んでいれば全部既読になり、線は消える)
        const id = activeTab.id
        // ツリーの新着の印も、読んだところまでは消す
        setTabs((ts) =>
          ts.map((x) => (x.id === id && (x.unreadFrom !== x.readNo + 1 || x.freshFrom <= x.readNo) ? { ...x, unreadFrom: x.readNo + 1, freshFrom: Math.max(x.freshFrom, x.readNo + 1) } : x)),
        )
        return
      }
      // 明ける時刻をタブに持たせ、更新ボタンに残りを出す
      patchTab(activeTab.id, { refreshReadyAt: now + REFRESH_COOLDOWN_MS })
      await fetchThread(store, activeTab.thread)
    })

  // ── スレ一覧のクールダウン(書き込みの連投は掲示板のサーバーが抑える) ──
  /** スレ一覧を手で更新したあとのクールダウンが明ける時刻 */
  const [listReadyAt, setListReadyAt] = useState<number>()
  /**
   * スレ一覧を手で更新する(更新ボタン・引っぱって更新)。クールダウン中は取りに行かず、画面の印だけ片付ける:
   * 板の「新」の印は、前に一覧を取った時刻を境目にして外す(もう見たスレなので)。未読の顔ぶれと位置はスレ一覧の側で引き直す
   */
  const manualListRefresh = (refresh: () => Promise<void> | void) => () => {
    const now = Date.now()
    if (now < (listReadyAt ?? 0)) {
      const b = boardRef.current
      if (b && !history) setNewSince(settingsRef.current.boardVisits[b.url])
      return
    }
    setListReadyAt(now + LIST_REFRESH_COOLDOWN_MS)
    return refresh()
  }

  /** スレ一覧を手で更新する(更新ボタン・R・F5 で同じもの)。通知を出しているときは取り直すものがない */
  const refreshList = notifView
    ? undefined
    : history
      ? // 閲覧履歴の更新は時間がかかるので、引っぱったときの丸い矢印は待たずに引っ込め、ヘッダーの下の帯だけで知らせる。
        // お気に入りの絞り込みのときは、お気に入りのスレの新着を確かめる
        manualListRefresh(() => {
          void (pastFilter === 'fav' ? refreshFavThreads() : refreshHistory())
        })
      : board
        ? manualListRefresh(() => openBoard(board, false))
        : undefined

  const refreshAll = () =>
    run(null, async () => {
      if (!store) return
      setRefreshingAll(true)
      try {
        let failed: unknown
        for (const t of tabsRef.current) {
          // もう増えないスレは取りに行かない(自動更新と同じ)
          if (t.log && (t.log.status === 'archived' || isFull(t.thread, t.log.posts))) continue
          // 実況モード中のタブは、実況モードの間隔で取りに行く
          if (inLive(t)) continue
          try {
            if (t.log) await fetchThread(store, t.thread)
            else await loadTab(store, t.thread)
          } catch (e) {
            // 残りのタブは続ける。失敗は最後にまとめて知らせる
            failed ??= e
          }
        }
        if (failed !== undefined) throw failed
      } finally {
        setRefreshingAll(false)
      }
    })

  /**
   * 自動更新(開いているタブだけ)。手での更新とは分け、クールダウンは始めない。
   * 次のときは取りに行かない(サーバーに無駄な読み込みを送り続けないため):
   * - アプリが見えていない(最小化など)
   * - dat 落ち・1000 到達で、もう増えないスレ
   * 前の取得が終わっていなければ、fetchThread がその回を飛ばす
   */
  /** 自動更新・実況モードで続けて失敗した回数。失敗が続いたら次までの待ちを倍々に延ばす(backoffMs。掲示板が落ちているときに同じ間隔で叩き続けない) */
  const autoFailStreak = useRef(0)
  /** 失敗のあと、この時刻までは自動更新を見送る */
  const autoSkipUntil = useRef(0)
  /** 取りに行ったかどうかと、失敗したかを返す */
  const autoRefresh = async (): Promise<{ failed: boolean }> => {
    const t = activeTab
    if (!store || !t?.log) return { failed: false }
    if (Date.now() < autoSkipUntil.current) return { failed: false }
    if (!shouldAutoRefresh({ visible: isAppVisible(), status: t.log.status, postCount: t.log.posts.length, maxPosts: findConnector(t.thread.connectorId)?.maxPosts })) return { failed: false }
    readFlush.current?.()
    try {
      await fetchThread(store, t.thread, { auto: true })
      autoFailStreak.current = 0
      return { failed: false }
    } catch {
      autoFailStreak.current++
      autoSkipUntil.current = Date.now() + backoffMs(Math.max(1, settings.autoRefreshSec) * 1000, autoFailStreak.current)
      return { failed: true }
    }
  }
  const autoRefreshRef = useRef(autoRefresh)
  autoRefreshRef.current = autoRefresh
  /** 実況モードを入れているタブ。開いているタブなら、ふだんの自動更新の代わりに実況モードの間隔で更新する */
  const [liveTabId, setLiveTabId] = useState<string>()
  const liveId = liveTabId !== undefined && liveTabId === activeId ? liveTabId : undefined
  /** そのタブを実況モードで更新しているか(手での更新はしない)。まだレスがなければ、取り直せるように外す */
  const inLive = (t: Tab) => t.id === liveId && !!t.log?.posts.length
  const refreshSec = liveId ? 0 : settings.autoRefreshSec
  useEffect(() => {
    if (!activeId || refreshSec <= 0) return
    const id = setInterval(() => void autoRefreshRef.current(), refreshSec * 1000)
    return () => clearInterval(id)
  }, [activeId, refreshSec])
  // 実況モード: 入ったらすぐ取りに行き、取り終えてから間隔ごとに取りに行く。
  // 次に取りに行く時刻をタブに持たせ、更新ボタンに残りを出す(取りに行っている間は持たせない)
  const patchTabRef = useRef(patchTab)
  patchTabRef.current = patchTab
  const liveSec = settings.liveRefreshSec
  useEffect(() => {
    if (!liveId) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const cycle = async () => {
      patchTabRef.current(liveId, { liveRefreshAt: undefined })
      autoSkipUntil.current = 0 // 実況モードは自分で待ちを延ばす(下)
      const { failed } = await autoRefreshRef.current()
      if (stopped) return
      // 失敗が続いたら、次までの待ちを倍々に延ばす(掲示板が落ちているときに 3 秒ごとに叩き続けない)
      const wait = failed ? backoffMs(liveSec * 1000, autoFailStreak.current) : liveSec * 1000
      autoSkipUntil.current = 0
      patchTabRef.current(liveId, { liveRefreshAt: Date.now() + wait })
      timer = setTimeout(() => void cycle(), wait)
    }
    void cycle()
    return () => {
      stopped = true
      clearTimeout(timer)
      patchTabRef.current(liveId, { liveRefreshAt: undefined })
    }
  }, [liveId, liveSec])

  /** キー操作の対象: 選んでいるタブがあれば、それと開いているタブ。なければ開いているタブだけ */
  const targetTabs = () => {
    const ids = tabsRef.current.map((t) => t.id).filter((id) => selectedTabs.has(id) || id === activeId)
    return ids.length > 0 ? ids : activeId ? [activeId] : []
  }
  // 押し続けて切り替えている途中の、選んでいる印の付いたタブ(まだスレ表示は切り替えていない)
  const [tabPreview, setTabPreview] = useState<string>()
  const tabPreviewRef = useRef<string | undefined>(undefined)
  const tabCommitTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** 最後にタブ送りのキーを押した時刻 */
  const lastTabKey = useRef(-Infinity)
  const commitTabPreview = () => {
    clearTimeout(tabCommitTimer.current)
    const id = tabPreviewRef.current
    tabPreviewRef.current = undefined
    setTabPreview(undefined)
    if (id) keyRef.current.selectTab(id)
  }
  /** F5 で更新するもの。キー操作を受け取っている方(上に線が出ている方)。スレを開いていなければスレ一覧 */
  const reload = () => {
    if (activeTab?.log && !listFocused) return void refreshThread()
    void refreshList?.()
  }
  /** Ctrl+E(設定で変えられる): キー操作を受け取る方を、スレ一覧とスレ表示で入れ替える(1 画面なら見せる方を入れ替える) */
  const toggleFocus = () => {
    // 入力欄にいたら抜ける(そのままだと J・K などが入力欄に入ってしまう)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    if (single) {
      if (threadShown) returnToList()
      else if (activeId) selectTab(activeId)
      return
    }
    if (activeId !== undefined) setFocusPane(listFocused ? 'thread' : 'list')
  }
  /**
   * 未読の巡回: 未読のあるタブ → 未読のあるお気に入りのスレ の順に、いま見ているものの次へ移り、新着の頭から読む。
   * 新しく取りには行かない(タブは手元の未読、お気に入りのスレは見張りで分かったレス数で決める)
   */
  const patrol = () => {
    const list: { id: string; open: () => void }[] = []
    for (const t of tabsRef.current) {
      if (!t.log || t.log.posts.length <= t.readNo) continue
      const id = t.id
      const from = t.readNo + 1
      list.push({
        id,
        open: () => {
          selectTab(id)
          setJump({ tabId: id, no: from, seq: Date.now() })
        },
      })
    }
    for (const f of favThreads) {
      const id = threadId(f.thread)
      if (f.postCount === 0 || list.some((x) => x.id === id)) continue
      if ((favCounts.get(id) ?? f.postCount) <= f.readNo) continue
      list.push({ id, open: () => void openThread(f.thread) })
    }
    if (list.length === 0) return notify({ icon: 'done_all', title: '未読のスレはありません', body: '開いているタブとお気に入りのスレは、全部読んであります' })
    const i = list.findIndex((x) => x.id === activeId)
    list[(i + 1) % list.length].open()
  }

  /** コマンドパレットに並べるもの。開いたときに、いまの板・タブ・お気に入りから作る */
  const paletteItems = (): PaletteItem[] => {
    const set = (patch: Partial<AppSettings>) => {
      for (const [k, v] of Object.entries(patch)) updateSetting(k as keyof AppSettings, v as never)
    }
    return [
      ...tabsRef.current.map((t) => ({ group: 'タブ', label: t.log?.title || t.thread.title, icon: 'tab', run: () => selectTab(t.id) })),
      ...(favorites ?? []).map((b) => ({
        group: '板',
        label: settings.boardMeta[b.url]?.alias || b.name,
        keywords: `${b.name} ${b.url}`,
        icon: 'forum',
        run: () => void openBoard(b),
      })),
      ...favThreads.map((f) => ({ group: 'お気に入りのスレ', label: f.thread.title, icon: 'star', run: () => void openThread(f.thread) })),
      ...recentHistory.map((t) => ({ group: '最近見たスレ', label: t.title, icon: 'history', run: () => void openThread(t) })),
      { group: '開く', label: '閲覧履歴', icon: 'history', run: () => void openHistory() },
      { group: '開く', label: 'お気に入りのスレ', icon: 'bookmarks', run: () => void openFavThreads() },
      { group: '開く', label: '設定', icon: 'settings', run: () => openSettings('display') },
      ...KEY_ACTIONS.filter((a) => a.where === 'app' && a.key !== 'palette').map((a) => ({
        group: '操作',
        label: a.name,
        keywords: keymap[a.key].join(' '),
        icon: 'bolt',
        run: () => appKey(a.key),
      })),
      ...COLOR_SCHEMES.map((c) => ({ group: '配色', label: c.name, icon: 'palette', run: () => set(pickSchemeNow(settings, c.key)) })),
      ...POST_STYLES.map((p) => ({ group: 'レスの見た目', label: p.name, keywords: p.note, icon: 'style', run: () => updateSetting('postStyle', p.key) })),
    ]
  }

  /** アプリ全体のキー操作(どちらにキーが向いていても効く。割り当ては設定で変えられる) */
  const appKey = (action: KeyAction): boolean => {
    const ids = tabsRef.current.map((t) => t.id)
    const i = activeId ? ids.indexOf(activeId) : -1
    switch (action) {
      case 'nextTab':
      case 'prevTab':
        if (ids.length > 0) selectTab(ids[(i + (action === 'nextTab' ? 1 : -1) + ids.length) % ids.length])
        return true
      case 'back':
        goNav(-1)
        return true
      case 'forward':
        goNav(1)
        return true
      case 'reload':
        reload()
        return true
      case 'closeAllTabs':
        setSelectedTabs(new Set())
        // 固定したタブは残す
        closeTabs(closable(tabsRef.current).map((t) => t.id))
        return true
      case 'deleteLogAndClose': {
        const targets = targetTabs()
        if (targets.length > 0) confirmDeleteLogs(targets)
        return true
      }
      case 'closeTab':
        // スマホはタブを使わないので、閉じるのは戻ると同じ
        if (isMobile) {
          if (canBack(view.current)) goNav(-1)
          else returnToList()
          return true
        }
        setSelectedTabs(new Set())
        closeTabs(targetTabs())
        return true
      case 'reopenTab': {
        const t = closedTabs.current.pop()
        if (t) void openThread(t, { newTab: true })
        return true
      }
      case 'focusUrl': {
        const input = document.getElementById('address-input')
        if (input instanceof HTMLInputElement) {
          input.focus()
          input.select()
        }
        return true
      }
      case 'toggleSidebar':
        updateSetting('sidebarCollapsed', !settings.sidebarCollapsed)
        return true
      case 'zoomIn':
      case 'zoomOut':
        updateSetting(FONT_PX_KEY, Math.min(SCREEN_PX_RANGE.max, Math.max(SCREEN_PX_RANGE.min, baseFontPx(settings) + (action === 'zoomIn' ? 1 : -1))))
        return true
      case 'help':
        setKeyHelpOpen(true)
        return true
      case 'patrol':
        patrol()
        return true
      case 'palette':
        setPaletteOpen(true)
        return true
      case 'switchPane':
        toggleFocus()
        return true
      default:
        return false
    }
  }
  /** 確かめてから(設定で確かめないことにしていれば、すぐ)ログを消して閉じる。ログは dat 落ちすると取り直せないので、どの入口からもここを通す */
  const confirmDeleteLogs = (ids: string[], extra: ThreadSummary[] = [], opts?: { stayOnList?: boolean; after?: () => void }) => {
    if (!settings.confirmDeleteLog) {
      setSelectedTabs(new Set())
      void deleteLogs(ids, extra, opts?.stayOnList)
      return opts?.after?.()
    }
    setDeleteConfirm({ ids, extra, ...opts })
  }
  const keyRef = useRef({ selectTab, activeId, appKey, keymap, back: () => goNav(-1), forward: () => goNav(1) })
  keyRef.current = { selectTab, activeId, appKey, keymap, back: () => goNav(-1), forward: () => goNav(1) }
  // マウスで押したボタン・リンクには、フォーカスを移さない。フォーカスがボタンに残ると、Space・Enter がそのボタンを押す動きに
  // 取られて、キー操作(J・K など)が効かないことがあるため。押した動き(click)はそのまま起きる。
  // ダイアログの中は Tab で回るので、ふつうどおりフォーカスを移す
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      const el = (e.target as HTMLElement | null)?.closest?.('button, a[href], [role="button"]')
      if (!el || el.closest('[data-modal]')) return
      // スマホはキー操作がないので、ふつうどおりフォーカスを移す(書き込み欄から外れてキーボードがしまわれる)。
      // 止めると欄にフォーカスが残り、絞り込みなどのボタンを押すたびにキーボードが出てしまう。
      // ただし書き込み欄の中のボタン(送る・＋)は、書き続けられるようキーボードを出したままにする
      if (isMobile && !el.closest('[data-composer]')) return
      e.preventDefault()
    }
    window.addEventListener('mousedown', onDown, true)
    return () => window.removeEventListener('mousedown', onDown, true)
  }, [])
  // マウスの戻る・進むボタン(横のボタン)。WebView がページの戻る・進むをしないよう、押したときに止める
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (e.button === 3 || e.button === 4) e.preventDefault()
    }
    const onUp = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return
      e.preventDefault()
      if (e.button === 3) keyRef.current.back()
      else keyRef.current.forward()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modalOpen()) return // ダイアログが開いている間は、後ろの画面を動かさない
      if (e.defaultPrevented) return
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')
      // 入力欄の中では、Ctrl・Alt 付きのもの(Ctrl+L・Ctrl+W・Alt+← など)と F キーだけ受ける。
      // IME・編集のキー(Ctrl+T・Ctrl+Z・F6〜F10 など)は、ここに来る前に止めてある(installTextInputGuard)
      if (typing && !e.ctrlKey && !e.altKey && !/^F\d+$/.test(e.key)) return
      const { keymap, appKey, selectTab, activeId } = keyRef.current
      const action = actionFor(keymap, keyString(e))
      if (!action) return
      // 次・前のタブ(Ctrl+Tab など): 1 回押しただけならすぐ切り替える。
      // 押し続けた(キーの自動の連打)ときと、素早く続けて押したときは、タブ列の印だけを動かし、スレ表示の切り替えは
      // 指を離すか連打が止まるまで待って 1 回だけにする(1 回ごとに描き直しや読み込みが走って固まるため)
      if (action === 'nextTab' || action === 'prevTab') {
        const ids = tabsRef.current.map((t) => t.id)
        if (ids.length === 0) return
        e.preventDefault()
        // 押し続けているあいだは、選んでいる印(tabPreview)から数える
        const from = tabPreviewRef.current ?? activeId
        const i = from ? ids.indexOf(from) : -1
        const next = ids[(i + (action === 'nextTab' ? 1 : -1) + ids.length) % ids.length]
        const now = performance.now()
        const quick = now - lastTabKey.current < TAB_QUICK_MS
        lastTabKey.current = now
        if (!e.repeat && !quick && tabPreviewRef.current === undefined) return selectTab(next)
        tabPreviewRef.current = next
        setTabPreview(next)
        clearTimeout(tabCommitTimer.current)
        tabCommitTimer.current = setTimeout(commitTabPreview, TAB_REPEAT_SETTLE_MS)
        return
      }
      if (e.repeat) return // 押し続けても続けて動かさない(更新・閉じる など)
      // 割り当てを変えられる、アプリ全体の操作(タブ・戻る/進む・更新・URL 欄 など)
      if (appKey(action)) e.preventDefault()
    }
    // Ctrl を離したら、選んでいたタブにすぐ切り替える(Ctrl+Tab を押し続けていたとき)
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control' && tabPreviewRef.current !== undefined) commitTabPreview()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [])

  // 開いていたタブを次の起動で戻す。戻したタブは、選んだときに読み込む
  const restored = useRef(false)
  useEffect(() => {
    if (restored.current || !settingsLoaded || !store) return
    restored.current = true
    // いまは使えないコネクタのスレは戻さない(描画の中で例外になり、起動できなくなる)
    const ts = settings.openTabs.filter((s) => findConnector(s.connectorId)).map((s) => ({ ...newTab(fromSaved(s)), pinned: s.pinned, groupId: s.groupId }))
    setTabs(ts)
    setGroups(pruneGroups(settings.tabGroups, ts))
    const active = ts.find((t) => t.id === settings.activeTab) ?? ts[0]
    if (active) {
      updateView((s) => selectQuietly(s, active.id))
      void run('posts', () => loadTab(store, active.thread))
    }
  }, [settingsLoaded, store])

  const savedTabs = JSON.stringify(
    tabs.map(
      (t): SavedTab => ({
        connectorId: t.thread.connectorId,
        boardUrl: t.thread.boardUrl,
        key: t.thread.key,
        title: t.log?.title || t.thread.title,
        postCount: t.thread.postCount,
        createdAt: t.thread.createdAt?.getTime(),
        ...(t.pinned ? { pinned: true } : {}),
        ...(t.groupId !== undefined ? { groupId: t.groupId } : {}),
      }),
    ),
  )
  useEffect(() => {
    if (restored.current) updateSetting('openTabs', JSON.parse(savedTabs) as SavedTab[])
  }, [savedTabs])
  // 保存と整理は、配列そのものではなく中身の文字列を見て行う。tabs・groups の配列は、同じ中身でも描き直しのたびに
  // 別の配列になることがある(transition の中の更新を React が作り直すため)ので、配列の同一性に効果を掛けると描き直しが止まらなくなる
  const groupsJson = JSON.stringify(groups)
  useEffect(() => {
    if (restored.current) updateSetting('tabGroups', JSON.parse(groupsJson) as TabGroup[])
  }, [groupsJson])
  // 最後のタブを閉じたグループは消す(Chrome と同じ)。使っているグループの顔ぶれが変わったときだけ見る
  const usedGroupKey = [...new Set(tabs.map((t) => t.groupId).filter((g): g is string => g !== undefined))].sort().join('\n')
  useEffect(() => {
    setGroups((gs) => pruneGroups(gs, tabsRef.current))
  }, [usedGroupKey])
  // 折りたたんだグループの中のタブを開いたら、そのグループを広げる(開いているタブが見えないままにしない)
  useEffect(() => {
    const t = tabsRef.current.find((x) => x.id === activeId)
    if (t?.groupId === undefined) return
    setGroups((gs) => (gs.find((g) => g.id === t.groupId)?.collapsed ? gs.map((g) => (g.id === t.groupId ? { ...g, collapsed: false } : g)) : gs))
  }, [activeId])
  /** タブを固定する・固定を解く(utils/tabs.ts の決まりで並べ直す) */
  const pinTabs = (ids: string[], on: boolean, keepGroup = false) => setTabs((ts) => setPinned(ts, ids, on, keepGroup))
  /** タブをグループに入れる。groupId がなければ新しいグループ(名前なし・使っていない色)を作って、その id を返す */
  const groupTabs = (ids: string[], groupId?: string): string => {
    const id = groupId ?? newGroupId()
    if (groupId === undefined) setGroups((gs) => [...gs, { id, name: '', color: nextGroupColor(gs) }])
    setTabs((ts) => assignGroup(ts, ids, id))
    return id
  }
  const ungroupTabs = (ids: string[]) => setTabs((ts) => removeFromGroup(ts, ids))
  const changeGroup = (g: TabGroup) => setGroups((gs) => gs.map((x) => (x.id === g.id ? g : x)))
  /** グループを解く(タブは残る。タブがなくなるので上の効果でグループも消える) */
  const dissolveTabGroup = (groupId: string) => setTabs((ts) => dissolveGroup(ts, groupId))
  useEffect(() => {
    if (restored.current) updateSetting('activeTab', activeId ?? '')
  }, [activeId])

  /** 書き込みの削除キー(ふたば)。まだなければ、英数字 8 文字を作って覚える */
  const deleteKey = () => {
    if (settings.postDeleteKey) return settings.postDeleteKey
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
    const key = [...crypto.getRandomValues(new Uint8Array(8))].map((n) => chars[n % chars.length]).join('')
    updateSetting('postDeleteKey', key)
    return key
  }

  const submitPost = async (input: PostInput): Promise<PostResult> => {
    if (!store || !activeTab) return { status: 'error', message: 'スレを開いていません' }
    const t = activeTab.thread
    const connector = connectorOf(t.connectorId)
    if (!connector.createPost) return { status: 'error', message: 'この掲示板には書き込めません' }
    const withAccounts = { ...input, accounts: postAccountIds(t.connectorId, t.boardUrl), deleteKey: deleteKey() }
    return afterPost(t, input, await connector.createPost(t, withAccounts, ctx))
  }

  /** 書き込み確認で承諾したとき。成功したら、ふつうの書き込みと同じ後始末をする */
  const confirmPost = async (confirm: PostConfirm, input: PostInput): Promise<PostResult> => {
    if (!store || !activeTab) return { status: 'error', message: 'スレを開いていません' }
    const t = activeTab.thread
    const connector = connectorOf(t.connectorId)
    if (!connector.submitConfirm) return { status: 'error', message: 'この掲示板では承諾して書き込めません' }
    return afterPost(t, input, await connector.submitConfirm(confirm, ctx))
  }

  /** 書き込みが通ったら、差分を取り直し、書き込んだレスを「自分の書き込み」として覚える */
  const afterPost = async (t: ThreadSummary, input: PostInput, r: PostResult): Promise<PostResult> => {
    if (!store || r.status !== 'ok') return r
    // 板ごとの既定値がある欄は、アプリ全体の「最後に使った値」を書き換えない
    const meta = settings.boardMeta[t.boardUrl]
    if (meta?.defaultName === undefined && input.name !== settings.postName) updateSetting('postName', input.name)
    if (meta?.defaultMail === undefined && input.mail !== settings.postMail) updateSetting('postMail', input.mail)
    const inTab = tabsRef.current.find((x) => x.id === threadId(t))?.log
    const local = inTab && inTab.cursor !== null ? inTab : await store.loadThread(t)
    const before = local?.postCount ?? 0
    // 書き込みは通っている。取り直しの失敗を書き込みの失敗として見せると、送り直して二重投稿になる
    const fetched = await fetchThread(store, t, { force: true, local }).catch(backgroundError('書き込んだあとの取り直し'))
    const after = fetched ?? (await store.loadThread(t))
    // 書いたレスの番号: サーバーが教えてくれたもの(ふたばは板の本当の番号 ref)、なければ本文が同じ新しいレス
    const no =
      r.resNumber ??
      (r.ref !== undefined ? after?.posts.find((p) => p.ref === r.ref)?.no : undefined) ??
      after?.posts
        .filter((p) => p.no > before)
        .reverse()
        .find((p) => squeezeSpaces(p.body) === squeezeSpaces(input.body))?.no
    if (no) {
      await new UserOps(store).ownAdd(t, no)
      patchTab(threadId(t), { ownNos: new Set(await store.getOwnPosts(t)) })
    }
    // 書き込み履歴には、番号が分からなくても書いた内容を残す。URL から開いたスレはスレタイが空なので、ログのものを使う
    await new UserOps(store).postAdd({ ...t, title: after?.title || t.title }, { no, name: input.name, mail: input.mail, body: input.body })
    return r
  }

  /** 自分のレスの印を手で付ける・外す(ほかの専ブラ・ブラウザから書いたレスにも印を付けられるように) */
  const markOwn = async (t: ThreadSummary, nos: number[], own: boolean) => {
    if (!store) return
    const ops = new UserOps(store)
    for (const no of nos) await (own ? ops.ownAdd(t, no) : ops.ownRemove(t, no))
    patchTab(threadId(t), { ownNos: new Set(await store.getOwnPosts(t)) })
  }

  const createThread = async (input: NewThreadInput): Promise<PostResult> => {
    if (!store || !board) return { status: 'error', message: '板を開いていません' }
    const b = board
    const connector = connectorOf(b.connectorId)
    if (!connector.createThread) return { status: 'error', message: 'この掲示板ではスレを立てられません' }
    const withAccounts = { ...input, accounts: postAccountIds(b.connectorId, b.url), deleteKey: deleteKey() }
    return afterThread(b, input, await connector.createThread(b, withAccounts, ctx))
  }

  /** スレ立ての書き込み確認で承諾したとき */
  const confirmThread = async (confirm: PostConfirm, input: NewThreadInput): Promise<PostResult> => {
    if (!store || !board) return { status: 'error', message: '板を開いていません' }
    const connector = connectorOf(board.connectorId)
    if (!connector.submitConfirm) return { status: 'error', message: 'この掲示板では承諾して書き込めません' }
    return afterThread(board, input, await connector.submitConfirm(confirm, ctx))
  }

  /**
   * スレが立ったら、スレ一覧を取り直して同じスレタイのスレを探し、新しいタブで開く。
   * サーバーの一覧に載るまで少しかかることがあるので、見つからなければ間を置いて探し直す
   */
  const afterThread = async (b: Board, input: NewThreadInput, r: PostResult): Promise<PostResult> => {
    if (!store || r.status !== 'ok') return r
    const connector = connectorOf(b.connectorId)

    // 板ごとの既定値がある欄は、アプリ全体の「最後に使った値」を書き換えない
    const meta = settings.boardMeta[b.url]
    if (meta?.defaultName === undefined && input.name !== settings.postName) updateSetting('postName', input.name)
    if (meta?.defaultMail === undefined && input.mail !== settings.postMail) updateSetting('postMail', input.mail)
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await new Promise((ok) => setTimeout(ok, 1500))
      // スレは立っている。一覧の取得の失敗をスレ立ての失敗として見せると、立て直して重複する
      const order = listOrderOf(b.url)
      const list = await connector.listThreads(b, ctx, { sort: order }).catch(() => undefined)
      if (!list) continue
      if (boardRef.current?.url === b.url && listOrderRef.current === order) {
        setThreads(list)
        mergeKnownCounts(list)
      }
      const found = list
        .filter((t) => squeezeSpaces(t.title) === squeezeSpaces(input.title))
        .sort((x, y) => (y.createdAt?.getTime() ?? 0) - (x.createdAt?.getTime() ?? 0))[0]
      if (found) {
        const ops = new UserOps(store)
        await ops.ownAdd(found, 1)
        await ops.postAdd(found, { no: 1, name: input.name, mail: input.mail, body: input.body })
        setNewThreadOpen(false)
        await openThread(found, { newTab: true })
        return r
      }
    }
    return { status: 'ok', message: `${r.message}(スレ一覧ではまだ見つかりません。少し待ってから一覧を更新してください)` }
  }

  /** URL にレス番号があれば、開いたスレのそのレスへ飛んで光らせる */
  const jumpToUrlPost = (url: string, t: ThreadSummary) => {
    const no = postNoInUrl(url)
    if (no !== undefined) setJump({ tabId: tabIdOf(t), no, seq: Date.now(), flash: true })
  }

  /**
   * 本文のリンクを開く。アプリで読めるスレの URL なら新しいタブで開き(スレ一覧はそのまま)、板の URL ならスレ一覧に開く。
   * それ以外や、開けなかったときは外で開く。板かどうかはスレ一覧が読めるかで決める(8 秒待っても返らなければ板としない)
   */
  const openLink = async (url: string) => {
    // 画像の URL はブラウザで開く(画像そのものはサムネイルからビューアーで見る)
    // アプリの中で開く = 画像ビューアーのように上に重ねたパネル(画像の URL も同じ。前は画像だけブラウザへ飛ばしていて、まちまちに見えた)。オフなら OS のブラウザ
    const outside = () => (settingsRef.current.openLinksInApp ? setLinkPanel({ url }) : openUrl(url))
    const thread = isAppThreadUrl(url)
    if (!thread && !isAppBoardUrl(url)) return outside()
    try {
      const r = await Promise.race([
        resolve(url),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('時間切れ')), 8000)),
      ])
      if (r.thread) {
        await openThread(r.thread, { newTab: true })
        return jumpToUrlPost(url, r.thread)
      }
      if (!thread) return await openBoard(r.board)
    } catch {
      // 開けなければ外で
    }
    return thread ? openUrl(url) : outside()
  }

  const openUrlInApp = (url: string) =>
    run(null, async () => {
      let r: Awaited<ReturnType<typeof resolve>>
      try {
        r = await resolve(url)
      } catch (e) {
        // 板やスレとして開けなかった(ない板・404 など)ときは、ブラウザで開く
        notify({ icon: 'open_in_browser', title: 'アプリでは開けないので、ブラウザで開きます', body: e instanceof Error ? e.message : String(e) })
        await openUrl(url)
        return
      }
      await openBoard(r.board)
      if (r.thread) {
        await openThread(r.thread)
        jumpToUrlPost(url, r.thread)
      }
    })

  // URL のレス番号: 新着で届くことがあるので、取り終えてから確かめる。
  // レスが 1 つもないときは、スレが見つからない知らせが別に出る
  const checkedJump = useRef<number>(undefined)
  useEffect(() => {
    if (!jump?.flash || checkedJump.current === jump.seq) return
    const t = tabs.find((x) => x.id === jump.tabId)
    if (!t?.log || t.loading) return
    checkedJump.current = jump.seq
    if (t.log.posts.length > 0 && !t.log.posts.some((p) => p.no === jump.no)) notify({ icon: 'error', title: `${jump.no} 番のレスはありません` })
  }, [jump, tabs])

  // スマホ: 何かを開いたら(板・スレ・履歴・設定・URL)、サイドバーの引き出しを閉じる
  useEffect(() => {
    if (isMobile) setDrawerOpen(false)
  }, [board?.url, historyShown, activeId, settingsTab, urlPrompt !== undefined])

  /** 文字を打つ欄(検索欄・書き込み欄)にフォーカスがあれば、外してキーボードをしまう。外したら true */
  const blurTyping = (): boolean => {
    const el = document.activeElement
    if (!(el instanceof HTMLElement) || !el.matches('input, textarea, [contenteditable="true"]')) return false
    // 検索欄に文字が入っていれば、文字も消して元の表示に戻す(欄の Esc と同じ。検索欄は Esc で言葉を消して閉じる)
    if (el instanceof HTMLInputElement && el.matches('[data-search]') && el.value) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    }
    el.blur()
    return true
  }
  /**
   * 検索欄から抜けたあとも言葉が残っていれば(見えている検索欄)、その欄で Esc を押したことにして、言葉を消して検索を閉じる。
   * 外したら true
   */
  const clearSearchText = (): boolean => {
    const input = [...document.querySelectorAll<HTMLInputElement>('input[data-search]')].find((el) => el.value && el.offsetParent !== null)
    if (!input) return false
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    return true
  }
  /** いま見ている画面(スレ表示かスレ一覧)で絞り込み・検索をしていれば、Esc を押したことにして外す。外したら true */
  const clearFiltering = (): boolean => {
    const screen = single && threadShown ? 'thread' : 'list'
    if (!document.querySelector(`[data-filtering="${screen}"]`)) return false
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    return true
  }

  // ── スマホ: スワイプの操作 ──
  /** 操作を実行する。アプリ全体の操作はそのまま、スレ表示・スレ一覧の操作は、割り当てたキーを押したことにして渡す */
  const runAction = (action: string) => {
    // 文字を打っている欄から抜けるのが先(検索欄で戻ると、まず欄から抜ける)
    if (action === 'back' && blurTyping()) return
    if (action === 'back' && clearSearchText()) return
    // レスのポップアップが出ていれば、それを閉じるのが先(スレ表示が Esc でまとめて閉じる)。
    // スレ一覧で選んでいる途中なら、選ぶのをやめる(Esc)
    if (action === 'back' && (document.querySelector('.post-popup') || document.querySelector('[data-selecting]'))) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      return
    }
    // 戻る・引き出しは、絞り込み・検索をしていればまずそれを外す
    if ((action === 'back' || action === 'drawer') && clearFiltering()) return
    if (action === 'drawer') return setDrawerOpen(true)
    // マウスジェスチャー(円盤)だけの操作: 画面を開く・スレ一覧のタブ・お気に入り板
    if (action === 'settings') return openSettings('display')
    if (action === 'history') return openHistory()
    if (action === 'favThreads') return openFavThreads()
    if (action === 'postHistory') return openHistory(true, 'posted')
    if (action === 'uploads') return void openUploads()
    if (action === 'unread') return openHistory(true, 'unread')
    if (action === 'favSearch') return setFavSearchOpen({})
    if (action === 'notifications') return openNotifications()
    if (action === 'openUrl') return setUrlPrompt('')
    if (action === 'newThread') {
      if (board && !history && connectorOf(board.connectorId).createThread) setNewThreadOpen(true)
      return
    }
    if (action === 'listTabNext' || action === 'listTabPrev' || action.startsWith('listTab:')) {
      setTabRequest((r) => ({ key: action === 'listTabNext' ? 'next' : action === 'listTabPrev' ? 'prev' : (action.slice(8) as ListTabKey), seq: (r?.seq ?? 0) + 1 }))
      return
    }
    if (action.startsWith('board:')) {
      const url = action.slice(6)
      const b = (favorites ?? []).find((f) => f.url === url)
      if (b) void openBoard(b)
      return
    }
    // 設定で確かめることにしていれば、確かめてから消す(Shift+Delete と同じ)
    if (action === 'deleteLog') {
      const targets = targetTabs()
      if (targets.length > 0) confirmDeleteLogs(targets)
      return
    }
    if (appKey(action as KeyAction)) return
    const key = keymap[action as KeyAction]?.[0]
    if (!key) return
    for (const init of keyEventsOf(key)) window.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }))
  }
  /** 画面の左の端から右へなぞったら、操作の代わりにサイドバーの引き出しを開く */
  const edgeSwipe = useRef(false)
  // スレを開いているか、スレ一覧かで、割り当てを変える
  const gestures = settings.swipeGestures[single && threadShown ? 'thread' : 'list'] ?? {}
  const swipeMap: SwipeMap = Object.fromEntries(
    [...Object.entries(gestures).filter(([, a]) => a), ...(gestures.right ? [] : [['right', '']])].map(([seq, action]) => [
      seq,
      {
        // 名前は、なぞり始めた場所(左の端か)で変わるので、読むときに決める
        get label() {
          return seq === 'right' && edgeSwipe.current ? 'メニュー' : gestureActionName(action)
        },
        onCommit: () => {
          // 設定で行をつまんで動かしている間は、ジェスチャーにしない
          if (document.body.dataset.dragSorting !== undefined) return
          // ダイアログ(スレ立て・NG の追加・下から出るメニューなど)の上では、戻るのジェスチャーで閉じるだけにする
          if (modalOpen()) {
            if (action === 'back' || seq === 'right')
              (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
            return
          }
          if (seq === 'right' && edgeSwipe.current) setDrawerOpen(true)
          else if (action) runAction(action)
        },
      },
    ]),
  )
  const swipe = useSwipeGesture(swipeMap, settings.gestureSensitivity)
  // ── PC: マウスジェスチャー(Ctrl か右ボタンを押しながら動かすと 8 方向の円盤)。操作はスワイプと同じく runAction で、キーを受け取っている方に効く ──
  const mouseMap: MouseGestureMap = Object.fromEntries(
    Object.entries(settings.mouseGestures)
      .filter(([dir, a]) => a && (PIE_DIRS as string[]).includes(dir))
      .map(([dir, action]) => [
        dir,
        {
          label: mouseActionName(action, favorites ?? undefined),
          onCommit: () => {
            // ダイアログの上では、戻るで閉じるだけにする
            if (modalOpen()) {
              if (action === 'back') (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
              return
            }
            runAction(action)
          },
        },
      ]),
  )
  useEffect(() => setLightboxCloseClick(settings.lightboxCloseClick), [settings.lightboxCloseClick])
  const mouse = useMouseGesture(mouseMap, settings.mouseGestureTrigger, !isMobile && settings.mouseGestureEnabled)
  const mouseLabels = Object.fromEntries(PIE_DIRS.map((d) => [d, mouseMap[d]?.label])) as Partial<Record<PieDir, string | undefined>>
  // 指の動きは画面全体(document)で受ける。アプリの枠の中だけで受けると、body の直下に出した
  // レスのポップアップ・スレ立てなどの上でなぞったときに届かない。
  // 画像ビューアー(自分で指の操作を受け、外へ伝えない)と引き出しの中は除く
  const swipeRef = useRef(swipe)
  swipeRef.current = swipe
  useEffect(() => {
    if (!isMobile) return
    const start = (e: TouchEvent) => {
      // スライダー(文字の大きさなど)の上で始まったなぞりは、スライダーを動かすためのもの
      // 設定の並べ替えのつまみも同じ(つまんで動かすためのもの)
      if ((e.target as Element | null)?.closest?.('[data-lightbox], [data-drawer], input[type="range"], [data-drag-handle], [data-gesture-pad]')) return
      edgeSwipe.current = e.touches[0].clientX < 24
      swipeRef.current.onTouchStart(e)
    }
    const end = (e: TouchEvent) => swipeRef.current.onTouchEnd(e)
    const cancel = () => swipeRef.current.onTouchCancel()
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchend', end)
    document.addEventListener('touchcancel', cancel)
    return () => {
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchend', end)
      document.removeEventListener('touchcancel', cancel)
    }
  }, [])

  // スマホ: Android の戻るボタン(・戻るジェスチャー)。開いている画面を、上に重なっているものから順に閉じる:
  // ダイアログ(設定など。Esc を押したことにして閉じる)→ 引き出し → スレ表示(一覧に戻る)→ 戻るの履歴
  const backRef = useRef<() => void>(() => {})
  backRef.current = () => {
    if (modalOpen() || document.querySelector('[data-lightbox]')) {
      ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      return
    }
    if (drawerOpen) return setDrawerOpen(false)
    if (blurTyping()) return
    if (clearSearchText()) return
    if (document.querySelector('[data-selecting]')) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      return
    }
    // レスのポップアップが出ていれば、Esc を押したことにして閉じる(スレ表示が Esc でいちばん上から閉じる)
    if (document.querySelector('.post-popup')) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      return
    }
    if (clearFiltering()) return
    if (single && threadShown) return returnToList()
    if (canBack(view.current)) goNav(-1)
  }
  useEffect(() => {
    if (!isMobile) return
    let unregister: (() => void) | undefined
    let cancelled = false
    void onBackButtonPress(() => backRef.current()).then((l) => {
      if (cancelled) void l.unregister()
      else unregister = () => void l.unregister()
    })
    return () => {
      cancelled = true
      unregister?.()
    }
  }, [])

  /** 古いログを整理する(設定の日数で)。開いているタブは残す */
  const pruneLogs = async (): Promise<number> => {
    const days = settingsRef.current.logRetentionDays
    if (!store || days <= 0) return 0
    const n = await store.pruneLogs(
      Date.now() - days * 86_400_000,
      tabsRef.current.map((t) => ({ boardUrl: t.thread.boardUrl, key: t.thread.key })),
    )
    updateSetting('lastLogPruneAt', Date.now())
    if (n > 0) await reloadRecent(store)
    return n
  }
  // 起動して少し経ってから、1 日に 1 回だけ古いログを整理する(起動の邪魔をしないように)
  useEffect(() => {
    if (!settingsLoaded || !store) return
    if (settings.logRetentionDays <= 0 || Date.now() - settings.lastLogPruneAt < 86_400_000) return
    const timer = setTimeout(() => void pruneLogs().catch(backgroundError('古いログの整理')), 30_000)
    return () => clearTimeout(timer)
  }, [settingsLoaded, store])

  // 起動時に前回の板を開く。設定とお気に入りを読み終えてから一度だけ
  const startupDone = useRef(false)
  useEffect(() => {
    if (startupDone.current || !settingsLoaded || !favorites) return
    startupDone.current = true
    const url = settings.lastBoardUrl
    if (!url) return
    const fav = favorites.find((b) => b.url === url)
    if (fav) void openBoard(fav)
    // 開けなければエラーを出すだけ(通信できないときなどに、何も押していないのに外のブラウザを立ち上げない)
    else
      void run(null, async () => {
        await openBoard((await resolve(url)).board)
      })
  }, [settingsLoaded, favorites, settings.lastBoardUrl])

  // 背景画像のパスは保存した時の置き場のものなので、置き場が変わっていたら読み替える
  useEffect(() => {
    if (!settingsLoaded || !settings.backgroundImage) return
    const saved = settings.backgroundImage
    void currentBackgroundImage(saved)
      .then((path) => {
        if (path !== saved) updateSetting('backgroundImage', path)
      })
      .catch(backgroundError('背景画像の読み直し'))
  }, [settingsLoaded])

  // スマホはタブを使わないので、開いているスレ以外のタブを閉じる(戻したタブも 1 つにする)
  useEffect(() => {
    if ((isMobile || !settings.tabsEnabled) && tabs.length > 1) setTabs((ts) => ts.filter((t) => t.id === activeId).slice(0, 1))
  }, [settings.tabsEnabled, tabs.length, activeId])

  // 開いているスレの板と、スレ一覧に出している板の設定を、まだ取っていなければ取る
  // (名無しの省略と、書き込みの長さの上限に使う)
  useEffect(() => {
    const targets = [
      activeTab && { connectorId: activeTab.thread.connectorId, url: activeTab.thread.boardUrl },
      board && { connectorId: board.connectorId, url: board.url },
    ]
    for (const b of targets) {
      if (!b || boardInfoAsked.current.has(b.url)) continue
      boardInfoAsked.current.add(b.url)
      const connector = findConnector(b.connectorId)
      if (!connector?.boardInfo) continue
      void connector
        .boardInfo({ connectorId: b.connectorId, url: b.url, name: '' }, ctx)
        .then((info) => {
          setBoardInfos((m) => new Map(m).set(b.url, info))
          // 掲示板側で板名が変わっていたら、手元(お気に入り板・開いている板)の名前も直す。
          // お気に入りの名前は足したときのものを DB に持っているので、直さないと古いまま
          if (!info.title) return
          const title = info.title
          setFavorites((list) => (list?.some((f) => f.url === b.url && f.name !== title) ? list.map((f) => (f.url === b.url ? { ...f, name: title } : f)) : list))
          setBoard((cur) => (cur && cur.url === b.url && cur.name !== title ? { ...cur, name: title } : cur))
          void store?.renameFavorite(b.url, title).catch(backgroundError('板名の更新'))
          setFolders((list) => (list.some((f) => f.boards.some((x) => x.url === b.url && x.name !== title)) ? list.map((f) => ({ ...f, boards: f.boards.map((x) => (x.url === b.url ? { ...x, name: title } : x)) })) : list))
          void store?.renameFolderBoard(b.url, title).catch(backgroundError('板名の更新'))
        })
        .catch(() => undefined)
    }
  }, [activeTab?.thread, board])

  // 期限の切れた一時 NG を片づける
  useEffect(() => {
    if (!settingsLoaded) return
    const kept = pruneExpired(settings.ngRules)
    if (kept.length !== settings.ngRules.length) updateSetting('ngRules', kept, settings.ngRules)
  }, [settingsLoaded])

  /**
   * 既読位置を進める。スクロールのたびに呼ばれるので、DB は書くだけにして読み直さず、
   * 手元の状態(タブとスレ一覧)を 1 件だけ書き換える
   */
  const markRead = useEvent((t: ThreadSummary, no: number) => {
    if (!store) return
    const id = threadId(t)
    // ログを削除したスレの、閉じるときに届いた既読は数えない
    if (deletedIds.current.has(id)) return
    setTabs((ts) => mapKeep(ts, (x) => (x.id === id && no > x.readNo ? { ...x, readNo: no } : x)))
    if (boardRef.current?.url === t.boardUrl)
      setStates((m) => {
        const cur = m.get(t.key)
        // 一覧がまだこのスレの状態を持っていなくても入れる(開いてすぐ既読になったスレの未読が、一覧に残らないように)
        if (!cur) return new Map(m).set(t.key, { postCount: no, readNo: no, status: 'active' })
        if (no <= cur.readNo) return m
        return new Map(m).set(t.key, { ...cur, readNo: no })
      })
    patchFav(t, (f) => (no > f.readNo ? { ...f, readNo: no } : f))
    // 閲覧履歴の一覧を出しているときは、その行の既読も進める(しないと未読の印が消えない)
    setHistory((list) => (list?.some((h) => threadId(h.thread) === id && no > h.readNo) ? list.map((h) => (threadId(h.thread) === id && no > h.readNo ? { ...h, readNo: no } : h)) : list))
    // 左のメニューの未読の元(閲覧履歴の控え)も同じに進める(スマホと同じく、読んだらその場で数が減る)
    sidebarUnread.markRead(id, no)
    void new UserOps(store)
      .markRead(t, no)
      .then(() => {
        reloadUnreadSoon(store)
        return historyAfterRead(store, id)
      })
      .catch(backgroundError('既読の保存'))
  })

  /**
   * 初めて読んだスレを、書き終えた DB から最近のスレと履歴の一覧に足す。
   * 開いた直後の読み直しは、既読の書き込み(非同期)と競走して間に合わないことがあるので、書き終えてから読む
   */
  const historyAfterRead = async (s: LogStore, id: string) => {
    if (deletedIds.current.has(id) || recentHistoryRef.current.some((x) => threadId(x) === id)) return
    await reloadRecent(s)
    const added = historyCache.current?.find((h) => threadId(h.thread) === id)
    if (added && historyShownRef.current) setHistory((list) => (list && !list.some((h) => threadId(h.thread) === id) ? [...list, added] : list))
  }

  // ── お気に入り・サイト ──

  const reloadFavorites = async (s: LogStore) => setFavorites(await s.listFavorites())

  /** on は押した後の状態(板一覧の ☆ は見えている印の逆を渡す)。省くと今の状態を反転する */
  /** 書き終わったら終わる Promise を返す(設定のウィンドウは、書き終えてから DB を読み直して ☆ を塗り替えるため) */
  const toggleFavorite = (b: Board, on = !isFavoriteIn(favorites ?? [], b.url)): Promise<void> => {
    if (!store) return Promise.resolve()
    const change = favoriteChange(favorites ?? [], b, on)
    // 先に画面を変えてから、DB は裏で書く
    setFavorites((list) => [...(list ?? []).filter((f) => !change.remove.includes(f.url)), ...(change.add ? [change.add] : [])])
    return run(null, async () => {
      const ops = new UserOps(store)
      for (const url of change.remove) await ops.favoriteBoardRemove(url)
      if (change.add) await ops.favoriteBoardAdd(change.add)
    })
  }

  // ── 板のフォルダ ──
  /** 板を入れるフォルダを選ぶ窓・フォルダを作る/名前を変える窓・消す確かめ */
  const [folderName, setFolderName] = useState<{ folder?: BoardFolder; addBoard?: Board }>()
  const [folderDelete, setFolderDelete] = useState<BoardFolder>()
  /** 先に画面を変えてから DB に書き、書いたら DB から読み直して(ずれを残さない)、設定の窓にも知らせる */
  const folderOp = (o: FolderOp | FolderOp[]) => {
    if (!store) return
    const ops = Array.isArray(o) ? o : [o]
    setFolders((list) => ops.reduce(applyFolderOp, list))
    void run(null, async () => {
      // 順に書く(入れてから並べ替える、など。並べて走らせると、並べ替えが先に終わって順がずれる)
      for (const x of ops) await writeFolderOp(store, x)
      setFolders(await store.listFolders())
      void broadcast(FOLDERS_CHANGED, null)
    })
  }
  const createFolder = (name: string, board?: Board) => folderOp({ op: 'create', id: crypto.randomUUID(), name, board })
  const toggleInFolder = (id: string, b: Board, on: boolean) => folderOp(on ? { op: 'add', id, board: b } : { op: 'remove', id, url: b.url })
  const reorderFolder = (id: string, urls: string[]) => folderOp({ op: 'reorder', id, urls })
  const renameFolder = (id: string, name: string) => folderOp({ op: 'rename', id, name })
  const deleteFolder = (id: string) => folderOp({ op: 'delete', id })
  /** 板の ☆(押すと前に選んだフォルダにすぐ入れ、入れる先を選び直す小窓を出す) */
  const boardStar = useBoardStar({
    favorites: favorites ?? [],
    folders,
    onToggleFavorite: (b, on) => toggleFavorite(b, on),
    onFolderOp: folderOp,
    nameOf: (b) => settingsRef.current.boardMeta[b.url]?.alias || b.name,
  })

  const addFavoriteUrl = async (url: string) => {
    if (!store) return
    const r = await resolve(url)
    await new UserOps(store).favoriteBoardAdd(r.board)
    await reloadFavorites(store)
  }

  /** 設定のファイルに一緒に入れる、お気に入り板・お気に入りのスレ・サイト・上げた画像の履歴 */
  const exportBackupExtras = async (): Promise<BackupExtras> => {
    if (!store) return {}
    const [boards, threads, siteList, ups, folderList] = await Promise.all([store.listFavorites(), store.listFavoriteThreads(), store.listSites(), store.listUploads(), store.listFolders()])
    return {
      folders: folderList.map((f) => ({ id: f.id, name: f.name, boards: f.boards.map((b) => ({ url: b.url, name: b.name })) })),
      favoriteBoards: boards.map((b) => ({ url: b.url, name: b.name })),
      favoriteThreads: threads.map((f) => ({ boardUrl: f.thread.boardUrl, key: f.thread.key, title: f.thread.title })),
      sites: siteList.map((x) => ({ url: x.menuUrl, name: x.name })),
      uploads: ups,
    }
  }
  /**
   * 設定のファイルから読んだお気に入りなどを、今あるものに足す(同じものは重ねない。読めない URL は飛ばす)。
   * 板・スレの URL はコネクタで確かめ、この端末で扱えないもの(家の中のアドレスなど)は入れない。足した数の言い方を返す
   */
  /**
   * ChMate のバックアップ(ZIP)を読み込んで、スレのログと既読・自分の書き込みの印・お気に入りの板とスレ・NG・書き込みの履歴・キーワードを足す。
   * ログは、手元にそのスレのログがないか ChMate の方が長いときだけ入れ替える(手元の方が進んでいれば触らない)。
   * 通信はしない(板の確かめも、スレの取り直しもしない)。何百スレもあるので、DB には何スレかずつ 1 つのトランザクションでまとめて書く
   * (1 文ずつだと画面と Rust の往復がレスの数だけ増えて、何分もかかる)。
   * 既読・見た時刻・自分の印は手元にだけ書く(同期の操作には積まない。ほかの端末でも同じ ZIP を取り込めばそろう)
   */
  const importChmate = async (path?: string): Promise<string | undefined> => {
    try {
      return await importChmateInner(path)
    } finally {
      void broadcast('chmate-progress', { stage: '', done: 0, total: 0 })
    }
  }
  const importChmateInner = async (path?: string): Promise<string | undefined> => {
    if (!store) return undefined
    // 設定のウィンドウから頼まれたときは、そちらで選んだパスが来る
    const chosen = path ?? (await pickChmateBackup())
    if (!chosen) return undefined
    /** 進み具合を設定のウィンドウ(と自分)に知らせる */
    const report = (stage: string, done: number, total: number) => void broadcast('chmate-progress', { stage, done, total })
    report('ZIP を読んでいます', 0, 0)
    const parsed = parseChmate(await readChmateBackup(chosen))
    const ops = new UserOps(store)
    const summaryOf = (boardUrl: string, key: string, title: string): ThreadSummary | undefined => {
      const c = allConnectors().find((x) => x.canHandle(boardUrl))
      return c && { connectorId: c.id, boardUrl, key, title, postCount: 0, order: 0, createdAt: createdAtOfKey(key) }
    }
    // 手元にあるログのレス数(板ごとに 1 回で読む。スレごとに読むと遅い)
    const stateCache = new Map<string, Map<string, { postCount: number }>>()
    const localCount = async (s: ThreadSummary) => {
      let m = stateCache.get(s.boardUrl)
      if (!m) stateCache.set(s.boardUrl, (m = await store.getThreadStates(s.boardUrl)))
      return m.get(s.key)?.postCount
    }
    let threads = 0
    let skippedBoards = 0
    const untitled: ThreadSummary[] = []
    const favoritesToAdd: { s: ThreadSummary; at: number }[] = []
    let batch: Parameters<typeof store.importLogs>[0] = []
    let batchPosts = 0
    const flush = async () => {
      if (batch.length > 0) await store.importLogs(batch)
      batch = []
      batchPosts = 0
    }
    let seenThreads = 0
    for (const t of parsed.threads) {
      if (++seenThreads % 10 === 0) report('スレのログを入れています', seenThreads, parsed.threads.length)
      const s = summaryOf(t.boardUrl, t.key, t.title)
      if (!s) {
        skippedBoards++
        continue
      }
      if (t.posts.length > 0) {
        const have = await localCount(s)
        const replace = have === undefined || have < t.posts.length
        if (replace) threads++
        batch.push({ thread: s, posts: t.posts, title: t.title, readNo: t.readNo, viewedAt: t.viewedAt, ownNos: t.ownNos, replace })
        batchPosts += replace ? t.posts.length : 0
        // 1 回のトランザクションは数千レスまで(大きすぎると 1 回の往復が重い)
        if (batchPosts >= 3000 || batch.length >= 20) await flush()
        if (!t.title) untitled.push(s)
      }
      if (t.favorite) favoritesToAdd.push({ s, at: t.viewedAt })
    }
    await flush()
    // お気に入りのスレ・板は同期の操作にも積むので UserOps で(数十件)
    report('お気に入りを入れています', 0, favoritesToAdd.length)
    // 同じスレが板の URL の書き方違いで 2 つにならないよう、favoriteKey で比べる
    const favKey = (t: ThreadSummary) => `${favoriteKey(t.boardUrl)}\t${t.key}`
    const haveFav = new Set((await store.listFavoriteThreads()).map((f) => favKey(f.thread)))
    let favorites = 0
    for (const { s, at } of favoritesToAdd) {
      if (haveFav.has(favKey(s))) continue
      await ops.favoriteThreadAdd(s, at)
      haveFav.add(favKey(s))
      if (++favorites % 10 === 0) report('お気に入りを入れています', favorites, favoritesToAdd.length)
    }
    const haveBoards = new Set((await store.listFavorites()).map((b) => favoriteKey(b.url)))
    let favoriteBoards = 0
    for (const b of parsed.favoriteBoards) {
      const c = allConnectors().find((x) => x.canHandle(b.url))
      if (!c || haveBoards.has(favoriteKey(b.url))) continue
      await ops.favoriteBoardAdd({ connectorId: c.id, url: b.url, name: b.name })
      haveBoards.add(favoriteKey(b.url))
      favoriteBoards++
    }
    // 書き込みの履歴は、同じスレ・同じ時刻のものがあれば重ねない(2 回読み込んでも増えない)
    report('書き込みの履歴を入れています', 0, parsed.posts.length)
    const havePosts = new Set((await store.listPostHistory(100000)).map((e) => `${threadId(e.thread)}\t${e.postedAt}`))
    let posts = 0
    for (const p of parsed.posts) {
      const s = summaryOf(p.boardUrl, p.key, p.title)
      if (!s || havePosts.has(`${threadId(s)}\t${p.at}`)) continue
      await ops.postAdd(s, { no: p.no, name: p.name, mail: p.mail, body: p.body }, p.at)
      if (p.no) await ops.ownAdd(s, p.no, p.at)
      havePosts.add(`${threadId(s)}\t${p.at}`)
      posts++
    }
    const cur = settingsRef.current
    const rules = cur.ngRules
    const merged = mergeNgRules(rules, parsed.ngRules.map((r) => ({ ...r, id: '' })), () => crypto.randomUUID())
    if (merged.added > 0) updateSetting('ngRules', merged.rules, rules)
    // ChMate のキーワードは 1 つの言葉が 1 つのキーワード(同じものは重ねない)
    const newRules = parsed.keywords.map((k) => newKeywordRule({ kind: 'title', pattern: k })).filter((r, i, arr) => !cur.keywordRules.some((x) => sameKeyword(x, r)) && arr.findIndex((y) => sameKeyword(y, r)) === i)
    const keywordsAdded = newRules.length
    if (keywordsAdded > 0) updateSetting('keywordRules', [...cur.keywordRules, ...newRules])
    report('仕上げています', 0, 0)
    await Promise.all([reloadFavorites(store), reloadFavThreads(store), reloadRecent(store)])
    if (history) setHistory(await loadHistory(store))
    report('', 0, 0)
    // スレタイの分からないスレ(ChMate の dat の 1 行目にない)は、あとから間をあけて 1 つずつ取りに行って埋める(掲示板に負担をかけない)
    if (untitled.length > 0) void fillTitlesSlowly(store, untitled)
    const text = describeChmate({ threads, favoriteBoards, favorites, posts, ngAdded: merged.added, keywords: keywordsAdded, skippedBoards })
    return [text ? `取り込みました(${text})` : '取り込むものがありませんでした', ...(untitled.length > 0 ? [`スレタイの分からないスレ ${untitled.length} 件は、裏で少しずつ取りに行って埋めます`] : []), ...parsed.notes].join('\n')
  }

  /** スレタイのないスレを、2 秒おきに 1 つずつ取りに行って埋める(取り込みのあと。失敗したものは飛ばす) */
  const fillTitlesSlowly = async (s: LogStore, list: ThreadSummary[]) => {
    for (const t of list) {
      await fetchThread(s, t, { auto: true, keepUnread: true }).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 2000))
    }
    await reloadRecent(s)
    if (history) setHistory(await loadHistory(s))
  }

  const importBackupExtras = async (e: BackupExtras): Promise<string> => {
    if (!store) return ''
    const ops = new UserOps(store)
    const have = new Set((await store.listFavorites()).map((b) => b.url))
    let boards = 0
    for (const b of e.favoriteBoards ?? []) {
      const r = await resolve(b.url).catch(() => undefined)
      if (!r || have.has(r.board.url)) continue
      await ops.favoriteBoardAdd({ ...r.board, name: b.name || r.board.name })
      have.add(r.board.url)
      boards++
    }
    const haveThreads = new Set((await store.listFavoriteThreads()).map((f) => threadId(f.thread)))
    let threads = 0
    for (const t of e.favoriteThreads ?? []) {
      const r = await resolve(t.boardUrl).catch(() => undefined)
      if (!r) continue
      const summary: ThreadSummary = { connectorId: r.board.connectorId, boardUrl: r.board.url, key: t.key, title: t.title, postCount: 0, order: 0 }
      if (haveThreads.has(threadId(summary))) continue
      await ops.favoriteThreadAdd(summary)
      haveThreads.add(threadId(summary))
      threads++
    }
    const haveSites = new Set((await store.listSites()).map((x) => x.menuUrl))
    let siteCount = 0
    for (const x of e.sites ?? []) {
      if (haveSites.has(x.url)) continue
      await addSite(x.name, x.url).catch(() => undefined)
      haveSites.add(x.url)
      siteCount++
    }
    const haveUploads = new Set((await store.listUploads()).map((u) => u.url))
    let uploadCount = 0
    for (const u of e.uploads ?? []) {
      if (haveUploads.has(u.url)) continue
      await ops.uploadAdd(u, u.uploadedAt)
      uploadCount++
    }
    // フォルダ: 同じ id か同じ名前のフォルダがあればそこへ、なければ作って(id は保つ。左のメニューの並びと組)、中の板を足す
    let folderCount = 0
    let folderBoards = 0
    const haveFolders = await store.listFolders()
    for (const f of e.folders ?? []) {
      let target = haveFolders.find((x) => x.id === f.id) ?? haveFolders.find((x) => x.name === f.name)
      if (!target) {
        await ops.folderCreate(f.id, f.name)
        target = { id: f.id, name: f.name, boards: [] }
        haveFolders.push(target)
        folderCount++
      }
      const inside = new Set(target.boards.map((b) => favoriteKey(b.url)))
      for (const b of f.boards) {
        const r = await resolve(b.url).catch(() => undefined)
        if (!r || inside.has(favoriteKey(r.board.url))) continue
        await ops.folderBoardAdd(target.id, { ...r.board, name: b.name || r.board.name })
        inside.add(favoriteKey(r.board.url))
        folderBoards++
      }
    }
    if (e.folders?.length) {
      setFolders(await store.listFolders())
      void broadcast(FOLDERS_CHANGED, {})
    }
    await Promise.all([reloadFavorites(store), reloadFavThreads(store), store.listSites().then(setSites)])
    if (uploads) setUploads(await store.listUploads())
    const folderNote = folderCount || folderBoards ? `フォルダ ${folderCount}(中の板 ${folderBoards})` : ''
    return [describeExtras({
      favoriteBoards: Array.from({ length: boards }, () => ({ url: '', name: '' })),
      favoriteThreads: Array.from({ length: threads }, () => ({ boardUrl: '', key: '', title: '' })),
      sites: Array.from({ length: siteCount }, () => ({ url: '', name: '' })),
      uploads: Array.from({ length: uploadCount }, () => ({ url: '', name: '', size: 0, uploadedAt: 0, withAccount: false })),
    }), folderNote].filter(Boolean).join('・') || 'お気に入りなどは足すものがありませんでした'
  }

  const addSite = async (name: string, menuUrl: string) => {
    if (!store) return
    const host = new URL(menuUrl).host // URL として読めなければここで例外になる
    // サイトの入口を受け持つコネクタ(hono-bbs の /boards など)があればそれ、なければ 2ch 互換(bbsmenu)
    const connectorId = allConnectors().find((c) => c.handlesSite?.(menuUrl))?.id ?? '2ch-compat'
    const s: SiteConfig = { connectorId, name: name || host, menuUrl }
    await new UserOps(store).siteAdd(s)
    setSites(await store.listSites())
  }

  const removeSite = (menuUrl: string) =>
    run(null, async () => {
      if (!store) return
      await new UserOps(store).siteRemove(menuUrl)
      const list = await store.listSites()
      setSites(list)
    })

  // 道具のウィンドウ(設定・NG)からの頼みごとを受け、向こうで変えたものを読み直す
  const loadSiteUrls = async (): Promise<string[]> => {
    if (!store) return []
    // 自分で登録したものだけ。一度開いただけのサイトは出さない
    const [boards, favBoards, favThreads] = await Promise.all([Promise.all(sites.map((s) => store.getBoards(s.menuUrl))), store.listFavorites(), store.listFavoriteThreads()])
    return [...boards.flat().map((b) => b.url), ...favBoards.map((b) => b.url), ...favThreads.map((f) => f.thread.boardUrl)]
  }
  /** 書き込み欄のポップアップが書くスレ(いま開いているタブ)。関数は渡せないので、値だけ */
  const replyContext = (): ReplyContext | null => {
    if (!activeTab) return null
    const t = activeTab.thread
    const c = connectorOf(t.connectorId)
    const meta = settings.boardMeta[t.boardUrl]
    return {
      thread: t,
      title: activeTab.log?.title || t.title,
      threadUrl: c.threadWebUrl(t),
      canPost: c.createPost !== undefined,
      disabled: activeTab.log?.status === 'archived' ? 'dat 落ちしたスレには書き込めません' : undefined,
      postName: meta?.defaultName ?? settings.postName,
      postMail: meta?.defaultMail ?? settings.postMail,
      limits: boardInfos.get(t.boardUrl)?.limits,
      accounts: postAccountsOf(t.connectorId, t.boardUrl),
    }
  }
  const rpcRef = useRef({
    loadBoards, loadSiteUrls, toggleFavorite, openBoard, addFavoriteUrl, addSite, saveAndLogin, pruneLogs, loginStatus, exportBackupExtras, importBackupExtras, importChmate,
    replyContext, submitPost, confirmPost, openLink,
    replyUploaded: (u: UploadedFile) => { if (store) void new UserOps(store).uploadAdd(u).catch(backgroundError('アップロード履歴の保存')) },
    replyToggleAccount: (id: string, on: boolean) => updateSetting('postAccounts', { ...settings.postAccounts, [id]: on }),
    replyOpenAccountSettings: () => openSettings('accounts'),
    replyLoadDraft: (t: ThreadSummary) => store?.getDraft(t),
    replySaveDraft: (t: ThreadSummary, body: string) => void store?.setDraft(t, body).catch(backgroundError('下書きの保存')),
  })
  rpcRef.current = {
    loadBoards, loadSiteUrls, toggleFavorite, openBoard, addFavoriteUrl, addSite, saveAndLogin, pruneLogs, loginStatus, exportBackupExtras, importBackupExtras, importChmate,
    replyContext, submitPost, confirmPost, openLink,
    replyUploaded: (u: UploadedFile) => { if (store) void new UserOps(store).uploadAdd(u).catch(backgroundError('アップロード履歴の保存')) },
    replyToggleAccount: (id: string, on: boolean) => updateSetting('postAccounts', { ...settings.postAccounts, [id]: on }),
    replyOpenAccountSettings: () => openSettings('accounts'),
    replyLoadDraft: (t: ThreadSummary) => store?.getDraft(t),
    replySaveDraft: (t: ThreadSummary, body: string) => void store?.setDraft(t, body).catch(backgroundError('下書きの保存')),
  }
  // 書き込み欄のポップアップ(reply の窓)が開いているか。開いている間はスレ表示の中の欄を出さない。窓が閉じたら欄は元の場所に戻る
  const [replyPopup, setReplyPopup] = useState(false)
  useEffect(() => {
    if (!canOpenToolWindow) return
    void WebviewWindow.getByLabel('reply').then((w) => setReplyPopup(!!w))
    const off = onBroadcast<{ open: boolean }>(REPLY_POPUP_EVENT, (p) => setReplyPopup(p.open))
    return () => void off.then((f) => f())
  }, [])
  // 表示の確かめ(設定の窓から頼まれる)。この窓の実際の字の大きさを測って返す
  useEffect(() => {
    if (!canOpenToolWindow) return
    const off = onBroadcast(PROBE_REQUEST, () => void broadcast(PROBE_RESULT, measureMainWindow(settingsRef.current.fontPx)))
    return () => void off.then((f) => f())
  }, [])
  // 開いているスレ・名前・アカウントが変わったら、ポップアップに取り直させる
  const replyContextKey = activeTab ? `${activeTab.id}|${activeTab.log?.title ?? ''}|${activeTab.log?.status ?? ''}` : ''
  useEffect(() => {
    if (replyPopup) void broadcast(REPLY_CONTEXT_EVENT, null)
  }, [replyPopup, replyContextKey, settings.postName, settings.postMail, settings.boardMeta, settings.postAccounts, boardInfos])
  useEffect(() => {
    if (!store || !canOpenToolWindow) return
    const offs = [
      serveMain({
        loadBoards: ({ site, refresh }: { site: SiteConfig; refresh: boolean }) => rpcRef.current.loadBoards(site, refresh),
        loadSiteUrls: () => rpcRef.current.loadSiteUrls(),
        // 入れるか外すかは、☆ を押した設定のウィンドウの見た目で決める(こちらで反転させると、見た目と逆になることがある)
        toggleFavorite: ({ board, on }: { board: Board; on?: boolean }) => rpcRef.current.toggleFavorite(board, on),
        openBoard: (b: Board) => {
          void rpcRef.current.openBoard(b)
          // 設定のウィンドウの後ろに隠れていても、開いた板が見えるよう前に出す
          void getCurrentWindow().setFocus()
        },
        addFavoriteUrl: (url: string) => rpcRef.current.addFavoriteUrl(url),
        exportBackupExtras: () => rpcRef.current.exportBackupExtras(),
        importBackupExtras: (e: BackupExtras) => rpcRef.current.importBackupExtras(e),
        importChmate: (path: string) => rpcRef.current.importChmate(path),
        addSite: ({ name, menuUrl }: { name: string; menuUrl: string }) => rpcRef.current.addSite(name, menuUrl),
        login: (a: AccountRecord) => rpcRef.current.saveAndLogin(a),
        pruneLogs: () => rpcRef.current.pruneLogs(),
        loginStatus: () => [...rpcRef.current.loginStatus.entries()],
        // 書き込み欄のポップアップ(いま開いているスレに書く。submitPost・confirmPost は activeTab を見る)
        replyContext: () => rpcRef.current.replyContext(),
        replySubmit: (input: PostInput) => rpcRef.current.submitPost(input),
        replyConfirm: ({ confirm, input }: { confirm: PostConfirm; input: PostInput }) => rpcRef.current.confirmPost(confirm, input),
        replyOpenUrl: (url: string) => void rpcRef.current.openLink(url),
        replyUploaded: (u: UploadedFile) => rpcRef.current.replyUploaded(u),
        replyToggleAccount: ({ id, on }: { id: string; on: boolean }) => rpcRef.current.replyToggleAccount(id, on),
        replyOpenAccountSettings: () => rpcRef.current.replyOpenAccountSettings(),
        replyLoadDraft: (t: ThreadSummary) => rpcRef.current.replyLoadDraft(t),
        replySaveDraft: ({ thread, body }: { thread: ThreadSummary; body: string }) => rpcRef.current.replySaveDraft(thread, body),
        aiModelStatus: () => aiModelStatus(),
        aiTestScore: ({ text, prompt }: { text: string; prompt: string }) => testScore(text, prompt),
        ...syncRpc,
      }),
      onBroadcast('favorites-changed', () => void reloadFavorites(store)),
      onBroadcast(FOLDERS_CHANGED, () => void store.listFolders().then(setFolders)),
      onBroadcast('sites-changed', () => void store.listSites().then(setSites)),
      onBroadcast('accounts-changed', () => void reloadAccounts()),
      // 設定(別のウィンドウのこともある)から、板やスレの URL をアプリの中で開く(運営要望板など)
      onBroadcast<string>('open-in-app', (url) => void openUrlInApp(url)),
    ]
    return () => offs.forEach((o) => void o.then((f) => f()))
    // store が開いたら 1 回
  }, [store])
  // ── NG ──

  const isNgPost = useMemo(() => postMatcher(settings.ngRules), [settings.ngRules])
  const isNgThread = useMemo(() => threadMatcher(settings.ngRules), [settings.ngRules])
  // キーワードに合うスレが立ったら知らせる(お気に入り板を見張る)
  useKeywordWatch({
    enabled: !!store,
    settings,
    updateSetting,
    favorites,
    listForWatch,
    isNgThread,
    notify,
    openThread: (t) => latest.current.openThread(t),
  })
  // NG を足す。同じ id のものがあれば差し替える(NG の画面から直したとき)
  const addNg = useCallback(
    (rule: NgRule) =>
      updateSetting('ngRules', settings.ngRules.some((r) => r.id === rule.id) ? settings.ngRules.map((r) => (r.id === rule.id ? rule : r)) : [...settings.ngRules, rule], settings.ngRules),
    [settings.ngRules, updateSetting],
  )

  // 最近開いたタブ(KEEP_TABS 個まで)はスレ表示を残しておく。開いているタブを先頭に、閉じたタブは外す
  const [keptIds, setKeptIds] = useState<string[]>([])
  // タブの切り替えは、タブの帯(どれを選んだか)を先に描き、スレ表示の組み立て(初めて開くタブはレスを並べる)は後回しにする。
  // 組み立ての途中は、前のスレ表示の上に細い帯を流す
  // ただし、まだログを読んでいないスレ(開いたばかり)は、ヘッダーと書き込み欄だけの軽い画面なので、すぐに出す。
  // レスは手元のログを読めたら埋め、サーバーから新しい分が届いたら足す
  const deferredPane = useDeferredValue(activeId)
  const paneId = activeTab && !activeTab.log ? activeId : deferredPane
  const switchingPane = paneId !== activeId
  /** タブの帯(PC)。置き場(上・左)は描くところで決める */
  const tabBar = (
    <TabBar
      tabs={tabs.map((t) => ({
        id: t.id,
        title: t.log?.title || t.thread.title,
        // ログのレス数に加えて、スレ一覧などの取り直しで分かった新着も数える(タブを開き直さなくても +n が出る)
        unread: t.log ? unreadCount(t.readNo, t.log.postCount, knownCount(t.id)) : 0,
        loaded: !!t.log,
        loading: t.loading,
        ended: t.log?.status === 'archived' ? 'archived' : t.log && isFull(t.thread, t.log.posts) ? 'full' : undefined,
        boardUrl: t.thread.boardUrl,
        icon: settings.boardMeta[t.thread.boardUrl]?.icon,
        pinned: t.pinned,
        groupId: t.groupId,
      }))}
      groups={groups}
      activeId={tabPreview ?? activeId}
      onSelect={selectTab}
      onClose={closeTabs}
      onRefreshAll={() => void refreshAll()}
      wheelSwitch={settings.tabWheelSwitch}
      fixedWidth={settings.tabFixedWidth}
      wrap={settings.tabWrap}
      vertical={settings.tabLayout === 'side'}
      sideWidth={settings.tabSideWidth}
      onResize={(w) => updateSetting('tabSideWidth', w)}
      sideCollapsed={settings.tabSideCollapsed}
      onToggleSideCollapsed={() => updateSetting('tabSideCollapsed', !settings.tabSideCollapsed)}
      onRefresh={(id) => {
        if (activeTab?.id === id) void refreshThread()
      }}
      refreshingAll={refreshingAll}
      onDeleteLogs={(ids) => confirmDeleteLogs(ids)}
      selectedIds={selectedTabs}
      onSelectionChange={setSelectedTabs}
      onReorder={(id, index) => setTabs((ts) => moveTab(ts, id, index))}
      onPin={pinTabs}
      onGroup={groupTabs}
      onUngroup={ungroupTabs}
      onGroupChange={changeGroup}
      onDissolveGroup={dissolveTabGroup}
    />
  )
  /**
   * 見ているスレ(2 画面ならいつも開いているタブ、1 画面ならスレ表示を出しているとき)の通知は、通知センターから消す。
   * 知らせの元のスレを開いたら、その知らせは用済み(溜まり続けて、数の印がいつまでも消えないのを防ぐ)。
   * ウィンドウが裏にあるときは消さない(見ていないのに消えてしまう)ので、表に戻ったときにもう一度見る
   */
  const shownThreadId = activeId !== undefined && (!single || threadShown) ? activeId : undefined
  const [windowFocused, setWindowFocused] = useState(() => document.hasFocus())
  useEffect(() => {
    const on = () => setWindowFocused(true)
    const off = () => setWindowFocused(false)
    window.addEventListener('focus', on)
    window.addEventListener('blur', off)
    return () => {
      window.removeEventListener('focus', on)
      window.removeEventListener('blur', off)
    }
  }, [])
  useEffect(() => {
    if (!shownThreadId || !windowFocused) return
    const log = settingsRef.current.notificationLog
    const rest = log.filter((n) => !n.link?.thread || threadId(n.link.thread) !== shownThreadId)
    if (rest.length !== log.length) updateSetting('notificationLog', rest)
  }, [shownThreadId, windowFocused, settings.notificationLog])
  useEffect(() => {
    if (!paneId) return
    setKeptIds((prev) => [paneId, ...prev.filter((x) => x !== paneId)].slice(0, KEEP_TABS))
  }, [paneId])
  const aliveIds = new Set(tabs.map((t) => t.id))
  // どれを残すかは最近開いた順で決めるが、並べる順は id で固定する。
  // 並びが変わると React が要素を付け替え、付け替えられたスレ表示はスクロール位置が一番上に戻ってしまうため
  const shownIds = (paneId && !keptIds.includes(paneId) ? [paneId, ...keptIds] : keptIds)
    .filter((id) => aliveIds.has(id))
    .slice(0, KEEP_TABS)
    .sort()
  // 残さなくなったタブの、隠れたときの設定は捨てる
  for (const k of paneSettings.current.keys()) if (!shownIds.includes(k)) paneSettings.current.delete(k)

  const tabEvents: TabEvents = {
    savePosition: useEvent((id: string, pos: ScrollPosition) => patchTab(id, { scroll: pos })),
    markRead,
    refresh: useEvent(() => void refreshThread()),
    openInBrowser: useEvent((t: ThreadSummary) => void openUrl(connectorOf(t.connectorId).threadWebUrl(t))),
    openUrl: useEvent((url: string) => void openLink(url)),
    notice: useEvent((n: { icon: string; title: string; body?: string }) => notify(n)),
    addNg: useEvent((rule: NgRule) => addNg(rule)),
    removeNg: useEvent((rules: NgRule[]) => updateSetting('ngRules', settings.ngRules.filter((r) => !rules.some((x) => x.id === r.id)), settings.ngRules)),
    editNg: useEvent((rule: NgRule, values: Partial<Record<NgTarget, string>>) => setNgDraft({ target: rule.target, pattern: rule.pattern, rule, values })),
    markTroll: useEvent((t: ThreadSummary, p: Post, troll: boolean | null, reason?: string) => markTroll(t, p, troll, reason)),
    ngDraft: useEvent((target: NgTarget, text: string, values?: Partial<Record<NgTarget, string>>) => setNgDraft({ target, pattern: text, values })),
    canPost: useEvent((t: ThreadSummary) => connectorOf(t.connectorId).createPost !== undefined),
    submitPost: useEvent((input: PostInput) => submitPost(input)),
    confirmPost: useEvent((c: PostConfirm, input: PostInput) => confirmPost(c, input)),
    changeReplyLayout: useEvent((layout: ReplyLayout) => updateSetting('replyLayout', layout)),
    resizeReply: useEvent((key: 'replyHeight' | 'replyWidth', size: number) => updateSetting(key, size)),
    setReplyCollapsed: useEvent((collapsed: boolean) => updateSetting('replyCollapsed', collapsed)),
    backToList: useEvent(() => returnToList()),
    openDrawer: isMobile ? () => setDrawerOpen(true) : undefined,
    // スレ表示の削除ボタン。1 画面のときは、消したあとスレ一覧に戻る(タブの × や Delete キーは、隣のタブに移る)
    deleteLog: useEvent((id: string) => {
      if (!single) return confirmDeleteLogs([id])
      confirmDeleteLogs([id], [], { stayOnList: true, after: returnToList })
    }),
    uploaded: useEvent((u: UploadedFile) => {
      if (store) void new UserOps(store).uploadAdd(u).then(refreshOwnUploads).catch(backgroundError('アップロード履歴の保存'))
    }),
    // サムネイルの右クリック「置き場から消す」: API で消せるものは確かめてから消す。削除ページのものは(削除パスをコピーして)開く
    deleteUpload: useEvent((url: string) => {
      const d = uploadDeletion(ownUploadDeleteUrl(url))
      if (!d) return
      if (d.kind === 'page') {
        if (d.pass) {
          void navigator.clipboard.writeText(d.pass)
          notify({ icon: 'content_copy', title: '削除パスをコピーしました', body: '開いたページの「削除パスワード」に貼って消してください' })
        }
        void openUrl(d.url)
        return
      }
      setUploadDeleteConfirm({ url, host: d.host })
    }),
    openNextUnread: useEvent(() => {
      const next = nextUnreadRef.current
      if (next) void openThread(next.thread)
    }),
    searchArchive: useEvent((serviceId: string, title: string, boardUrl: string) => {
      const x = SEARCH_SERVICES.find((s) => s.id === serviceId)
      if (!x) return
      const url = x.open === 'capture' ? searchPageUrl(x, title, boardUrl) : x.searchUrl(title, boardUrl)
      if (x.open === 'capture') setLinkPanel({ url, capture: true, memory: { service: x, boardUrl } })
      else void openUrl(url)
    }),
    findNext: useEvent(async (t: ThreadSummary, title: string) => {
      const order = listOrderOf(t.boardUrl)
      const list = await connectorOf(t.connectorId).listThreads({ connectorId: t.connectorId, url: t.boardUrl, name: '' }, ctx, { sort: order })
      // その板を開いていれば、取り直したスレ一覧も見せる
      if (boardRef.current?.url === t.boardUrl && listOrderRef.current === order) {
        setThreads(list)
        mergeKnownCounts(list)
      }
      return findNextThreads({ key: t.key, title, createdAt: t.createdAt }, list)
    }),
    openThread: useEvent((t: ThreadSummary) => void openThread(t, { newTab: true })),
    toggleFavoriteThread: useEvent((t: ThreadSummary) => toggleFavoriteThread(t)),
    togglePostAccount: useEvent((id: string, on: boolean) => updateSetting('postAccounts', { ...settings.postAccounts, [id]: on })),
    openReplyPopup: useEvent(() => void openToolWindow('reply').catch(backgroundError('書き込み欄のウィンドウ'))),
    replyPopupInsert: useEvent((text: string) => void broadcast(REPLY_INSERT_EVENT, text)),
    openAccountSettings: useEvent(() => openSettings('accounts')),
    threadUrl: useEvent((t: ThreadSummary) => connectorOf(t.connectorId).threadWebUrl(t)),
    setThreadHeaderHeight: useEvent((h: number) => updateSetting('threadHeaderHeight', h)),
    // 自分の書き込みを消す(確かめてから)
    deletePost: useEvent((t: ThreadSummary, p: Post) => setPostDeleteConfirm({ t, p })),
    markOwn: useEvent((t: ThreadSummary, nos: number[], own: boolean) => void markOwn(t, nos, own).catch(backgroundError('自分のレスの印の保存'))),
    // 反応(そうだね・いいねなど)を押した: 返ってきた新しい数をタブに写す
    react: useEvent((t: ThreadSummary, p: Post, reactionId: string) => {
      const c = findConnector(t.connectorId)
      if (!c?.react) return
      const label = c.reactions?.find((r) => r.id === reactionId)?.label ?? reactionId
      void c.react(t, p, reactionId, ctx).then(
        (n) => {
          const id = threadId(t)
          const key = p.ref ?? p.no
          setTabs((ts) =>
            ts.map((x) => (x.id === id ? { ...x, reactions: new Map(x.reactions ?? []).set(key, { ...x.reactions?.get(key), [reactionId]: n }) } : x)),
          )
        },
        backgroundError(label),
      )
    }),
    // レスへの操作(通報など): 確かめる文があれば確かめてから
    postAction: useEvent((t: ThreadSummary, p: Post, actionId: string) => {
      const def = findConnector(t.connectorId)?.postActions?.find((a) => a.id === actionId)
      if (!def) return
      if (def.confirm) setPostActionConfirm({ t, p, def })
      else runPostAction(t, p, def)
    }),
    // ︙ の「板に戻る」: そのスレの板のスレ一覧を開く(お気に入りの板ならその設定のまま、なければ URL から調べて)
    openBoardOf: useEvent((t: ThreadSummary) => {
      const fav = favorites?.find((b) => b.url === t.boardUrl)
      if (fav) void openBoard(fav)
      else void openUrlInApp(t.boardUrl)
    }),
    updateSetting: useEvent(((key, value) => updateSetting(key, value)) as UpdateSetting),
    registerReadFlush: useEvent((flush: (() => void) | undefined) => {
      readFlush.current = flush
    }),
    setLive: useEvent((id: string, on: boolean) => setLiveTabId((cur) => (on ? id : cur === id ? undefined : cur))),
    loadDraft: useEvent(async (t: ThreadSummary) => store?.getDraft(t)),
    saveDraft: useEvent((t: ThreadSummary, body: string) => void store?.setDraft(t, body).catch(backgroundError('下書きの保存'))),
  }
  // 中身の関数はどれも変わらないので、入れ物も一度だけ作る(TabPane の memo が効くように)
  const stableTabEvents = useRef(tabEvents).current
  // 画像の保存先の {site}・{board}: 板の別名 → お気に入り板の名前 → BBS メニューの名前 → URL の最後
  useEffect(() => {
    setSavePlaceLookup(async (url) => {
      const place = await store?.boardPlace(url).catch(() => undefined)
      const named = settings.boardMeta[url]?.alias || favorites?.find((f) => f.url === url)?.name
      return { site: place?.site, board: named || place?.board || boardNameOf(url) }
    })
    return () => setSavePlaceLookup(undefined)
    // boardNameOf は settings.boardMeta と favorites だけで決まる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, settings.boardMeta, favorites])
  const imageSaveTo = useMemo(() => ({ dir: settings.imageSaveDir, pattern: settings.imageSaveName }), [settings.imageSaveDir, settings.imageSaveName])
  // 本文を選んでコピーしたとき、短く見せた URL を元の URL で写す
  useEffect(() => installCopyFullUrls(), [])
  // 同じ画像をもう一度貼ったら上げない(アップロード履歴の hash で引く。utils/uploadIndex)。自分が上げた画像の写しも(右クリックで消すため)
  const refreshOwnUploads = useEvent(async () => {
    if (!store) return setOwnUploads([])
    setOwnUploads(await store.listUploads(2000))
  })
  useEffect(() => {
    setUploadLookup(store ? (h) => store.findUploadByHash(h) : undefined)
    void refreshOwnUploads()
    return () => setUploadLookup(undefined)
  }, [store, refreshOwnUploads])
  /** お気に入り板からスレ検索の窓 */
  const [favSearchOpen, setFavSearchOpen] = useState<false | { query?: string }>(false)
  /** サムネイルの右クリックから、置き場(Pixhost・imgur)の画像を消す前の確かめ */
  const [uploadDeleteConfirm, setUploadDeleteConfirm] = useState<{ url: string; host: string }>()

  const historyStates = useMemo(() => new Map(history?.map((h) => [threadId(h.thread), h as ThreadState])), [history])
  /** 板の URL → 画面に出す名前(別名 → お気に入り板の名前 → URL の最後) */
  const boardNameOf = (url: string): string => {
    const alias = settings.boardMeta[url]?.alias
    if (alias) return alias
    const fav = favorites?.find((f) => f.url === url)
    if (fav) return fav.name
    try {
      return new URL(url).pathname.split('/').filter(Boolean).at(-1) ?? url
    } catch {
      return url
    }
  }
  const historyReadAt = useMemo(() => new Map(history?.map((h) => [threadId(h.thread), h.readAt])), [history])
  // 行ごとに同じ中身なら同じオブジェクトを返す(毎回新しいと、全部の行が描き直される)
  const historyMetaCache = useRef(new Map<string, { boardName: string; readAt?: number; icon?: string }>())
  /** 閲覧履歴の行に出すもの(板の名前・いつ見たか) */
  const historyMetaOf = (t: ThreadSummary) => {
    const next = { boardName: boardNameOf(t.boardUrl), readAt: historyReadAt.get(threadId(t)), icon: settings.boardMeta[t.boardUrl]?.icon }
    const key = threadId(t)
    const cur = historyMetaCache.current.get(key)
    if (cur && cur.boardName === next.boardName && cur.readAt === next.readAt && cur.icon === next.icon) return cur
    historyMetaCache.current.set(key, next)
    return next
  }
  // 履歴のスレの並びは、履歴が変わったときだけ作る(描き直しのたびに作ると、スレ一覧が勢いを計算し直してしまう)
  // スレ一覧から分かったレス数があれば、それを使う(手元のレス数より多いぶんが未読として出る)
  // 数の元は knownCount(お気に入りの確認・履歴の巡回で分かった数の大きい方)に 1 つにそろえる。札も行もこれで数える
  const historyThreads = useMemo(
    () =>
      history?.map((h) => {
        const n = knownCount(threadId(h.thread))
        return n > h.thread.postCount ? { ...h.thread, postCount: n } : h.thread
      }),
    [history, historyCounts, favCounts],
  )
  // お気に入りのスレ。ログのないスレ(足しただけでまだ開いていない)には状態を付けない(既読の線を出さない)
  const favStates = useMemo(() => new Map(favThreads.filter((f) => f.postCount > 0).map((f) => [threadId(f.thread), f as ThreadState])), [favThreads])
  const favListThreads = useMemo(
    () =>
      favThreads.map((f) => {
        const n = knownCount(threadId(f.thread))
        return n > f.thread.postCount ? { ...f.thread, postCount: n } : f.thread
      }),
    [favThreads, favCounts, historyCounts],
  )
  /**
   * 左のメニューの未読: 閲覧履歴のうち未読のあるスレ(NG は出さない)。スマホの allUnread と同じく
   * 「手元のレス数・掲示板で分かった数(とタブのレス数)の多い方 > 既読の位置」。既読は markRead が控えも進めるので、読んだらその場で外れる。
   * 並びは閲覧履歴と同じ見た順(最近見たものが上。DB から読み直すので、開けばいつも新しい順になる)
   */
  const unreadThreads = useMemo(
    () => unreadThreadsOf(historyEntries, tabs, knownCount, isNgThread),
    // knownCount は favCounts・historyCounts から数える
    [historyEntries, tabs, favCounts, historyCounts, isNgThread],
  )
  /** サイドバーに出す、お気に入りのスレの新着の合計。一覧の行と同じ数の元(knownCount)で数え、NG のスレは一覧に出ないので数えない */
  const favNewTotal = favThreads.reduce((sum, f) => {
    return isNgThread(f.thread) ? sum : sum + favUnread(f, knownCount(threadId(f.thread)))
  }, 0)
  // 毎回新しい関数にすると、スレ一覧が App の描き直しのたびに全部を並べ直す。使う Map が変わったときだけ作り直す
  const stateOf = useMemo(
    () =>
      history
        ? // 「履歴」: 閲覧履歴の状態。履歴にない(足しただけの)お気に入りのスレは、お気に入りの状態
          (t: ThreadSummary) => historyStates.get(threadId(t)) ?? favStates.get(threadId(t))
        : (t: ThreadSummary) => (t.boardUrl === board?.url ? states.get(t.key) : undefined),
    [history !== undefined, favStates, historyStates, states, board?.url],
  )
  /** 「履歴」の一覧: 閲覧履歴に、履歴にないお気に入りのスレを足したもの(お気に入りの絞り込みで出す) */
  const pastThreads = useMemo(() => {
    if (!historyThreads) return undefined
    const seen = new Set(historyThreads.map(threadId))
    return [...historyThreads, ...favListThreads.filter((t) => !seen.has(threadId(t)))]
  }, [historyThreads, favListThreads])
  const isFavorite = !!board && !!favorites?.some((f) => f.url === board.url)
  // 閲覧履歴・未読・お気に入りのスレ・書き込んだスレは「履歴」の 1 つの一覧。PC は一覧のタブで絞り込む。
  // スマホは上の帯(未読・閲覧・お気に入り・書き込み・画像。スマホのアプリと同じ)で切り替え、書き込みと画像は全画面のページ
  const pastView = history !== undefined
  const listTitle = notifView ? '通知' : pastView ? '履歴' : board ? settings.boardMeta[board.url]?.alias || board.name : undefined
  /** 通知の行(通知センター)・OS の通知を押した: そのスレのそのレスへ */
  const openNotificationLink = (link: StoredNotification['link']) => {
    if (!link?.thread?.connectorId || !link.thread.boardUrl || !link.thread.key) return notify({ icon: 'error', title: 'この通知には開く先がありません' })
    const thread = reviveThread(link.thread)
    const no = link.no
    openThread(thread)
      .then(() => {
        if (no !== undefined) setJump({ tabId: tabIdOf(thread), no, seq: Date.now() })
      })
      .catch(backgroundError('通知のスレを開く'))
  }
  const openNotification = (n: StoredNotification) => openNotificationLink(n.link)
  // OS の通知(Windows のトースト)を押したら、そのスレを開く(Rust 側が窓を前に出し、押した通知の開く先を送ってくる)
  const openNotificationLinkRef = useRef(openNotificationLink)
  openNotificationLinkRef.current = openNotificationLink
  useEffect(() => onOsNotifyClick((link) => link && openNotificationLinkRef.current(link)), [])
  // 表示スタイルの窓の「スキンと細かい設定…」(components/StyleMenu の合図)
  useEffect(() => {
    const on = (e: Event) => openSettings(((e as CustomEvent<string>).detail || 'display') as Parameters<typeof openSettings>[0])
    window.addEventListener(OPEN_SETTINGS_EVENT, on)
    const onSkins = () => setSkinsOpen(true)
    window.addEventListener(OPEN_SKINS_EVENT, onSkins)
    return () => {
      window.removeEventListener(OPEN_SETTINGS_EVENT, on)
      window.removeEventListener(OPEN_SKINS_EVENT, onSkins)
    }
  }, [])
  /** スキンを選ぶ窓(表示スタイルの窓の「ほかのスキンも見る…」) */
  const [skinsOpen, setSkinsOpen] = useState(false)
  /** クイックセットアップ。PC は起動時には出さない(本人の方針。設定 → 表示 の一番上から開く)。ここの状態は、その窓を App の上に出すため */
  const [setupOpen, setSetupOpen] = useState(false)
  /** リンクのパネル(設定「リンクをアプリの中で開く」)で開いている URL */
  /** アプリの中で開いているページ。capture は検索の窓(外部の検索サイトの結果のスレ・板を押したらアプリで開く) */
  // memory: 外部の検索の窓なら、検索先と板(見ているページを覚える。utils/searchPageMemory.ts)
  const [linkPanel, setLinkPanel] = useState<{ url: string; capture?: boolean; memory?: { service: SearchService; boardUrl: string } }>()
  // 一覧から入れたスキンが新しくなっていたら、起動時に入れ替える
  useSkinAutoUpdate(settings, updateSetting)
  const pastTab: PastTab = pastFilter === 'fav' ? 'fav' : pastFilter === 'unread' ? 'unread' : 'history'
  const pickPastTab = (k: PastTab) => {
    if (k === 'posts') return void openPostHistory()
    if (k === 'uploads') return void openUploads()
    void openHistory(true, k === 'fav' ? 'fav' : k === 'unread' ? 'unread' : null)
  }
  /** スマホの設定画面と PC の設定ダイアログに共通で渡すもの */
  const settingsProps = () => ({
    loadBoards,
    loadSiteUrls,
    onToggleFavorite: (b: Board, on?: boolean) => toggleFavorite(b, on),
    onOpenBoard: (b: Board) => {
      setSettingsTab(undefined)
      void openBoard(b)
    },
    settings,
    update: updateSetting,
    favorites: favorites ?? [],
    folders,
    onFolderOp: folderOp,
    sites,
    onAddFavoriteUrl: addFavoriteUrl,
    onRemoveFavorite: (url: string) =>
      void run(null, async () => {
        if (!store) return
        await new UserOps(store).favoriteBoardRemove(url)
        await reloadFavorites(store)
      }),
    onReorderFavorites: reorderFavorites,
    onAddSite: addSite,
    onRemoveSite: removeSite,
    accounts,
    loginStatus,
    onLogin: saveAndLogin,
    onSaveAccount: (a: Parameters<typeof saveAccount>[0]) => void run(null, () => saveAccount(a)),
    onDeleteAccount: (c: Parameters<typeof deleteAccount>[0], a: Parameters<typeof deleteAccount>[1]) => void run(null, () => deleteAccount(c, a)),
    onExportExtras: exportBackupExtras,
    onImportExtras: importBackupExtras,
    onImportChmate: () => importChmate(),
    onBackupDb: () => (store ? backupDatabase() : Promise.resolve(false)),
    onRestoreDb: restoreDatabase,
    onPruneLogs: pruneLogs,
    onClose: () => setSettingsTab(undefined),
  })
  const pastHeader = pastView && isMobile && (
    <PastTabs
      current={pastTab}
      // 未読の札はレスの数の合計(スレの数ではない。スマホのアプリと同じ)。一覧と同じ顔ぶれ・同じ状態で数え、NG のスレは除く(一覧に出ないため)
      unreadCount={pastThreads?.reduce((n, t) => (isNgThread(t) ? n : n + threadUnread(stateOf(t), t.postCount)), 0) ?? 0}
      favCount={favNewTotal}
      onPick={pickPastTab}
    />
  )
  // スレの最後の「次の未読スレへ」。いまのスレ一覧に見えている並びで、いまのスレの次に未読のあるスレ。
  // 未読の数は一覧の「+n」と同じ見方(読んだことのないスレは数えない)。タブで開いているスレは、タブの既読・レス数のほうが新しい
  const nextUnread = useMemo(() => {
    const tabById = new Map(tabs.map((x) => [x.id, x]))
    return nextUnreadThread(shownList, activeId, threadId, (t) => {
      const st = stateOf(t)
      if (!st) return 0
      const tab = tabById.get(threadId(t))
      return unreadCount(Math.max(st.readNo, tab?.readNo ?? 0), t.postCount, tab?.log?.postCount ?? 0)
    })
  }, [shownList, activeId, stateOf, tabs])
  nextUnreadRef.current = nextUnread
  const listPlacements = useMemo(
    () => resolvePlacements('list', isMobile ? settings.mobileBarLayout : settings.barLayout, isMobile),
    [settings.barLayout, settings.mobileBarLayout],
  )

  const currentUrl = activeTab
    ? connectorOf(activeTab.thread.connectorId).threadWebUrl(activeTab.thread)
    : (board?.url ?? '')
  // 背景画像: スレ表示の側は開いているスレの板、スレ一覧の側は開いている板の設定を、全体の設定の上に重ねる(ui/settings.ts の effectiveBackground)
  const bgThread = effectiveBackground(settings, activeTab ? settings.boardMeta[activeTab.thread.boardUrl] : undefined)
  const bgList = effectiveBackground(settings, board ? settings.boardMeta[board.url] : undefined)
  const bg = activeTab ? bgThread : bgList
  useEffect(() => {
    const root = document.documentElement
    for (const v of THREAD_ALPHA_VARS) root.style.setProperty(v, String(bgThread.image ? bgThread.threadAlpha : 1))
    for (const v of LIST_ALPHA_VARS) root.style.setProperty(v, String(bgList.image && bgList.onList ? bgList.listAlpha : 1))
  }, [settings, bgThread.image, bgThread.threadAlpha, bgList.image, bgList.onList, bgList.listAlpha])

  return (
    // isolate: 背景画像(-z-10)を、この枠の背景の上・パネルの下に置くため
    // 一番上にアドレスバーの帯をウィンドウの幅いっぱいに置き、その下にサイドバーと本体を並べる
    <div className="relative isolate flex flex-col h-full w-full overflow-hidden bg-c-base text-c-text-body">
      {/* 背景画像。パネルの後ろに置き、パネルを透かしたところに見える */}
      {bg.image && settings.backgroundOpacity > 0 && (
        <div
          className="absolute inset-0 -z-10 pointer-events-none bg-cover bg-center"
          style={{
            backgroundImage: `url("${backgroundImageUrl(bg.image)}")`,
            opacity: 'var(--bg-image-opacity, 1)',
          }}
        />
      )}
      {/* スマホでは URL 欄の帯は出さない(URL は引き出しの「URL を開く」から) */}
      {!isMobile && (
      <AddressBar
        currentUrl={currentUrl}
        onOpen={(url) => void openUrlInApp(url)}
        onBack={() => goNav(-1)}
        onForward={() => goNav(1)}
        canBack={canBack(view.current)}
        canForward={canForward(view.current)}
      />
      )}
      {/* スマホ: 横になぞる動きをスクロールにしない(縦のスクロールと、2 本指の拡大だけ任せる)。
          こうしないと、なぞっている途中でスクロールが始まり、→↓ のような折れ曲がるなぞりが取れない */}
      <div className="flex-1 min-h-0 flex" style={isMobile ? { touchAction: 'pan-y pinch-zoom' } : undefined}>
      {/* スマホ: なぞっている間、何の操作になるかを真ん中に出す */}
      {swipe.label && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center pointer-events-none">
          <span className="px-4 py-2 rounded-full bg-black/70 text-white text-sm font-bold">{swipe.label}</span>
        </div>
      )}
      {/* PC: マウスジェスチャーの円盤(動かし始めた所を中心に) */}
      {mouse.pie && settings.mouseGesturePie && <MouseGesturePieOverlay x={mouse.pie.x} y={mouse.pie.y} dir={mouse.pie.dir} labels={mouseLabels} />}
      {/* スマホでは、サイドバーは画面の上に重ねる引き出しにする(ふだんは出さない)。
          画面の部品の重なりに巻き込まれないよう、body の直下に出す */}
      {(!isMobile || drawerOpen) &&
        (isMobile ? (drawer: ReactNode) => createPortal(drawer, document.body) : (drawer: ReactNode) => drawer)(
      <div className={isMobile ? 'fixed inset-0 z-[9000]' : 'contents'} data-drawer={isMobile ? '' : undefined}>
      {isMobile && <div className="absolute inset-0 bg-black/40 drawer-fade" onClick={() => setDrawerOpen(false)} />}
      {/* flex: サイドバーの外枠を縦いっぱいに伸ばす(中身は外枠の高さに合わせて置くので、伸ばさないと高さが 0 になって見えない) */}
      {/* スマホ: 時刻の帯・ジェスチャーの帯の分だけ内側に寄せ、スレ一覧・スレ表示のヘッダーと同じ高さから始める(寄せた分はヘッダーの色で塗る) */}
      <div
        className={isMobile ? 'absolute inset-y-0 left-0 flex drawer-slide' : 'contents'}
        style={isMobile ? { paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', background: 'var(--tab-active-bg)' } : undefined}
      >
      <div className={isMobile ? 'flex' : 'contents'} style={isMobile ? { zoom: DRAWER_ZOOM } : undefined}>
      <Sidebar
        neighbor={single ? 'view' : 'list'}
        // スマホは中身を少し拡大して(下の zoom)、ほかの画面の字の大きさにそろえる。拡大する分、幅は割り戻す
        width={isMobile ? Math.round(Math.min(340, window.innerWidth * 0.86) / DRAWER_ZOOM) : settings.sidebarWidth}
        onResize={(w) => updateSetting('sidebarWidth', w)}
        favorites={favorites ?? []}
        onReorderFavorites={reorderFavorites}
        folders={folders}
        onReorderFolder={reorderFolder}
        onRemoveFromFolder={(id, url) => {
          const b = folders.find((f) => f.id === id)?.boards.find((x) => x.url === url)
          if (b) toggleInFolder(id, b, false)
        }}
        onPickFolders={boardStar.pick}
        onCreateFolder={() => setFolderName({})}
        onRenameFolder={(f) => setFolderName({ folder: f })}
        onDeleteFolder={setFolderDelete}
        recentHistory={recentHistory}
        onOpenThread={(t, newTab) => void openThread(t, newTab ? { newTab: true } : {})}
        onDeleteHistory={(t) => confirmDeleteLogs([], [t])}
        onOpenUploads={() => void openUploads()}
        activeBoardUrl={board?.url}
        onOpenBoard={openBoard}
        onToggleFavorite={toggleFavorite}
        collapsed={isMobile ? false : settings.sidebarCollapsed}
        onToggleCollapsed={() => updateSetting('sidebarCollapsed', !settings.sidebarCollapsed)}
        boardMeta={settings.boardMeta}
        historyActive={history !== undefined}
        onOpenHistory={() => void openHistory(true, null)}
        favThreadsActive={pastView && pastFilter === 'fav'}
        favThreadsNew={favNewTotal}
        onOpenFavThreads={() => void openFavThreads()}
        onOpenUnread={() => void openHistory(true, 'unread')}
        unreadThreads={unreadThreads}
        unreadActive={pastView && pastFilter === 'unread'}
        onOpenSettings={() => openSettings('display')}
        notificationsUnread={notifUnread}
        notificationsActive={notifView}
        onOpenNotifications={() => openNotifications()}
        onManageBoards={() => openSettings('boardlist')}
        onOpenUrl={isMobile ? () => setUrlPrompt('') : undefined}
        onOpenFavSearch={() => setFavSearchOpen({})}
        items={{ order: sidebarKeys(settings.sidebarOrder, folders.map((f) => f.id)), hidden: settings.sidebarHidden, pinned: settings.sidebarPinned }}
      />
      </div>
      </div>
      </div>,
        )}

      <div className="flex-1 min-w-0 flex flex-col">
      {/* overflow-hidden: しまったスレ一覧がサイドバーの上にはみ出して見えないように */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">

      {/* 1 画面のときは、スレ一覧を土台として画面いっぱい(読みやすい幅で真ん中)に出し、
          スレを開くとスレ表示がその上に右から重なる(下の threadShown) */}
      {settingsLoaded && (
        <div
          className={
            single
              ? // スマホ: スレを開くとスレ一覧は少し左へ逃げ、閉じると左から戻ってくる
                // will-change: 動かす層を最初から分けておき、開く・戻るときのすべりを軽くする
                `flex-1 min-w-0 flex justify-center bg-panel-view ${isMobile ? `will-change-transform transition-transform duration-[250ms] ease-out ${threadShown ? '-translate-x-1/4' : ''}` : ''}`
              : 'relative flex flex-shrink-0'
          }
          onPointerDownCapture={() => setFocusPane('list')}
        >
        {!single && <FocusLine on={listFocused} />}
        <ThreadListPanel
          key={notifView ? 'notifications' : history ? 'history' : board?.url}
          active={listFocused}
          keymap={keymap}
          headerHeight={settings.listHeaderHeight}
          footerHeight={settings.listFooterHeight}
          onHeaderHeight={(h) => updateSetting('listHeaderHeight', h)}
          onFooterHeight={(h) => updateSetting('listFooterHeight', h)}
          variant={baseVariant(effectivePostStyle(settings))}
          compact={settings.listShape === 'compact'}
          title={listTitle ?? '板を選択'}
          onShownChange={onShownChange}
          threads={notifView ? [] : (pastThreads ?? threads)}
          subHeader={pastHeader || undefined}
          // 「書き込んだ」は、本文とどのスレに書いたかが見える一覧(スレの行ではなく)。通知は溜めた知らせの一覧
          body={
            notifView ? (
              <NotificationList items={settings.notificationLog} onOpen={openNotification} onClear={() => updateSetting('notificationLog', [])} />
            ) : history && pastFilter === 'posted' ? (
              <PostHistoryList
                entries={postHistory ?? []}
                onOpen={openPostEntry}
                onDelete={deletePostEntry}
              />
            ) : undefined
          }
          stateOf={stateOf}
          activeId={activeId}
          loading={loading.has('threads')}
          errorText={listError}
          emptyText={
            history
              ? pastFilter === 'fav'
                ? 'お気に入りのスレはありません(スレの ☆ で足せます)'
                : pastFilter === 'posted'
                  ? 'このアプリから書き込んだスレはありません'
                  : pastFilter === 'unread'
                    ? '未読のスレはありません'
                    : '閲覧履歴はありません'
              : board
                ? 'スレッドがありません'
                : '左のお気に入りから板を選んでください'
          }
          onOpen={(t, newTab) => void openThread(t, newTab ? { newTab: true } : {})}
          newTabEnabled={settings.tabsEnabled}
          onRefresh={refreshList}
          refreshReadyAt={listReadyAt}
          width={settings.threadPanelWidth}
          // 狭くて自動で 1 画面になったときは幅いっぱいに。設定で 1 画面にしたときは読みやすい幅で真ん中に
          fill={single ? (settings.paneMode === 'single' ? 'centered' : 'full') : undefined}
          onResize={(w) => updateSetting('threadPanelWidth', w)}
          // 板のスレ一覧だけ設定の並びで。履歴・通知はサーバーの順がなく、並びのタブも出さない
          defaultSort={history || notifView ? 'subject' : settings.threadSort}
          unreadFirst={!history && !notifView && settings.unreadFirst}
          onOpenDrawer={isMobile ? () => setDrawerOpen(true) : undefined}
          serverOrder={!history && listOrder ? orderOf(listOrder) : undefined}
          onSortChange={!history ? onListSort : undefined}
          // 閲覧履歴は 見た順・レス数順・新しい順(未読は上の「履歴」の帯で)
          tabs={notifView ? [] : history ? (isMobile ? ['viewed', 'count', 'newest'] : HISTORY_LIST_TABS) : settings.listTabs}
          onResort={history ? () => void resortHistory() : undefined}
          keepTabsOnEsc={!!history}
          collapsedKeywords={settings.keywordBandsCollapsed}
          keywordBands={settings.keywordBands}
          onToggleKeyword={(k) => updateSetting('keywordBandsCollapsed', settings.keywordBandsCollapsed.includes(k) ? settings.keywordBandsCollapsed.filter((x) => x !== k) : [...settings.keywordBandsCollapsed, k])}
          onEditKeyword={setKeywordEdit}
          onRemoveKeyword={removeKeywordRule}
          onOpenKeywordSettings={() => openSettings('threads')}
          historyMetaOf={history ? historyMetaOf : undefined}
          // ページに分けるのは、閲覧履歴・未読・お気に入りのスレ(履歴の画面)だけ。板のスレ一覧は分けない
          pageSize={history ? settings.listPageSize : 0}
          busyText={history && historyProgress ? `${historyProgress.done}/${historyProgress.total} 板` : undefined}
          isNg={isNgThread}
          // 板の操作(お気に入り板の ☆・板の URL・新着の印・キーワード・スレ立て)は、板を出しているときだけ。「履歴」では一切出さない
          favorite={!history && board ? { active: boardStar.isOn(board.url), onToggle: () => boardStar.star(board) } : undefined}
          archiveSearch={(() => {
            const x = archiveServicesFor(history ? undefined : board?.url)[0]
            const url = board?.url
            // 言葉なし(︙ から)・前と同じ言葉は、最後に見ていた検索のページの続き。違う言葉は新しく探す
            return x && url
              ? { label: x.label, onOpen: (q: string) => setLinkPanel({ url: searchPageUrl(x, q, url), capture: true, memory: { service: x, boardUrl: url } }) }
              : undefined
          })()}
          searchElsewhere={searchServicesFor(history ? undefined : board?.url).map((x) => ({
            id: x.id,
            label: x.label,
            source: x.source,
            onSearch: (q: string) => {
              // 5ch 全体(ff5ch)はアプリのスレ検索の画面で、5ch 全板を広げて探す
              if (x.open === 'search') {
                const cur = searchSourcesOf(settingsRef.current.threadSearchSources)
                if (!cur.includes('ff5ch')) updateSetting('threadSearchSources', [...cur, 'ff5ch'])
                return setFavSearchOpen({ query: q })
              }
              const u = x.open === 'capture' ? searchPageUrl(x, q, board!.url) : x.searchUrl(q, board!.url)
              if (x.open === 'capture') setLinkPanel({ url: u, capture: true, ...(board ? { memory: { service: x, boardUrl: board.url } } : {}) })
              else void openUrl(u)
            },
          }))}
          boardUrl={!history ? board?.url : undefined}
          onOpenExternal={(url) => void openUrl(url)}
          onClearCookies={clearBoardCookies}
          hideBarsOnScroll={settings.hideBarsOnScroll}
          newSince={!history ? newSince : undefined}
          favoriteIds={favIds}
          favOrder={history ? favOrderIds : undefined}
          onReorderFavorites={history ? reorderFavThreads : undefined}
          onToggleFavoriteThread={toggleFavoriteThread}
          onDeleteLogs={history ? (list) => confirmDeleteLogs([], list) : undefined}
          onNgThread={(t) => setNgDraft({ target: 'threadTitle', pattern: t.title, values: { threadTitle: t.title, posterId: t.authorId }, board: { url: t.boardUrl, name: board?.url === t.boardUrl ? board.name : t.boardUrl } })}
          // 立てた人を NG: ID の NG(その人が立てたスレも、書いたレスも隠れる)。選んだらそのまま入れる
          onNgAuthor={(t, today) => t.authorId && addNg(newRule('posterId', t.authorId, today ? { expiresOnDate: todayDateString() } : {}))}
          onDeleteThreadLog={(t) => confirmDeleteLogs([], [t])}
          onRemoveFromHistory={history ? removeFromHistory : undefined}
          threadUrl={(t) => connectorOf(t.connectorId).threadWebUrl(t)}
          keywordRules={history ? undefined : settings.keywordRules}
          onKeyword={(t, kind) => setKeywordDraft(newKeywordRule({ kind, pattern: kind === 'author' ? (t.authorId ?? '') : t.title }))}
          snapshotKey={history ? `${historyVersion}:${favVersion}` : undefined}
          filterRequest={history ? filterRequest : undefined}
          tabRequest={tabRequest}
          onFilterChange={history ? changePastFilter : undefined}
          postedIds={history ? postedIds : undefined}
          onNewThread={!history && board && connectorOf(board.connectorId).createThread ? () => setNewThreadOpen(true) : undefined}
          style={{ settings, update: updateSetting }}
          fontSize={
            <>
              {!isMobile && <BaseFontSlider settings={settings} update={updateSetting} />}
              <ListFontSliders settings={settings} update={updateSetting} />
            </>
          }
          placements={listPlacements}
          barOrder={(isMobile ? settings.mobileBarOrder : settings.barOrder).list}
        />
        </div>
      )}

      <div
        className={
          single
            ? isMobile
              ? // スマホ: 開くときは右からすべり込み、閉じるときは右へすべって出ていく。
                // 出し切ったら transform を外す(付いたままだと、画面の座標で置くポップアップの位置がずれるため)
                `absolute inset-0 z-30 flex flex-col bg-panel-view shadow-2xl will-change-transform transition-[transform,visibility] duration-[250ms] ease-out ${
                  threadShown ? '' : 'translate-x-full invisible pointer-events-none'
                }`
              : // 1 画面: スレ一覧の上に重ねる。開くときは手前(少し大きく・透けた状態)から画面に貼り付くように、
              // 閉じるときはこちらへ近づきながら(大きくなりながら)透けて消える。
              // 出し切ったら動かすための指定(transform)を外す(付いたままだと、画面の座標で置くポップアップの位置がずれるため)。
              // 隠すときも消さずに隠すだけ(読んでいた位置を残すため)
              `absolute inset-0 z-30 flex flex-col bg-panel-view shadow-2xl origin-center transition-[transform,opacity,visibility] duration-200 ease-out ${
                threadShown ? 'opacity-100' : 'scale-[1.06] opacity-0 invisible pointer-events-none'
              }`
            : 'relative flex-1 min-w-0 flex flex-col'
        }
        onPointerDownCapture={() => setFocusPane('thread')}
      >
        {!single && <FocusLine on={!listFocused} />}
        {/* タブの帯は、設定に合わせてスレ表示の上(横)か左(縦)に置く */}
        <div className="flex-1 min-h-0 flex">
        {!isMobile && settings.tabsEnabled && settings.tabLayout === 'side' && tabBar}
        <div className="flex-1 min-w-0 flex flex-col">
        {!isMobile && settings.tabsEnabled && settings.tabLayout !== 'side' && tabBar}

        {/* 最近開いたタブのスレ表示は残しておき、切り替えは見せる・隠すだけにする(作り直さない) */}
        <div className="relative flex-1 min-h-0 flex">
          {switchingPane && <div className="list-progress" aria-label="読み込み中" />}
          {shownIds.map((id) => {
            const found = tabs.find((x) => x.id === id)
            if (!found) return null
            // ログを読み終えるまでは、空のログで外枠(ヘッダー・書き込み欄)だけを出す
            const t = found.log ? found : { ...found, log: placeholderLog(found.thread), loading: true }
            const connector = findConnector(t.thread.connectorId)
            // 1 画面でスレ一覧に戻っているあいだは、隠れているスレ表示を開いていないタブと同じに扱う(キー操作・既読を受けない)
            const isActive = id === paneId && (!single || threadShown)
            return (
              <div key={id} className={`absolute inset-0 flex ${id === paneId ? '' : 'invisible pointer-events-none'}`} style={id === paneId ? undefined : { contentVisibility: 'hidden' }}>
                <TabPane
                  tab={t as Tab & { log: ThreadLog }}
                  active={isActive}
                  keyFocus={!listFocused}
                  settings={settingsForPane(id, id === paneId)}
                  isNg={isNgPost}
                  trollMarks={trollMarks}
                  trollJudge={trollJudge}
                  nonameName={boardInfos.get(t.thread.boardUrl)?.nonameName}
                  jumpTo={jump?.tabId === id ? jump : undefined}
                  favorite={favIds.has(id)}
                  postAccounts={postAccountsOf(t.thread.connectorId, t.thread.boardUrl)}
                  showBackToList={single}
                  replyPopup={replyPopup && canOpenToolWindow}
                  postLimits={boardInfos.get(t.thread.boardUrl)?.limits}
                  postByteLength={connector?.postByteLength}
                  maxPosts={connector?.maxPosts}
                  anchorTarget={connector?.anchorTarget}
                  reactionDefs={connector?.reactions}
                  postActions={connector?.postActions}
                  textQuotes={connector?.textQuotes}
                  attachments={connector?.attachments}
                  canReact={!!connector?.react}
                  canDeletePost={!!connector?.deletePost}
                  splitPostIcon={connector?.splitPostIcon}
                  // 次の未読スレは、いま開いているタブにだけ渡す(ほかのタブを描き直さないように、中身は文字と数だけ)
                  nextUnreadTitle={isActive && listTitle !== undefined ? (nextUnread?.thread.title ?? '') : undefined}
                  nextUnreadCount={isActive ? nextUnread?.unread : undefined}
                  nextListTitle={isActive ? listTitle : undefined}
                  ev={stableTabEvents}
                />
              </div>
            )
          })}
          {!activeTab && (
            <main className="absolute inset-0 flex items-center justify-center bg-panel-view">
              <div className="text-c-text-muted text-sm">スレッドを選択してください</div>
            </main>
          )}
        </div>
        </div>
        </div>
      </div>
      </div>
      </div>
      </div>

      {isMobile && postHistoryOpen && (
        <PostHistoryDialog
          entries={postHistory ?? []}
          onOpen={(e) => {
            setPostHistoryOpen(false)
            openPostEntry(e)
          }}
          onDelete={deletePostEntry}
          onClose={() => setPostHistoryOpen(false)}
        />
      )}
      {uploads && (
        <UploadHistoryDialog
          uploads={uploads}
          saveTo={imageSaveTo}
          postedIn={postedIn}
          onOpen={(url) => void (isMobile ? openUrlInApp(url) : openUrl(url))}
          onDelete={async (url) => {
            if (!store) return
            // 置き場で消せてから、履歴からも外す(Pixhost の manage_url・imgur の deletehash。公式の API)
            const u = uploads.find((x) => x.url === url)
            if (!u?.deleteUrl) throw new Error('この画像は、アプリからは消せません')
            await deleteUpload(u.deleteUrl)
            await new UserOps(store).uploadRemove(url)
            setUploads(await store.listUploads())
            void refreshOwnUploads()
          }}
          onForget={async (url) => {
            if (!store) return
            await new UserOps(store).uploadRemove(url)
            setUploads(await store.listUploads())
            void refreshOwnUploads()
          }}
          onClose={() => setUploads(undefined)}
        />
      )}

      <Notifications items={notifications} onClose={dismiss} />
      {notifOpen && (
        <NotificationCenter
          items={settings.notificationLog}
          onReadAll={() => updateSetting('notificationLog', settingsRef.current.notificationLog.map((n) => (n.read ? n : { ...n, read: true })))}
          onClear={() => updateSetting('notificationLog', [])}
          onOpen={(n) => {
            setNotifOpen(false)
            openNotification(n)
          }}
          onClose={() => setNotifOpen(false)}
        />
      )}
      {/* Ctrl+ホイールで文字の大きさを変えている間の表示(中身と出し入れは wheelZoom が DOM に直に書く。描き直しを起こさないため) */}
      {!isMobile && (
        <div
          ref={zoomHintRef}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9700] px-3 py-1.5 rounded-lg bg-c-surface border border-c-border shadow-lg text-sm font-bold tabular-nums text-c-text-strong pointer-events-none transition-opacity duration-150"
          style={{ opacity: 0 }}
          aria-live="polite"
        />
      )}

      {linkPanel && (
        <LinkPanelFrame
          url={linkPanel.url}
          capture={linkPanel.capture}
          onCurrentChange={(u) => linkPanel.memory && rememberSearchPage(linkPanel.memory.service, linkPanel.memory.boardUrl, u)}
          onClose={() => setLinkPanel(undefined)}
          onOpenExternal={(u) => void openUrl(u)}
          // 検索の窓で押したリンク: アプリで読めるスレ・板なら窓を閉じてアプリで開き、それ以外はブラウザで(検索の窓は残す)
          onLeave={(u, current) => {
            if (!isAppThreadUrl(u) && !isAppBoardUrl(u)) return void openUrl(u)
            setLinkPanel(undefined)
            void run(null, async () => {
              try {
                const r = await resolve(u)
                if (r.thread) {
                  // このスレで戻るを押したら、検索の窓をこのページで開き直す
                  captureReturn.current = { url: current, thread: threadId(r.thread), memory: linkPanel.memory }
                  await openThread(r.thread, { newTab: true })
                  return jumpToUrlPost(u, r.thread)
                }
                if (!isAppThreadUrl(u)) {
                  captureReturn.current = { url: current, board: r.board.url, memory: linkPanel.memory }
                  return await openBoard(r.board)
                }
              } catch {
                // 開けなければブラウザで
              }
              await openUrl(u)
            })
          }}
        />
      )}
      {urlPrompt !== undefined && (
        <UrlPrompt
          onClose={() => setUrlPrompt(undefined)}
          onOpen={(url) => {
            setUrlPrompt(undefined)
            void openUrlInApp(url)
          }}
        />
      )}
      {favSearchOpen && (
        <ThreadSearchDialog
          favorites={favorites ?? []}
          fetchBoard={(b) => connectorOf(b.connectorId).listThreads(b, ctx)}
          search5ch={(q) => searchFf5ch(q, ctx)}
          nameOf={(b) => settings.boardMeta[b.url]?.alias || b.name}
          sources={searchSourcesOf(settings.threadSearchSources)}
          onSourcesChange={(v) => updateSetting('threadSearchSources', v)}
          onOpenThread={(t, newTab) => {
            if (!newTab) setFavSearchOpen(false)
            void openThread(t, newTab ? { newTab: true } : {})
          }}
          onOpenUrl={(url, newTab) => {
            if (!newTab) setFavSearchOpen(false)
            void openLink(url)
          }}
          initialQuery={favSearchOpen.query}
          onClose={() => setFavSearchOpen(false)}
        />
      )}
      {uploadDeleteConfirm && (
        <ConfirmDialog
          title={`${uploadDeleteConfirm.host} から消す`}
          message="置き場からも消えるので、貼ったスレからも見られなくなります。元に戻せません。"
          okLabel="消す"
          onClose={(ok) => {
            const { url, host } = uploadDeleteConfirm
            setUploadDeleteConfirm(undefined)
            if (!ok || !store) return
            const deleteUrl = ownUploadDeleteUrl(url)
            if (!deleteUrl) return
            void deleteUpload(deleteUrl)
              .then(async () => {
                await new UserOps(store).uploadRemove(url)
                await refreshOwnUploads()
                if (uploads) setUploads(await store.listUploads())
                notify({ icon: 'delete', title: `${host} から消しました` })
              })
              .catch((e: unknown) => notify({ icon: 'error', title: '消せませんでした', body: e instanceof Error ? e.message : String(e) }))
          }}
        />
      )}
      {boardStar.dialog}
      {folderName && (
        <FolderNameDialog
          title={folderName.folder ? 'フォルダの名前を変える' : 'フォルダを作る'}
          initial={folderName.folder?.name}
          submitLabel={folderName.folder ? '変える' : '作る'}
          onSubmit={(name) => (folderName.folder ? renameFolder(folderName.folder.id, name) : createFolder(name, folderName.addBoard))}
          onClose={() => setFolderName(undefined)}
        />
      )}
      {folderDelete && (
        <ConfirmDialog
          title="フォルダを消す"
          message={`フォルダ「${folderDelete.name}」を消します。中の板は、お気に入りやほかのフォルダからは消えません。`}
          okLabel="消す"
          onClose={(ok) => {
            const f = folderDelete
            setFolderDelete(undefined)
            if (ok) deleteFolder(f.id)
          }}
        />
      )}
      {postActionConfirm && (
        <ConfirmDialog
          title={postActionConfirm.def.label}
          message={postActionConfirm.def.confirm!}
          okLabel={postActionConfirm.def.label}
          onClose={(ok) => {
            const { t, p, def } = postActionConfirm
            setPostActionConfirm(undefined)
            if (ok) runPostAction(t, p, def)
          }}
        />
      )}
      {postDeleteConfirm && (
        <ConfirmDialog
          title="書き込みを削除"
          message={`No.${postDeleteConfirm.p.ref ?? postDeleteConfirm.p.no} の書き込みを、掲示板から削除します。\n元に戻せません。`}
          okLabel="削除"
          onClose={(ok) => {
            const { t, p } = postDeleteConfirm
            setPostDeleteConfirm(undefined)
            const c = findConnector(t.connectorId)
            if (!ok || !c?.deletePost) return
            if (!settings.postDeleteKey) return notify({ icon: 'error', title: '削除できません', body: 'このアプリで書いたときの削除キーがありません' })
            void c.deletePost(t, p, settings.postDeleteKey, ctx).then(
              (r) =>
                notify(
                  r.status === 'ok'
                    ? { icon: 'delete', title: '書き込みを削除しました', body: '掲示板のページで確かめられます(このアプリの表示は、次に開き直したときに変わります)' }
                    : { icon: 'error', title: '削除できませんでした', body: r.message },
                ),
              backgroundError('書き込みの削除'),
            )
          }}
        />
      )}
      {deleteConfirm && (
        <ConfirmDialog
          title="ログを削除"
          message={`${deleteConfirm.ids.length + deleteConfirm.extra.length} 件のスレのログを削除して閉じます。\n読んだ位置や、dat 落ちして取り直せないレスも消えます。`}
          okLabel="削除"
          canSkipNext
          onClose={(ok, skipNext) => {
            const { ids, extra, stayOnList, after } = deleteConfirm
            setDeleteConfirm(undefined)
            if (!ok) return
            if (skipNext) updateSetting('confirmDeleteLog', false)
            setSelectedTabs(new Set())
            void deleteLogs(ids, extra, stayOnList)
            after?.()
          }}
        />
      )}
      {paletteOpen && <CommandPalette items={paletteItems()} onClose={() => setPaletteOpen(false)} />}
      {keyHelpOpen && <KeyHelp keymap={keymap} onClose={() => setKeyHelpOpen(false)} />}
      {(keywordEdit !== undefined || keywordDraft) && (
        <KeywordEditDialog
          rule={keywordDraft ?? settings.keywordRules.find((r) => r.id === keywordEdit) ?? newKeywordRule({ pattern: '' })}
          isNew={!!keywordDraft}
          // 「この板だけ」にできる板: 開いているスレの板、なければ開いているスレ一覧の板(NG の窓と同じ)
          board={
            activeTab
              ? { url: activeTab.thread.boardUrl, name: favorites?.find((f) => f.url === activeTab.thread.boardUrl)?.name ?? (board?.url === activeTab.thread.boardUrl ? board.name : activeTab.thread.boardUrl) }
              : board && { url: board.url, name: board.name }
          }
          favorites={(favorites ?? []).map((b) => ({ url: b.url, name: b.name }))}
          others={settings.keywordRules.filter((r) => r.id !== keywordEdit)}
          onSubmit={saveKeywordRule}
          onDelete={keywordDraft ? undefined : () => removeKeywordRule(keywordEdit!)}
          onClose={() => {
            setKeywordDraft(undefined)
            setKeywordEdit(undefined)
          }}
        />
      )}
      {ngDraft && (
        <NgRuleDialog
          draft={ngDraft}
          // 「この板だけ」にできる板: 開いているスレの板、なければ開いているスレ一覧の板
          board={
            activeTab
              ? { url: activeTab.thread.boardUrl, name: favorites?.find((f) => f.url === activeTab.thread.boardUrl)?.name ?? (board?.url === activeTab.thread.boardUrl ? board.name : activeTab.thread.boardUrl) }
              : board && { url: board.url, name: board.name }
          }
          onSubmit={addNg}
          onDelete={(rule) => updateSetting('ngRules', settings.ngRules.filter((r) => r.id !== rule.id), settings.ngRules)}
          onClose={() => setNgDraft(undefined)}
        />
      )}

      {newThreadOpen && board && (
        <NewThreadDialog
          attach={findConnector(board.connectorId)?.attachments}
          boardName={settings.boardMeta[board.url]?.alias || board.name}
          boardUrl={board.url}
          draftKey={`new:${board.url}`}
          initialName={settings.boardMeta[board.url]?.defaultName ?? settings.postName}
          initialMail={settings.boardMeta[board.url]?.defaultMail ?? settings.postMail}
          onSubmit={createThread}
          onConfirm={confirmThread}
          onOpenUrl={(url) => void openUrl(url)}
          onClose={() => setNewThreadOpen(false)}
          uploader={{
            maxDimension: settings.uploadMaxDimension,
            tadaupAuth: settings.tadaupAuth.trim() || undefined,
            host: settings.uploadHost,
            imgbbApiKey: settings.imgbbApiKey.trim() || undefined,
          }}
          onUploaded={stableTabEvents.uploaded}
          imageSaveTo={imageSaveTo}
          accounts={postAccountsOf(board.connectorId, board.url)}
          limits={boardInfos.get(board.url)?.limits}
          byteLength={findConnector(board.connectorId)?.postByteLength}
          onToggleAccount={stableTabEvents.togglePostAccount}
          onOpenAccountSettings={() => {
            setNewThreadOpen(false)
            openSettings('accounts')
          }}
        />
      )}

      {settingsTab && isMobile && (
        // スマホは、スマホ用に別に作った設定画面。アカウント・板の一覧から開いたときだけその画面から、ほかはトップから
        <MobileSettings
          initialPage={settingsTab === 'accounts' ? 'accounts' : settingsTab === 'boardlist' ? 'boards' : 'home'}
          {...settingsProps()}
        />
      )}
      {setupOpen && <QuickSetupDialog settings={settings} update={updateSetting} onClose={() => setSetupOpen(false)} />}
      {skinsOpen && (
        <SkinDialog
          settings={settings}
          update={updateSetting}
          onClose={() => setSkinsOpen(false)}
          onEditColors={() => {
            setSkinsOpen(false)
            openSettings('display')
          }}
        />
      )}
      {settingsTab && !isMobile && !canOpenToolWindow && (
        <SettingsDialog
          initialTab={settingsTab}
          {...settingsProps()}
        />
      )}

      {autoUpdating && (
        <div role="status" className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60">
          <div className="w-80 max-w-[calc(100vw-32px)] px-6 py-5 bg-c-surface border border-c-border rounded-[var(--card-radius)]">
            <p className="text-sm font-bold text-c-text-strong">v{autoUpdating.version} に更新しています</p>
            <div className="mt-3 h-1.5 rounded-full bg-c-surface2 overflow-hidden">
              <div className="h-full bg-c-accent" style={{ width: `${autoUpdating.percent ?? 0}%` }} />
            </div>
            <p className="mt-2 text-xs text-c-text-muted">{autoUpdating.percent !== undefined ? `${autoUpdating.percent}%。` : ''}終わると自動で起動し直します</p>
          </div>
        </div>
      )}

      {error && (
        <div
          className="fixed bottom-4 right-4 z-[9999] max-w-md flex items-start gap-2 px-4 py-3 bg-c-surface border border-c-border rounded-[var(--card-radius)] shadow-xl text-sm"
          role="alert"
        >
          <span className="material-symbols-outlined text-lg" style={{ color: 'var(--c-error)' }}>error</span>
          <span className="flex-1 text-c-text-body break-all whitespace-pre-wrap">{error}</span>
          <button type="button" onClick={() => setError(undefined)} className="text-c-text-muted hover:text-c-text-strong">
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>
      )}
    </div>
  )
}

/** 2 画面のとき、キー操作を受け取っている方(スレ一覧・スレ表示)の上辺に引く線 */
function FocusLine({ on }: { on: boolean }) {
  return (
    <span
      className={`absolute top-0 left-0 right-0 h-[3px] bg-c-accent z-40 pointer-events-none transition-opacity duration-150 ${on ? 'opacity-100' : 'opacity-0'}`}
    />
  )
}
