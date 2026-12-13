// 設定画面の各分類で使う型と部品。

import type { BackupExtras } from '../../utils/backup'
import { useRef, createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { normalizeForSearch } from '../../utils/postBody'
import type { Board, LoginResult, SiteConfig } from '@bbs-browser/connectors'
import type { AccountRecord } from '@bbs-browser/logstore'
import { LIST_TABS, type ListTabKey, type AppSettings, type BoardMeta, type UpdateSetting } from '../../ui/settings'
import { isMobile } from '../../utils/platform'
import { ChipDock } from './ChipDock'
import { ListEditor, SamplePosts, TextSetting } from '../SettingParts'
import { INPUT } from '../DialogParts'
import { backgroundImageUrl, backgroundKeyOf, importBackgroundImage } from '../../host/backgroundImage'
import { pickOpenPath } from '../../host/dialog'
import type { BoardFolder } from '@bbs-browser/logstore'
import type { FolderOp } from '../../utils/folders'

export interface SettingsProps {
  settings: AppSettings
  update: UpdateSetting
  favorites: Board[]
  /** 自分で作った板のフォルダと、その操作(作る・名前を変える・消す・並べ替える・板を入れる/出す) */
  folders: BoardFolder[]
  /** 並べて渡したものは順に書く(入れてから並べ替える、など) */
  onFolderOp: (o: FolderOp | FolderOp[]) => void
  sites: SiteConfig[]
  onAddFavoriteUrl: (url: string) => Promise<void>
  onRemoveFavorite: (url: string) => void
  onReorderFavorites: (urls: string[]) => void
  onAddSite: (name: string, menuUrl: string) => Promise<void>
  onRemoveSite: (menuUrl: string) => void
  /** BBS メニューの板一覧。refresh なら取り直す(なければ保存してあるものを返す) */
  loadBoards: (site: SiteConfig, refresh: boolean) => Promise<Board[]>
  /** サイトごとの設定の一覧を作る URL(取ってある板一覧・お気に入りのスレ・閲覧履歴の板) */
  loadSiteUrls?: () => Promise<string[]>
  /** on は押した後の状態。省くと今の状態を反転する */
  /** 書き終えたら終わる(続けて並べ替えるときに待つ) */
  onToggleFavorite: (board: Board, on?: boolean) => void | Promise<void>
  /** 板一覧で押した板を開く(設定は閉じる) */
  onOpenBoard: (board: Board) => void
  /** サイトのアカウント(保存してあるもの)と、ログインの状態 */
  accounts: AccountRecord[]
  loginStatus: Map<string, LoginResult>
  /** 保存してログインする */
  onLogin: (a: AccountRecord) => Promise<LoginResult>
  onSaveAccount: (a: AccountRecord) => void
  onDeleteAccount: (connectorId: string, accountId: string) => void
  /** 設定のファイルに一緒に入れる、お気に入り板・お気に入りのスレ・サイト・上げた画像の履歴 */
  onExportExtras?: () => Promise<BackupExtras>
  /** 設定のファイルから読んだお気に入りなどを、今あるものに足す。足した数の言い方を返す */
  onImportExtras?: (extras: BackupExtras) => Promise<string>
  /** ChMate のバックアップ(ZIP)を選んで取り込む。取り込んだ数の言い方(選ばなかったら undefined)。PC 版だけ */
  onImportChmate?: () => Promise<string | undefined>
  /** DB 全体(ログ・設定・NG・履歴)を書き出す。保存先を選ばなかったら false */
  onBackupDb: () => Promise<boolean>
  /** 書き出しておいた DB に入れ替える(アプリを起動し直す) */
  onRestoreDb: () => Promise<boolean>
  /** 古いログを今すぐ消す(設定の日数で)。消したスレの数を返す */
  onPruneLogs: () => Promise<number>
  /** 最初に開く分類 */
  initialTab?: SettingsTab
  /** 自分のウィンドウに出しているとき(PC)。枠いっぱいに描き、動かす・大きさを変えるのは OS に任せる */
  windowed?: boolean
  /** 開いている間に外から分類を変える(seq が変わったら tab にする) */
  requestedTab?: { tab: SettingsTab; seq: number }
  onClose: () => void
}

export type SettingsTab =
  | 'display'
  | 'threads'
  | 'posts'
  | 'write'
  | 'upload'
  | 'refresh'
  | 'notify'
  | 'keys'
  | 'toolbars'
  | 'ng'
  | 'boardlist'
  | 'boards'
  | 'menus'
  | 'accounts'
  | 'backup'
  | 'sync'
  | 'about'

/** 高度な設定を見せるか(設定画面の左下のチェック) */
export const AdvancedContext = createContext(false)

/**
 * スマホの設定(components/mobile/MobileSettings)の中に、この画面の部品(NG・板の一覧・バックアップなど)を埋め込むときの囲い。
 * 高度な設定も出し、Section はふつうに中身まで出す
 */
export function SettingsEmbed(props: { children: ReactNode }) {
  return <AdvancedContext.Provider value={true}>{props.children}</AdvancedContext.Provider>
}

/** 設定の検索の言葉(空なら探していない)。Section は、中の文字に言葉が入っていなければ隠れる */
export const SearchContext = createContext('')

/** 設定のまとまり。advanced なら、高度な設定を見せるときだけ出す */
export function Section({
  title,
  children,
  note,
  advanced,
  desktopOnly,
}: {
  title: string
  children: ReactNode
  note?: string
  advanced?: boolean
  /** PC だけの設定(キー操作・サイドバー・マウスの操作・フォルダなど)。スマホでは出さない */
  desktopOnly?: boolean
}) {
  const showAdvanced = useContext(AdvancedContext)
  const query = useContext(SearchContext)
  const ref = useRef<HTMLElement>(null)
  // 検索中は、題・説明・中の文字(選べる項目の名前など)に言葉が入っている Section だけを出す
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const q = normalizeForSearch(query.trim())
    el.hidden = q !== '' && !normalizeForSearch(el.textContent ?? '').includes(q)
  })
  if (advanced && !showAdvanced) return null
  if (desktopOnly && isMobile) return null
  return (
    <section ref={ref} className={isMobile ? 'mb-10' : 'mb-8'}>
      {/* 見出しは差し色で(説明の薄い字と見分けがつくように) */}
      <h3 className={`${isMobile ? 'text-[15px] mb-1.5' : 'text-sm mb-1'} font-bold text-c-accent tracking-wide flex items-center gap-2`}>
        {title}
        {advanced && <span className="text-[10px] font-normal px-1.5 rounded border border-c-border text-c-text-muted">高度</span>}
      </h3>
      {note && <p className={`${isMobile ? 'text-[13px] leading-relaxed mb-3' : 'text-xs mb-2'} text-c-text-muted`}>{note}</p>}
      <div className="mt-2">{children}</div>
    </section>
  )
}

/** 見本のレス(表示・レス表示の分類の上)。検索の結果では出さない */
export function StickySample({ settings }: { settings: AppSettings }) {
  const query = useContext(SearchContext)
  const [hidden, setHidden] = useState(sampleHidden)
  if (query.trim() !== '') return null
  if (hidden)
    return (
      <button
        type="button"
        onClick={() => setHidden((sampleHidden = false))}
        className="mb-4 text-xs text-c-text-muted hover:text-c-accent underline"
      >
        見本のレスを出す
      </button>
    )
  return (
    // 入れ物の上の余白(20px)まで地で覆い、スクロールした設定が見本の上に透けないようにする
    <div className="sticky z-10 -mx-1 px-1 pb-1 bg-c-surface -top-5 -mt-5 pt-5">
      <SamplePosts settings={settings} compact title="見本(変えるとすぐ映ります)" onHide={() => setHidden((sampleHidden = true))} />
    </div>
  )
}

/** 見本を隠したか(設定画面を開き直しても覚えておく。アプリを起動し直したら出す) */
let sampleHidden = false

/** 1 つを選ぶ。いつもドロップダウン(選んでいるものがひと目で分かり、選択肢が増えても行が増えない) */
export function Choice<T extends string | number>(props: {
  value: T
  options: { key: T; name: string }[]
  onChange: (v: T) => void
}) {
  const i = props.options.findIndex((o) => o.key === props.value)
  return (
    <select
      value={i < 0 ? '' : String(i)}
      onChange={(e) => props.onChange(props.options[Number(e.target.value)].key)}
      className={`${INPUT} w-full max-w-md`}
    >
      {i < 0 && <option value="">選んでいません</option>}
      {props.options.map((o, n) => (
        <option key={String(o.key)} value={String(n)}>
          {o.name}
        </option>
      ))}
    </select>
  )
}

/**
 * 出すものを選んで並べる(スレ一覧のタブ・レスとスレの操作バー)。箱に入っているものが出て、左から順に並ぶ。
 * 部品をつかんで箱に入れる・箱の中で動かす・外へ出して外す(押すとメニューでも動かせる。ChipDock)
 */
export function OrderEditor<K extends string>(props: {
  all: { key: K; name: string; icon: string; note?: string }[]
  value: K[]
  onChange: (v: K[]) => void
  /** 出していないものの見出し */
  restTitle?: string
  /** これより少なくは外せない */
  minShown?: number
  /** 箱の名前 */
  dockLabel?: string
  /** 箱の中はアイコンだけ(実際の操作バーと同じ幅) */
  iconOnly?: boolean
  /** 実際の見た目の見本の中に描く(ChipDock の mock) */
  mock?: { kind: 'screen' | 'card'; content: string }
}) {
  const shown = props.value.filter((k) => props.all.some((t) => t.key === k))
  const item = (k: K) => {
    const d = props.all.find((t) => t.key === k)!
    return { id: k, name: d.name, icon: d.icon }
  }
  return (
    <ChipDock
      docks={[{ key: 'shown', label: props.dockLabel ?? '出すもの(左から順)', items: shown.map(item), minItems: props.minShown }]}
      palette={props.all.filter((t) => !shown.includes(t.key)).map((t) => item(t.key))}
      paletteTitle={props.restTitle ?? '出していないもの'}
      iconOnly={props.iconOnly}
      mock={props.mock}
      onPlace={(_, id, index) => {
        const next = [...shown]
        next.splice(Math.min(index, next.length), 0, id as K)
        props.onChange(next)
      }}
      onMove={(_, from, to) => {
        const next = [...shown]
        const [m] = next.splice(from, 1)
        next.splice(to, 0, m)
        props.onChange(next)
      }}
      onRemove={(_, index) => props.onChange(shown.filter((_, i) => i !== index))}
    />
  )
}

/** スレ一覧のタブを選んで並べる */
export function ListTabsEditor(props: { value: ListTabKey[]; onChange: (v: ListTabKey[]) => void }) {
  return <OrderEditor all={LIST_TABS} value={props.value} onChange={props.onChange} restTitle="出していないタブ" />
}

/** 板 1 つぶんの設定を入れ替えた全体。全部空になったら消す */
export function withBoardMeta(all: AppSettings['boardMeta'], url: string, m: BoardMeta): AppSettings['boardMeta'] {
  const next = { ...all }
  if (Object.values(m).some((v) => v !== undefined)) next[url] = m
  else delete next[url]
  return next
}

/**
 * 板 1 つぶんの設定の欄(見せ方・書き込みの既定・名無しの扱い)。ほかの設定と同じく、左に名前・右に入れる所の行で並べる
 * (入れる所は細く、1 つを選ぶものはドロップダウン)。打ち終わると反映・保存し、空にすれば全体の設定に戻る
 */
export function BoardMetaEditor({ board, meta, onChange }: { board: Board; meta: BoardMeta; onChange: (m: BoardMeta) => void }) {
  const row = (label: string, control: ReactNode, note?: string) => (
    <div className="flex items-center gap-4 min-h-9">
      <span className="flex-1 min-w-0 text-sm text-c-text-strong">
        {label}
        {note && <span className="block text-[11px] text-c-text-muted">{note}</span>}
      </span>
      <div className="w-64 flex-shrink-0">{control}</div>
    </div>
  )
  const field = (key: 'alias' | 'icon' | 'defaultName' | 'defaultMail', label: string, placeholder: string, note?: string) =>
    row(label, <TextSetting value={meta[key] ?? ''} placeholder={placeholder} onChange={(v) => onChange({ ...meta, [key]: v || undefined })} className="w-full !py-1 text-sm" />, note)
  const head = (t: string) => <p className="pt-2 text-[11px] font-bold text-c-accent">{t}</p>
  return (
    <div className="px-4 pb-4 pt-1 bg-c-surface2 space-y-1.5">
      {head('見せ方')}
      {field('alias', '別名', board.name, '板名の代わりに出す名前')}
      {field('icon', 'ファビコン', '自動(板のページから探す)', '画像の URL')}
      {head('書き込み')}
      {field('defaultName', '名前欄の既定値', 'ふだんの名前のまま')}
      {field('defaultMail', 'メール欄の既定値', 'ふだんのメールのまま', 'sage にしておきたい板など')}
      {row(
        '名無しの名前',
        <select
          value={meta.omitNoname === undefined ? 'global' : meta.omitNoname ? 'omit' : 'keep'}
          onChange={(e) => onChange({ ...meta, omitNoname: e.target.value === 'global' ? undefined : e.target.value === 'omit' })}
          className={`${INPUT} w-full !py-1 text-sm`}
        >
          <option value="global">全体の設定に合わせる</option>
          <option value="omit">省く</option>
          <option value="keep">省かない</option>
        </select>,
      )}
      {head('背景画像')}
      <div className="flex items-center gap-3">
        <div
          className="w-16 h-12 flex-shrink-0 rounded border border-c-border bg-c-surface bg-cover bg-center"
          style={meta.bgImage && meta.bgImage !== 'none' ? { backgroundImage: `url("${backgroundImageUrl(meta.bgImage)}")` } : undefined}
        />
        <div className="flex-1 min-w-0 text-sm">
          <p className="text-c-text-strong">{meta.bgImage === 'none' ? 'この板では出さない' : meta.bgImage ? 'この板だけの画像' : '全体の設定に合わせる'}</p>
          <div className="flex flex-wrap gap-x-3">
            <button
              type="button"
              className="text-c-accent hover:underline"
              onClick={async () => {
                const file = await pickOpenPath('画像', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'])
                if (file) onChange({ ...meta, bgImage: await importBackgroundImage(file, backgroundKeyOf(board.url)) })
              }}
            >
              {meta.bgImage && meta.bgImage !== 'none' ? '変える' : '画像を選ぶ'}
            </button>
            {meta.bgImage !== 'none' && <button type="button" className="text-c-text-muted hover:underline" onClick={() => onChange({ ...meta, bgImage: 'none' })}>この板では出さない</button>}
            {meta.bgImage && <button type="button" className="text-c-text-muted hover:underline" onClick={() => onChange({ ...meta, bgImage: undefined, bgAlpha: undefined, bgListAlpha: undefined, bgOnList: undefined })}>全体に合わせる</button>}
          </div>
          <p className="text-[10px] text-c-text-muted mt-0.5">透け具合とスレ一覧に出すかは、その板を開いて 表示スタイル の「この板の背景画像」で</p>
        </div>
      </div>
      <div>
        {head('名無しとみなす名前')}
        <span className="block text-[11px] text-c-text-muted mb-1">板の既定の名前のほかに(名前を変えた名無し・ワッチョイの頭など)</span>
        <ListEditor noun="名無しとみなす名前" items={meta.nonames ?? []} onChange={(v) => onChange({ ...meta, nonames: v.length ? v : undefined })} placeholder="例: 風吹けば名無し" />
      </div>
    </div>
  )
}
