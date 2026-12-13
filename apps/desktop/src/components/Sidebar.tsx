// 左端のサイドバー。お気に入り板・閲覧履歴・設定。しまっているときは、0.5 秒マウスを乗せると一時的に開く。
// アイコンはいつも左の 64px の列の真ん中に置き、外枠の幅だけで開閉する(アイコンは動かず、名前が右から現れる)。
// 列を 64px より狭くすると、しまったときに名前の左端が 1px 見える。

import { isMobile } from '../utils/platform'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Board, ThreadSummary } from '@bbs-browser/connectors'
import BoardIcon from './BoardIcon'
import { useDragReorder } from '../hooks/useDragReorder'
import type { BoardMeta, SidebarKey } from '../ui/settings'
import { folderIdOf, folderKey } from '../utils/folders'
import type { BoardFolder } from '@bbs-browser/logstore'
import { FloatingMenu, menuPosAt, wantsNativeMenu, type MenuItem, type MenuPos } from './PostMenu'

interface Props {
  favorites: Board[]
  activeBoardUrl?: string
  onOpenBoard: (b: Board) => void
  onToggleFavorite: (b: Board) => void
  /** お気に入り板を、渡した URL の並びにする */
  onReorderFavorites: (urls: string[]) => void
  /** 自分で作った板のフォルダ(お気に入りの下に並べる) */
  folders: BoardFolder[]
  onReorderFolder: (folderId: string, urls: string[]) => void
  onRemoveFromFolder: (folderId: string, url: string) => void
  /** 板を入れるフォルダを選ぶ窓を開く */
  onPickFolders: (b: Board) => void
  onCreateFolder: () => void
  onRenameFolder: (f: BoardFolder) => void
  onDeleteFolder: (f: BoardFolder) => void
  historyActive: boolean
  /** 閲覧履歴の一覧(スレ一覧のところ)を開く */
  onOpenHistory: () => void
  /** お気に入りのスレの一覧をスレ一覧に出しているか、新着の合計、開く */
  favThreadsActive: boolean
  favThreadsNew: number
  onOpenFavThreads: () => void
  /** 直近の閲覧履歴(10 件ほど) */
  recentHistory: ThreadSummary[]
  onOpenThread: (t: ThreadSummary, newTab?: boolean) => void
  onDeleteHistory: (t: ThreadSummary) => void
  onOpenSettings: () => void
  /** 通知センター(溜めた知らせ)。まだ見ていない数を印に */
  notificationsUnread: number
  /** 通知をスレ一覧の所に出しているか(PC) */
  notificationsActive?: boolean
  onOpenNotifications: () => void
  /** 画像のアップロード履歴を開く。アップロードを使っていなければ undefined(行を出さない) */
  onOpenUploads?: () => void
  /** 未読(履歴の画面の未読のタブ)を開く */
  onOpenUnread?: () => void
  unreadActive?: boolean
  /** 未読のあるスレ(開くと中に並ぶ。未読になった順) */
  unreadThreads?: { id: string; thread: ThreadSummary; unread: number }[]
  /** スマホ: URL を入れて開く(PC は URL 欄の帯があるので出さない) */
  onOpenUrl?: () => void
  /** 設定画面の板一覧を開く(板を足したいとき) */
  onManageBoards: () => void
  /** お気に入り板からスレ検索の窓を開く(項目を出しているときだけ) */
  onOpenFavSearch?: () => void
  /** 項目の並び・出さないもの・下に固定するもの(設定 sidebarOrder・sidebarHidden・sidebarPinned) */
  items: { order: SidebarKey[]; hidden: SidebarKey[]; pinned: SidebarKey[] }
  collapsed: boolean
  /** 右隣にあるもの。選んでいる行の印を、その面と同じ色で塗ってつなげる(2 画面ならスレ一覧、1 画面ならスレ表示の背景) */
  neighbor?: 'list' | 'view'
  onToggleCollapsed: () => void
  /** 広げたときの幅(右端をつかんで変えられる)。離したときに onResize で知らせる */
  width: number
  onResize: (width: number) => void
  /** 板ごとの別名・ファビコン */
  boardMeta: Record<string, BoardMeta>
}

const COLLAPSED = 64
/** 広げたときの幅の範囲 */
const MIN_WIDTH = 200
const MAX_WIDTH = 480

/**
 * 選んでいる行の印。サイドバーの右の境界線が、選んだ行のところでくにっと曲がって行の上・左・下を回り、また右の線へ戻る
 * (行がスレ一覧の側へ食い込んだように見える)。行の中は、ライトでは少し暗く、ダークでは少し明るく塗る。
 * 選んでいない行にも置いておき、選び替えたときに、前の行の印は右へ引っ込みながら消え、新しい行の印は右から伸びて出る
 */
function NavNotch(props: { on: boolean }) {
  return (
    <span aria-hidden className={`nav-notch ${props.on ? 'on' : ''}`}>
      <span className="nav-notch-curve top" />
      <span className="nav-notch-curve bottom" />
    </span>
  )
}

/** アイコン(左の列)と名前(右)の 1 行 */
function Row(props: {
  icon: string
  label: string
  active?: boolean
  filled?: boolean
  onClick: () => void
  trailing?: ReactNode
  /** アイコンの右上に出す数(新着など)。しまっていても見える */
  badge?: number
  onContextMenu?: (e: React.MouseEvent) => void
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      onContextMenu={props.onContextMenu}
      title={props.label}
      // 大項目(お気に入り板・お気に入りのスレ・閲覧履歴・設定)は、中の行(板・スレ)より大きく濃く
      className={`relative w-full h-11 flex items-center transition-colors text-c-text-strong ${props.active ? '' : 'hover:bg-c-surface2'}`}
    >
      <NavNotch on={!!props.active} />
      <span className="relative w-[64px] flex-shrink-0 flex items-center justify-center">
        <span className="relative">
          {/* 見せている(active)・広げている(filled)大項目は、アイコンを強調色に */}
          <span className={`material-symbols-outlined text-2xl ${props.active || props.filled ? 'text-c-accent' : 'text-c-text-muted'}`}>
            {props.icon}
          </span>
          {props.badge !== undefined && props.badge > 0 && (
            <span
              className="absolute -top-1 -right-2 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-[18px] text-center"
              style={{ background: 'var(--c-unread)', color: 'var(--c-unread-text)' }}
            >
              {props.badge > 999 ? '999+' : props.badge}
            </span>
          )}
        </span>
      </span>
      <span data-diag="nav-label" className={`relative flex-1 min-w-0 text-left text-[15px] font-semibold truncate ${props.active ? 'text-c-text-strong' : ''}`}>{props.label}</span>
      {props.trailing && <span className="relative">{props.trailing}</span>}
    </button>
  )
}

/**
 * 小さめの行(板を追加・閲覧履歴のスレ・すべて見る)。開いても閉じても同じ高さで、アイコンは左の 64px の列に置く。
 * しまっているときはアイコンだけが見え、開くと名前が右に出る(行の数も高さも変わらないので、下のアイコンがずれない)
 */
function SmallRow(props: {
  icon: ReactNode
  label: string
  title?: string
  muted?: boolean
  onClick: (e: { ctrlKey: boolean; metaKey: boolean }) => void
  trailing?: ReactNode
}) {

  return (
    <div className="group flex items-center h-8 pr-2 hover:bg-c-surface2 transition-colors">
      <button type="button" onClick={props.onClick} className="flex-1 min-w-0 h-full flex items-center text-left" title={props.title ?? props.label}>
        <span className="w-[64px] flex-shrink-0 flex items-center justify-center">{props.icon}</span>
        <span className={`flex-1 min-w-0 text-[13px] truncate ${props.muted ? 'text-c-text-muted group-hover:text-c-accent' : 'text-c-text-body'}`}>
          {props.label}
        </span>
      </button>
      {props.trailing}
    </div>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      className="material-symbols-outlined text-base mr-3 transition-transform text-c-text-muted"
      style={{ transform: open ? 'rotate(180deg)' : undefined }}
    >
      expand_more
    </span>
  )
}


/** 板の行の並び(お気に入り板・フォルダの中)。つかんで上下に動かして並べ替える */
function BoardRows(props: {
  boards: Board[]
  removeTitle: string
  onRemove: (b: Board) => void
  onReorder: (urls: string[]) => void
  onContextMenu: (b: Board, e: React.MouseEvent) => void
  rowH: number
  icon: number
  collapsed: boolean
  nameOf: (b: Board) => string
  activeBoardUrl?: string
  boardMeta: Record<string, BoardMeta>
  onOpenBoard: (b: Board) => void
}) {
  const { drag, justDragged, onDragMouseDown, shiftOf } = useDragReorder<string>('y', props.rowH, props.boards.length, (url, from, over) => {
    const urls = props.boards.map((f) => f.url)
    urls.splice(from, 1)
    urls.splice(over, 0, url)
    props.onReorder(urls)
  })
  return (
    <>
      {props.boards.map((b, i) => {
                const active = b.url === props.activeBoardUrl
                const dragging = drag?.key === b.url
                return (
                  <div
                    key={b.url}
                    onMouseDown={(e) => onDragMouseDown(e, b.url, i)}
                    onContextMenu={(e) => props.onContextMenu(b, e)}
                    onClick={() => {
                      if (justDragged.current) {
                        justDragged.current = false
                        return
                      }
                      props.onOpenBoard(b)
                    }}
                    title={props.nameOf(b)}
                    style={{
                      height: props.rowH,
                      transform: `translateY(${dragging ? drag.delta : shiftOf(i)}px)`,
                      transition: dragging ? 'none' : 'transform 150ms ease-out',
                    }}
                    className={`group relative flex items-center cursor-pointer select-none transition-colors ${active ? '' : 'hover:bg-c-surface3'} ${
                      dragging ? 'z-10 bg-c-surface2 shadow-lg' : ''
                    }`}
                  >
                    {/* 選んでいる板の印。中身を押さないよう、重ねて描く(ファビコンが右へずれないように) */}
                    {!dragging && <NavNotch on={active} />}
                    {/* ファビコンは、しまったときのアイコンと同じ列に置く */}
                    <span className="relative w-[64px] self-stretch flex-shrink-0 flex items-center justify-center overflow-hidden">
                      {/* しまったときの小さな板名は、場所を取らずにファビコンの下に重ねる(縦に並べると、開いたときにファビコンが上にずれる) */}
                      <span className={`flex items-center justify-center transition-transform duration-200 ${props.collapsed ? '-translate-y-2' : ''}`}>
                        <BoardIcon boardUrl={b.url} override={props.boardMeta[b.url]?.icon} size={props.icon} />
                      </span>
                      {/* 文字の幅に縮む箱を列の幅までに抑えて真ん中に置く(幅いっぱいの箱で中央寄せにすると、長い名前は左右両側が切れる) */}
                      <span className={`absolute inset-x-0 bottom-1 px-1 flex justify-center transition-opacity duration-200 ${props.collapsed ? 'opacity-100' : 'opacity-0'}`}>
                        {/* 小さい字でも読めるよう、太字で、薄い色にしない(選んでいる板はいちばん濃く) */}
                        <span className={`max-w-full truncate text-[10px] font-bold leading-tight ${active ? 'text-c-text-strong' : 'text-c-text-body'}`}>
                          {props.nameOf(b)}
                        </span>
                      </span>
                    </span>
                    <span data-diag="board-name" className={`relative flex-1 min-w-0 text-sm truncate ${active ? 'text-c-text-strong font-medium' : 'text-c-text-body'}`}>
                      {props.nameOf(b)}
                    </span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        props.onRemove(b)
                      }}
                      className="relative mr-2 p-0.5 flex-shrink-0 text-c-text-muted opacity-0 group-hover:opacity-100 hover:text-c-text-strong"
                      title={props.removeTitle}
                    >
                      <span className="material-symbols-outlined text-base leading-none">close</span>
                    </button>
                  </div>
                )
      })}
    </>
  )
}

/** 閉じているフォルダの控え(localStorage) */
const CLOSED_FOLDERS_KEY = 'obb.sidebar.closedFolders'

/** しまっているときに、これだけマウスを乗せたら一時的に開く */
const PEEK_DELAY_MS = 500

export default function Sidebar(props: Props) {
  // 広げたときの幅。つかんで動かしている間はここだけ変え、離したときに保存してもらう
  const [width, setWidth] = useState(props.width)
  const [resizing, setResizing] = useState(false)
  useEffect(() => {
    setWidth(props.width)
  }, [props.width])
  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startWidth = width
    let latest = startWidth
    setResizing(true)
    document.body.style.userSelect = 'none'
    const onMove = (ev: MouseEvent) => {
      latest = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + ev.clientX - startX))
      setWidth(latest)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.style.userSelect = ''
      setResizing(false)
      props.onResize(latest)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }
  const [favoritesOpen, setFavoritesOpen] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [unreadOpen, setUnreadOpen] = useState(false)
  // 閉じているフォルダ(端末ごとに覚える。同期しない)
  const [closedFolders, setClosedFolders] = useState<string[]>(() => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(CLOSED_FOLDERS_KEY) ?? '[]')
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  })
  const toggleFolder = (id: string) =>
    setClosedFolders((list) => {
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
      try {
        localStorage.setItem(CLOSED_FOLDERS_KEY, JSON.stringify(next))
      } catch {
        // 覚えられなくても開け閉めはできる
      }
      return next
    })
  // 並びの上・下に、まだ続きがあるか(端をぼかして見せる)
  const navRef = useRef<HTMLElement>(null)
  const [more, setMore] = useState({ up: false, down: false })
  const updateMore = () => {
    const el = navRef.current
    if (!el) return
    const up = el.scrollTop > 2
    const down = el.scrollTop + el.clientHeight < el.scrollHeight - 2
    setMore((m) => (m.up === up && m.down === down ? m : { up, down }))
  }
  useEffect(() => {
    const el = navRef.current
    if (!el) return
    const observer = new ResizeObserver(updateMore)
    observer.observe(el)
    for (const child of el.children) observer.observe(child)
    updateMore()
    return () => observer.disconnect()
    // 中の行が入れ替わるときだけ見直す。高さの変化は observer が知らせる
  }, [favoritesOpen, historyOpen, unreadOpen, !!props.onOpenUrl, !!props.onOpenUploads, props.folders.length, closedFolders.length])
  // しまっているときに、マウスを乗せて一時的に開いているか。開いている間は画面の上に重ねる(ほかを押しのけない)
  const [peek, setPeek] = useState(false)
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const collapsed = props.collapsed && !peek
  const nameOf = (b: Board) => props.boardMeta[b.url]?.alias || b.name
  // しまったときは、アイコンの下に板名を小さく出す。その分行を高くし、開いたときも高さを変えない(変えるとファビコンの縦の位置がずれる)
  const rowH = 52
  /** ファビコンの大きさ。開閉で変えない */
  const ICON = 20

  // ── 板の行(お気に入り・フォルダで同じもの)──
  const rowProps = { rowH, icon: ICON, collapsed, nameOf, activeBoardUrl: props.historyActive || props.favThreadsActive ? undefined : props.activeBoardUrl, boardMeta: props.boardMeta, onOpenBoard: props.onOpenBoard }
  // 右クリックのメニュー
  const [menu, setMenu] = useState<{ pos: MenuPos; items: MenuItem[] }>()
  const openMenu = (e: React.MouseEvent, items: MenuItem[]) => {
    if (wantsNativeMenu(e)) return
    e.preventDefault()
    setMenu({ pos: menuPosAt(e.clientX, e.clientY), items })
  }
  const boardMenu = (b: Board, e: React.MouseEvent, folder: BoardFolder | undefined) =>
    openMenu(e, [
      { label: 'フォルダに入れる…', icon: 'create_new_folder', onClick: () => props.onPickFolders(b) },
      folder
        ? { label: 'このフォルダから外す', icon: 'folder_off', onClick: () => props.onRemoveFromFolder(folder.id, b.url) }
        : { label: 'お気に入りから外す', icon: 'star', onClick: () => props.onToggleFavorite(b) },
    ])
  // 項目の並び・出さないもの・下に固定するもの(設定)。使えない項目(URL を開く・上げた画像・スレ検索の口がないとき)は出さない
  const available = (k: SidebarKey) => (folderIdOf(k) !== undefined ? props.folders.some((f) => folderKey(f.id) === k) : k === 'url' ? !!props.onOpenUrl : k === 'uploads' ? !!props.onOpenUploads : k === 'search' ? !!props.onOpenFavSearch : k === 'unread' ? !!props.onOpenUnread : true)
  const shownKeys = props.items.order.filter((k) => available(k) && !props.items.hidden.includes(k) && !props.items.pinned.includes(k))
  const pinnedKeys = props.items.pinned.filter((k) => available(k) && !props.items.hidden.includes(k))
  /** 自分で作ったフォルダ 1 つ(左のメニューの項目 1 つ。並べ替え・固定・隠すは設定 → ボタンの配置 → 左のメニュー) */
  const folderNode = (f: BoardFolder): ReactNode => {
    const open = !closedFolders.includes(f.id)
    const items: MenuItem[] = [
      { label: '名前を変える', icon: 'edit', onClick: () => props.onRenameFolder(f) },
      { label: 'フォルダを作る', icon: 'create_new_folder', onClick: props.onCreateFolder },
      { label: 'フォルダを消す', icon: 'delete', iconColor: 'var(--c-heat-very-hot)', onClick: () => props.onDeleteFolder(f) },
    ]
    return (
      <Fragment key={f.id}>
        <Row
          icon="folder"
          label={f.name}
          filled={open}
          onClick={() => toggleFolder(f.id)}
          onContextMenu={(e) => openMenu(e, items)}
          trailing={<Chevron open={open} />}
        />
        {open && (
          <div className="menu-reveal pb-1">
            <BoardRows
              boards={f.boards}
              removeTitle="このフォルダから外す"
              onRemove={(b) => props.onRemoveFromFolder(f.id, b.url)}
              onReorder={(urls) => props.onReorderFolder(f.id, urls)}
              onContextMenu={(b, e) => boardMenu(b, e, f)}
              {...rowProps}
            />
            {f.boards.length === 0 && <p className={`px-4 py-1 text-[12px] text-c-text-muted ${collapsed ? 'hidden' : ''}`}>板のメニューの「フォルダに入れる」から足せます</p>}
          </div>
        )}
      </Fragment>
    )
  }
  const itemNode = (k: SidebarKey): ReactNode => {
    const folderId = folderIdOf(k)
    if (folderId !== undefined) {
      const f = props.folders.find((x) => x.id === folderId)
      return f ? folderNode(f) : null
    }
    switch (k) {
      case 'favboards':
        return (
          <>
          <Row
            icon="star"
            label="お気に入り板"
            filled={favoritesOpen}
            onClick={() => setFavoritesOpen((v) => !v)}
            onContextMenu={(e) => openMenu(e, [{ label: 'フォルダを作る', icon: 'create_new_folder', onClick: props.onCreateFolder }])}
            trailing={<Chevron open={favoritesOpen} />}
          />
          {favoritesOpen && (
            <div className="menu-reveal pb-1">
              <BoardRows
                boards={props.favorites}
                removeTitle="お気に入りから外す"
                onRemove={(b) => props.onToggleFavorite(b)}
                onReorder={props.onReorderFavorites}
                onContextMenu={(b, e) => boardMenu(b, e, undefined)}
                {...rowProps}
              />
              <SmallRow
                icon={<span className="material-symbols-outlined text-xl text-c-text-muted group-hover:text-c-accent">add</span>}
                label="板を追加"
                muted
                onClick={props.onManageBoards}
              />
            </div>
          )}
          </>
        )
      case 'fav':
        return (
          <>
          <Row
            icon="bookmark"
            label="お気に入りのスレ"
            active={props.favThreadsActive}
            filled={props.favThreadsActive}
            badge={props.favThreadsNew}
            onClick={props.onOpenFavThreads}
          />
          </>
        )
      case 'history':
        return (
          <>
          <Row
            icon="schedule"
            label="閲覧履歴"
            active={props.historyActive}
            filled={props.historyActive || historyOpen}
            onClick={() => setHistoryOpen((v) => !v)}
            trailing={<Chevron open={historyOpen} />}
          />
          {historyOpen && (
            <div className="menu-reveal pb-1">
              {props.recentHistory.map((t) => (
                <SmallRow
                  key={`${t.boardUrl}${t.key}`}
                  // しまっているときは、スレの板のファビコンが並ぶ
                  icon={<BoardIcon boardUrl={t.boardUrl} override={props.boardMeta[t.boardUrl]?.icon} size={20} />}
                  label={t.title}
                  onClick={(e) => props.onOpenThread(t, e.ctrlKey || e.metaKey)}
                  trailing={
                    !collapsed && (
                      <button
                        type="button"
                        onClick={() => props.onDeleteHistory(t)}
                        className="p-0.5 flex-shrink-0 text-c-text-muted opacity-0 group-hover:opacity-100 hover:text-c-heat-very-hot"
                        title="履歴から消す(ログも消えます)"
                      >
                        <span className="material-symbols-outlined text-base leading-none">delete</span>
                      </button>
                    )
                  }
                />
              ))}
              <SmallRow
                icon={<span className="material-symbols-outlined text-xl text-c-text-muted group-hover:text-c-accent">list</span>}
                label={props.recentHistory.length === 0 ? '閲覧履歴はありません(一覧を開く)' : 'すべて見る'}
                muted
                onClick={props.onOpenHistory}
              />
            </div>
          )}
          </>
        )
      case 'url':
        return props.onOpenUrl ? <Row icon="link" label="URL を開く" onClick={props.onOpenUrl} /> : null
      case 'uploads':
        return props.onOpenUploads ? <Row icon="photo_library" label="上げた画像" onClick={props.onOpenUploads} /> : null
      case 'unread': {
        if (!props.onOpenUnread) return null
        const list = props.unreadThreads ?? []
        return (
          <>
          <Row
            icon="mark_email_unread"
            label="未読"
            active={props.unreadActive}
            filled={props.unreadActive || unreadOpen}
            // 未読のレスの合計(スマホの左のメニューの札と同じ数)。開いているときは中の行に出るので出さない
            badge={unreadOpen ? undefined : list.reduce((n, x) => n + x.unread, 0)}
            onClick={() => setUnreadOpen((v) => !v)}
            trailing={<Chevron open={unreadOpen} />}
          />
          {unreadOpen && (
            <div className="menu-reveal pb-1">
              {/* 多いときは決まった高さの中でスクロール(ほかの項目を押し出さない) */}
              <div className="max-h-64 overflow-y-auto custom-scrollbar">
                {list.map((x) => (
                  <SmallRow
                    key={x.id}
                    icon={<BoardIcon boardUrl={x.thread.boardUrl} override={props.boardMeta[x.thread.boardUrl]?.icon} size={20} />}
                    label={x.thread.title}
                    onClick={(e) => props.onOpenThread(x.thread, e.ctrlKey || e.metaKey)}
                    // スレ一覧の未読の数と同じ札(+n)
                    trailing={
                      !collapsed && (
                        <span className="flex-shrink-0 font-bold whitespace-nowrap tabular-nums text-[0.5625rem] px-1.5 py-0.5 rounded" style={{ background: 'var(--c-unread)', color: 'var(--c-unread-text)' }}>
                          {x.unread > 999 ? '+999+' : `+${x.unread}`}
                        </span>
                      )
                    }
                  />
                ))}
              </div>
              <SmallRow
                icon={<span className="material-symbols-outlined text-xl text-c-text-muted group-hover:text-c-accent">list</span>}
                label={list.length === 0 ? '未読はありません(一覧を開く)' : 'すべて見る'}
                muted
                onClick={props.onOpenUnread}
              />
            </div>
          )}
          </>
        )
      }
      case 'search':
        return props.onOpenFavSearch ? <Row icon="manage_search" label="スレ検索" onClick={props.onOpenFavSearch} /> : null
    }
  }

  return (
    // 外枠の幅は 1 回で切り替え、中身(aside)だけを本体の上に重ねて伸び縮みさせる
    // (外枠の幅を少しずつ変えると、右の本体の配置とスレ表示の測り直しが 1 コマごとに走ってカクつく)
    <div className="relative flex-shrink-0" style={{ width: props.collapsed ? COLLAPSED : width }}>
    <aside
      data-neighbor={props.neighbor ?? 'list'}
      className={`absolute inset-y-0 left-0 overflow-hidden bg-panel-sidebar ${resizing ? '' : 'transition-[width] duration-200 ease-out'} ${
        peek ? 'z-40 shadow-xl' : 'z-30'
      }`}
      // --sb-w: いま見えている幅。選んでいる行の印(NavNotch)を、右の境界線の位置まで伸ばすのに使う
      style={{ width: collapsed ? COLLAPSED : width, ['--sb-w' as string]: `${collapsed ? COLLAPSED : width}px` }}
      onMouseEnter={() => {
        if (!props.collapsed) return
        clearTimeout(peekTimer.current)
        peekTimer.current = setTimeout(() => setPeek(true), PEEK_DELAY_MS)
      }}
      onMouseLeave={() => {
        clearTimeout(peekTimer.current)
        setPeek(false)
      }}
    >
      <span className="absolute right-0 top-0 bottom-0 w-px bg-c-border pointer-events-none" />
      {/* 右端をつかんで幅を変える(広げているときだけ) */}
      {!props.collapsed && (
        <div
          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-c-accent/30 transition-colors z-20"
          onMouseDown={onResizeStart}
          title="ドラッグで幅を変える"
        />
      )}
      <div className="h-full flex flex-col" style={{ width }}>
        {/* 一番上の行。サイドバーをしまう・広げるボタンとアプリ名(アドレスバーの帯の下) */}
        {/* スマホ: スレ一覧・スレ表示のヘッダー(72px)と同じ高さにそろえる */}
        <div className={`${isMobile ? 'h-[72px]' : 'h-10'} flex-shrink-0 flex items-center select-none`}>
          <span className="w-[64px] flex-shrink-0 flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                // 一時的に開いているときに押したら、開いたままにする
                setPeek(false)
                props.onToggleCollapsed()
              }}
              className="p-1.5 text-c-text-muted hover:text-c-text-strong rounded-lg"
              title={collapsed ? 'サイドバーを広げる' : 'サイドバーをしまう'}
            >
              <span className="material-symbols-outlined text-xl">{collapsed ? 'left_panel_open' : 'left_panel_close'}</span>
            </button>
          </span>
          <span className="text-base font-bold text-c-text-strong">OBB</span>
        </div>

        {/* お気に入りや履歴が増えて入りきらないときはスクロールする。スクロールバーは出さず(アイコンがずれるので)、
            上や下に続きがあるときは、その端をぼかして分かるようにする */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        {more.up && <div className="absolute top-0 inset-x-0 h-6 z-10 pointer-events-none" style={{ background: 'linear-gradient(var(--c-shadow-fade), transparent)' }} />}
        {more.down && <div className="absolute bottom-0 inset-x-0 h-6 z-10 pointer-events-none" style={{ background: 'linear-gradient(transparent, var(--c-shadow-fade))' }} />}
        <nav ref={navRef} onScroll={updateMore} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar">
          {shownKeys.map((k) => (
            <Fragment key={k}>{itemNode(k)}</Fragment>
          ))}
        </nav>
        </div>

        <div className="py-1 border-t border-c-border">
          {menu && <FloatingMenu pos={menu.pos} items={menu.items} onClose={() => setMenu(undefined)} />}
          {/* 下に固定した項目(お気に入り板が増えてスクロールしても隠れない) */}
          {pinnedKeys.map((k) => (
            <Fragment key={k}>{itemNode(k)}</Fragment>
          ))}
          <Row icon="notifications" label="通知" active={props.notificationsActive} badge={props.notificationsUnread} onClick={props.onOpenNotifications} />
          <Row icon="settings" label="設定" onClick={props.onOpenSettings} />
        </div>
      </div>
    </aside>
    </div>
  )
}
