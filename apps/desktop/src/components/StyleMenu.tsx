// 表示スタイルの画面(︙ の「表示スタイル」): 配色(テーマ・差し色)・スタイル(レスの見た目と、その見た目だけの設定)・文字と余白・細かい表示を、
// 上のタブで切り替える 1 つの画面にまとめる(決まりは bbs-suite の docs/style-tree.md)。
// 変えた結果を後ろのスレで見ながら合わせられるよう、後ろは暗くしない。
// PC は題の帯をつかんで動かせる窓(置き場所は覚える。外を押しても閉じず、× と Esc で閉じる)。
// スマホは下から半分ほどのシート(上にスレが見える。スマホ版の StyleSheet と同じ形・同じ順)

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { isMobile } from '../utils/platform'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBackdropClose } from '../hooks/useDialogClose'
import { useDialogRect } from '../hooks/useDialogRect'
import FontSizeSlider, { SliderDragScope, useSliderDragScope } from './FontSizeSlider'
import { DialogHeader } from './DialogParts'
import { Segmented } from './Segmented'
import { Toggle } from './SettingParts'
import { withBoardMeta } from './settings/common'
import { backgroundImageUrl, backgroundKeyOf, importBackgroundImage } from '../host/backgroundImage'
import { pickOpenPath } from '../host/dialog'
import {
  COLOR_SCHEMES,
  ACCENTS,
  ID_POSITIONS,
  ID_STYLES,
  isDarkScheme,
  mobilePostStyles,
  POST_STYLES,
  QUOTE_STYLES,
  QUOTE_STYLE_POSTS,
  TREE_DEPTH_DEFAULT,
  TREE_DEPTH_MAX,
  TREE_DEPTH_MIN,
  TREE_STYLES,
  effectivePostStyle,
  effectiveScheme,
  pickSchemeNow,
  styleOptionsOf,
  withStyleOption,
  type AppSettings,
  type PostStyle,
  type UpdateSetting,
  effectiveBackground,
  THREAD_ALPHA_VARS,
  LIST_ALPHA_VARS,
  applyCssVar,
  type BoardMeta,
} from '../ui/settings'

const LABEL = isMobile ? 'px-[16px] pt-[10px] pb-[6px] text-[12px] font-bold text-c-text-muted' : 'px-4 pt-3 pb-1.5 text-[11px] font-bold text-c-text-muted tracking-wide'

/** テーマ: 丸い見本(帯・地・文字・差し色を小さく描く)に名前を添える。見本ごとに data-scheme を付けるので、色は配色の CSS そのもの */
function SchemeTiles({ settings, update }: { settings: AppSettings; update: UpdateSetting }) {
  const current = effectiveScheme(settings)
  const rowRef = useRef<HTMLDivElement>(null)
  // スマホ(横に流す並び): 開いたときに、いま使っている配色が見える所から
  useEffect(() => {
    if (!isMobile) return
    rowRef.current?.querySelector<HTMLElement>('[data-on]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [])
  return (
    <div ref={rowRef} className={isMobile ? 'flex gap-[2px] px-[10px] overflow-x-auto no-scrollbar' : 'flex flex-wrap gap-y-1 px-2'}>
      {COLOR_SCHEMES.map((s) => {
        const on = current === s.key
        return (
          <button
            key={s.key}
            type="button"
            data-on={on ? '' : undefined}
            onClick={() => {
              for (const [k, v] of Object.entries(pickSchemeNow(settings, s.key))) update(k as keyof AppSettings, v as never)
            }}
            title={s.name}
            className={`flex-shrink-0 flex flex-col items-center rounded-lg ${isMobile ? 'w-[68px] py-[4px] active:bg-c-surface2' : 'w-[4.25rem] py-1 hover:bg-c-surface2'}`}
          >
            {/* 選んでいる配色は、外に差し色の輪 */}
            <span className="rounded-full p-[3px]" style={{ boxShadow: on ? 'inset 0 0 0 2.5px var(--c-accent)' : undefined }}>
              <span
                data-scheme={s.key}
                className={`relative block rounded-full overflow-hidden ${isMobile ? 'w-[38px] h-[38px]' : 'w-9 h-9'}`}
                style={{ background: 'var(--c-base)', boxShadow: `inset 0 0 0 1px ${s.border}` }}
              >
                <span className="absolute inset-x-0 top-0 h-[30%]" style={{ background: 'var(--c-header-footer)' }} />
                <span className="absolute left-1/2 top-[46%] -translate-x-1/2 w-[45%] h-[10%] rounded-sm" style={{ background: 'var(--c-text-muted)', opacity: 0.7 }} />
                <span className="absolute left-1/2 bottom-[14%] -translate-x-1/2 w-[24%] h-[24%] rounded-full" style={{ background: 'var(--c-accent)' }} />
              </span>
            </span>
            <span className={`mt-0.5 px-0.5 w-full text-center leading-tight line-clamp-2 break-all ${isMobile ? 'text-[10px]' : 'text-[0.6875rem]'} ${on ? 'font-bold text-c-text-strong' : 'text-c-text-muted'}`}>{s.name}</span>
          </button>
        )
      })}
    </div>
  )
}

/** 差し色(スマホのアプリ・hono-bbs の web と同じ 8 色)。左端の「テーマ」はテーマの色に戻す */
export function AccentDots({ settings, update }: { settings: AppSettings; update: UpdateSetting }) {
  const current = effectiveScheme(settings)
  const dark = isDarkScheme(current)
  return (
    <div className={isMobile ? 'flex gap-[6px] px-[12px] overflow-x-auto no-scrollbar' : 'flex flex-wrap gap-1 px-3'}>
      {[{ key: '', name: 'テーマ', color: '' }, ...ACCENTS.map((a) => ({ key: a.key, name: a.name, color: dark ? a.dark : a.light }))].map((a) => {
        const on = settings.accent === a.key
        return (
          <button
            key={a.key || 'theme'}
            type="button"
            onClick={() => update('accent', a.key)}
            title={a.name}
            className={`flex-shrink-0 flex flex-col items-center gap-1 rounded-lg ${isMobile ? 'px-[4px] py-[2px] active:bg-c-surface2' : 'w-11 py-1 hover:bg-c-surface2'}`}
          >
            <span
              data-scheme={a.key ? undefined : current}
              className={`rounded-full ${isMobile ? 'w-[28px] h-[28px]' : 'w-6 h-6'}`}
              style={{ background: a.color || 'var(--c-accent)', border: on ? `${isMobile ? 3 : 2}px solid var(--c-text-strong)` : '1px solid var(--c-border)' }}
            />
            <span className={`text-[10px] leading-none whitespace-nowrap ${on ? 'text-c-text-strong' : 'text-c-text-muted'}`}>{a.name}</span>
          </button>
        )
      })}
    </div>
  )
}

/** レスの見た目: 切り替えボタン(説明は PC だけ、乗せたときに出す) */
export function PostStyleChips({ settings, update }: { settings: AppSettings; update: UpdateSetting }) {
  return (
    <div className={isMobile ? 'px-[16px] py-[4px]' : 'px-4 pb-1'}>
      <Segmented
        label="レスの見た目"
        value={effectivePostStyle(settings)}
        options={(isMobile ? mobilePostStyles(effectivePostStyle(settings)) : POST_STYLES).map((b) => ({ key: b.key, name: postStyleName(b.key), note: b.note }))}
        onChange={(v) => update('postStyle', v)}
      />
    </div>
  )
}

/** 見た目の名前(スマホは括弧の中の説明を省く) */
/** 設定を開いてほしいときの合図(detail はタブ。App が受けて開く) */
export const OPEN_SETTINGS_EVENT = 'obb-open-settings'
/** スキンを選ぶ窓(components/SkinPicker の SkinDialog)を開いてほしいときの合図 */
export const OPEN_SKINS_EVENT = 'obb-open-skins'

export function postStyleName(style: PostStyle): string {
  const name = POST_STYLES.find((p) => p.key === style)?.name ?? ''
  return isMobile ? name.replace(/[(（].*$/, '') : name
}

/** 字下げの深さの上限のスライダー(文字と余白と同じ部品。動かして離したら保存する) */
export function DepthSlider(props: { value: number; onChange: (v: number) => void; fixedSize?: boolean }) {
  return (
    <FontSizeSlider
      label="字下げの深さの上限"
      value={props.value}
      base={TREE_DEPTH_DEFAULT}
      min={TREE_DEPTH_MIN}
      max={TREE_DEPTH_MAX}
      format={(v) => `${v}`}
      icons={['format_indent_decrease', 'format_indent_increase']}
      preview={() => {}}
      onCommit={props.onChange}
      fixedSize={props.fixedSize}
    />
  )
}

/**
 * 選んでいる見た目だけの設定(見出し「〇〇の設定」)。値は見た目ごとに別々に覚える。
 * カード・専ブラ風・まとめ風: ツリー表示・字下げの深さの上限。Discord 風・LINE 風: 返信先の引用・続けて書いたレスをまとめる
 */
export function StyleOptionItems({ settings, update }: { settings: AppSettings; update: UpdateSetting }) {
  const style = effectivePostStyle(settings)
  const o = styleOptionsOf(settings, style)
  const set = <K extends keyof typeof o>(key: K, value: (typeof o)[K]) => update('styleOptions', withStyleOption(settings, style, key, value))
  const pad = isMobile ? 'px-[16px]' : 'px-4'
  return (
    <>
      <p className={LABEL}>{postStyleName(style)}の設定</p>
      {TREE_STYLES.has(style) && (
        <>
          <div className={pad}>
            <Toggle checked={o.tree} onChange={(v) => set('tree', v)} label="ツリー表示" />
          </div>
          {/* 深さはツリーにしているときだけ */}
          {o.tree && <DepthSlider value={o.treeDepth} onChange={(v) => set('treeDepth', v)} />}
        </>
      )}
      {QUOTE_STYLE_POSTS.has(style) && (
        <>
          <ChoiceChips label="返信先の引用" value={o.quote} options={QUOTE_STYLES} onChange={(v) => set('quote', v)} />
          <div className={pad}>
            <Toggle checked={o.groupRuns} onChange={(v) => set('groupRuns', v)} label="続けて書いたレスをまとめる" />
          </div>
        </>
      )}
    </>
  )
}

/** 画面の上のタブ(配色・スタイル・文字と余白・細かい表示)。最後に開いたタブはこの端末に覚える(同期しない) */
export type StyleTab = 'color' | 'style' | 'size' | 'post'
const TAB_KEY = 'bbs:style-dialog-tab'
function loadTab(): StyleTab {
  try {
    const v = localStorage.getItem(TAB_KEY)
    // 前の「スキン」(look)は配色にあたる
    return v === 'style' || v === 'size' || v === 'post' ? v : 'color'
  } catch {
    return 'color'
  }
}
function saveTab(t: StyleTab) {
  try {
    localStorage.setItem(TAB_KEY, t)
  } catch {
    // 覚えられなくても困らない(次は「配色」から開く)
  }
}

/** 1 つを選ぶ項目(スタイル・細かい表示のタブ)。見出しの下に切り替えボタン */
function ChoiceChips<T extends string>(props: { label: string; value: T; options: { key: T; name: string; note?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className={isMobile ? 'px-[16px] py-[8px]' : 'px-4 py-1.5'}>
      <p className={isMobile ? 'text-[15px] text-c-text-strong mb-[6px]' : 'text-sm text-c-text-body mb-1'}>{props.label}</p>
      <Segmented label={props.label} value={props.value} options={props.options} onChange={props.onChange} />
    </div>
  )
}

/** 細かい表示: どの見た目にも効く、設定の「レス表示」の名前と ID・本文・日時の項目(言葉も設定の画面と同じ。設定の画面にも残してある) */
export function PostDisplayItems({ settings: s, update }: { settings: AppSettings; update: UpdateSetting }) {
  return (
    <div className={isMobile ? '' : 'py-1'}>
      <div className={isMobile ? 'px-[16px]' : 'px-4'}>
        <Toggle checked={s.omitNoname} onChange={(v) => update('omitNoname', v)} label="名無しの名前を省く" />
        <Toggle checked={s.nameSubtle} onChange={(v) => update('nameSubtle', v)} label="名前欄を目立たなくする" />
      </div>
      <ChoiceChips label="ID の見せ方" value={s.idStyle} options={ID_STYLES} onChange={(v) => update('idStyle', v)} />
      <div className={isMobile ? 'px-[16px]' : 'px-4'}>
        <Toggle checked={s.idShort} onChange={(v) => update('idShort', v)} label="ID を短く出す" />
      </div>
      <ChoiceChips label="ID の位置" value={s.idPosition} options={ID_POSITIONS} onChange={(v) => update('idPosition', v)} />
      <ChoiceChips
        label="日時の出し方"
        value={s.dateStyle}
        options={[
          { key: 'md_w_hms' as const, name: '11/02(月) 19:01:15' },
          { key: 'md_hm' as const, name: '11/02 19:01' },
          { key: 'full' as const, name: '2026/11/02(月) 19:01:15.032' },
        ]}
        onChange={(v) => update('dateStyle', v)}
      />
      <div className={isMobile ? 'px-[16px]' : 'px-4'}>
        <Toggle checked={s.watchoiShort} onChange={(v) => update('watchoiShort', v)} label="ワッチョイを短く出す" />
        <Toggle checked={s.iconFromWatchoi} onChange={(v) => update('iconFromWatchoi', v)} label="ワッチョイがあるときは、アイコンをワッチョイから作る" />
        <Toggle checked={s.highlightOp} onChange={(v) => update('highlightOp', v)} label="スレ主に「主」の印" />
        <Toggle checked={s.tidyBlankLines} onChange={(v) => update('tidyBlankLines', v)} label="空行を整える" />
        <Toggle checked={s.urlShorten} onChange={(v) => update('urlShorten', v)} label="URL を短く見せる" />
        <Toggle checked={s.showNextCandidatesAtEnd} onChange={(v) => update('showNextCandidatesAtEnd', v)} label="スレの最後に次スレの候補を出す" />
        <Toggle checked={s.showNextUnreadAtEnd} onChange={(v) => update('showNextUnreadAtEnd', v)} label="スレの最後に次の未読スレを出す" />
      </div>
    </div>
  )
}

/**
 * 開いている板の背景画像(表示スタイルの窓の「細かい表示」(スレ表示)と「スタイル」(スレ一覧)の最後)。
 * 画像を選ぶ・この板では出さない・全体に合わせる、透け具合(スレ表示の側か一覧の側。動かしている間は窓が消えて後ろを見ながら合わせられる)、スレ一覧にも出すか
 */
export function BackgroundItems({ settings: s, update, boardUrl, side }: { settings: AppSettings; update: UpdateSetting; boardUrl: string; side: 'thread' | 'list' }) {
  const meta = s.boardMeta[boardUrl] ?? {}
  const set = (m: BoardMeta) => update('boardMeta', withBoardMeta(s.boardMeta, boardUrl, m))
  const eff = effectiveBackground(s, meta)
  const pad = isMobile ? 'px-[16px]' : 'px-4'
  const pick = async () => {
    const file = await pickOpenPath('画像', ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'])
    if (file) set({ ...meta, bgImage: await importBackgroundImage(file, backgroundKeyOf(boardUrl)) })
  }
  const alphaKey = side === 'thread' ? 'bgAlpha' : 'bgListAlpha'
  const globalAlpha = side === 'thread' ? s.panelOpacity : s.backgroundListOpacity
  const vars = side === 'thread' ? THREAD_ALPHA_VARS : LIST_ALPHA_VARS
  const state = meta.bgImage === 'none' ? 'この板では出さない' : meta.bgImage ? 'この板だけの画像' : s.backgroundImage ? '全体の設定に合わせる' : '全体の設定に合わせる(なし)'
  return (
    <>
      <p className={LABEL}>この板の背景画像</p>
      <div className={`${pad} flex items-center gap-3`}>
        <div
          className="w-16 h-12 flex-shrink-0 rounded border border-c-border bg-c-surface2 bg-cover bg-center"
          style={eff.image ? { backgroundImage: `url("${backgroundImageUrl(eff.image)}")` } : undefined}
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-c-text-strong">{state}</p>
          <div className="flex flex-wrap gap-x-3 text-sm">
            <button type="button" className="text-c-accent hover:underline" onClick={() => void pick()}>{meta.bgImage && meta.bgImage !== 'none' ? '変える' : '画像を選ぶ'}</button>
            {meta.bgImage !== 'none' && <button type="button" className="text-c-text-muted hover:underline" onClick={() => set({ ...meta, bgImage: 'none' })}>この板では出さない</button>}
            {meta.bgImage && <button type="button" className="text-c-text-muted hover:underline" onClick={() => set({ ...meta, bgImage: undefined, bgAlpha: undefined, bgListAlpha: undefined, bgOnList: undefined })}>全体に合わせる</button>}
          </div>
        </div>
      </div>
      {eff.image && (side === 'thread' || eff.onList) && (
        <div className={`${pad} pt-1`}>
          <FontSizeSlider
            label="透け具合"
            value={meta[alphaKey] === undefined ? -1 : Math.round((1 - meta[alphaKey]!) * 100)}
            base={Math.round((1 - globalAlpha) * 100)}
            unset={-1}
            min={0}
            max={100}
            step={5}
            icons={['opacity', 'blur_on']}
            format={(v) => `${v}%`}
            preview={(v) => { for (const n of vars) applyCssVar(n, String(1 - v / 100)) }}
            onCommit={(v) => set({ ...meta, [alphaKey]: v < 0 ? undefined : 1 - v / 100 })}
          />
        </div>
      )}
      {eff.image && (
        <div className={pad}>
          <Toggle checked={eff.onList} onChange={(v) => set({ ...meta, bgOnList: v })} label="スレ一覧にも出す" />
        </div>
      )}
    </>
  )
}

/**
 * 表示スタイルの画面。上のタブで 配色(テーマ・差し色)・スタイル(レスの見た目と、その見た目だけの設定)・文字と余白(sliders)・細かい表示 を切り替える。
 * sliders は「文字と余白」の中身(スレ表示ならレスの、スレ一覧なら一覧のスライダー)。
 * from: どこから開いたか。スレ一覧からは、スレ表示だけのタブ(細かい表示)を出さない。
 * PC の窓は、初めはその反対の側に出し、置き場所はそれぞれ覚える
 */
export function StyleDialog(props: {
  settings: AppSettings
  update: UpdateSetting
  sliders: ReactNode
  from: 'list' | 'thread'
  /** 開いている板(「この板の背景画像」に)。なければその段は出さない */
  boardUrl?: string
  /** 開くタブ。入口が決まっているとき(帯の「文字の大きさ・余白」→ 文字と余白)。なければ最後に開いたタブ */
  initialTab?: StyleTab
  onClose: () => void
}) {
  const { settings, update } = props
  const boxRef = useRef<HTMLDivElement>(null)
  // スマホは後ろを覆うシートなので、ほかの窓と同じくフォーカスを中に留める(Android の戻るも data-modal を見て閉じる)。
  // PC は後ろも触れる窓なので留めない(留めると data-modal でスレ表示のキー操作が止まり、↑↓・Tab も窓に取られる)。Esc で閉じるだけ
  useFocusTrap(isMobile ? boxRef : NO_BOX, props.onClose)
  useEscClose(!isMobile, props.onClose)
  // スライダーをつかんでいる間は、つかんでいる行だけを残して画面を見えなくする(後ろの変わり方を見られるように)
  const { active, scope } = useSliderDragScope()
  const thread = props.from === 'thread'
  const tabs: { key: StyleTab; name: string }[] = [
    { key: 'color', name: '配色' },
    { key: 'style', name: 'スタイル' },
    { key: 'size', name: '文字と余白' },
    ...(thread ? [{ key: 'post' as const, name: '細かい表示' }] : []),
  ]
  const [tab, setTab] = useState<StyleTab>(() => props.initialTab ?? loadTab())
  const shown = tabs.some((t) => t.key === tab) ? tab : 'color'
  const tabBar = (
    <div role="tablist" className="flex-shrink-0 flex border-b border-c-border">
      {tabs.map((t) => {
        const on = shown === t.key
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => {
              setTab(t.key)
              saveTab(t.key)
            }}
            className={`flex-1 border-b-2 -mb-px whitespace-nowrap ${isMobile ? 'py-[10px] text-[14px]' : 'py-2 text-sm'} ${on ? 'font-bold text-c-text-strong' : 'border-transparent text-c-text-muted hover:text-c-text-body'}`}
            style={on ? { borderColor: 'var(--c-accent)' } : undefined}
          >
            {t.name}
          </button>
        )
      })}
    </div>
  )
  const body =
    shown === 'color' ? (
      <>
        <p className={LABEL}>配色</p>
        <SchemeTiles settings={settings} update={update} />
        {/* ここには同梱の配色だけ。保存した・取り込んだスキン(見た目まで含むもの)は窓で */}
        <button
          type="button"
          className="mt-1 w-full flex items-center justify-between px-4 py-2 text-sm text-c-accent hover:bg-c-surface2"
          onClick={() => {
            props.onClose()
            window.dispatchEvent(new CustomEvent(OPEN_SKINS_EVENT))
          }}
        >
          <span>ほかのスキンも見る…</span>
          <span className="material-symbols-outlined text-base text-c-text-muted">chevron_right</span>
        </button>
        <p className={LABEL}>差し色</p>
        <AccentDots settings={settings} update={update} />
      </>
    ) : shown === 'style' ? (
      <>
        <p className={LABEL}>レスの見た目</p>
        <PostStyleChips settings={settings} update={update} />
        <StyleOptionItems settings={settings} update={update} />
        {props.from === 'list' && props.boardUrl && <BackgroundItems settings={settings} update={update} boardUrl={props.boardUrl} side="list" />}
      </>
    ) : shown === 'size' ? (
      <div className={isMobile ? 'pt-[4px]' : 'pt-1'}>{props.sliders}</div>
    ) : (
      <>
        <PostDisplayItems settings={settings} update={update} />
        {props.boardUrl && <BackgroundItems settings={settings} update={update} boardUrl={props.boardUrl} side="thread" />}
      </>
    )
  return createPortal(
    <SliderDragScope scope={scope}>
      {isMobile ? (
        <MobileSheet boxRef={boxRef} hidden={active} tabs={tabBar} onClose={props.onClose}>
          {body}
        </MobileSheet>
      ) : (
        <DesktopWindow boxRef={boxRef} hidden={active} from={props.from} tabs={tabBar} onClose={props.onClose}>
          <div className="pb-3">{body}</div>
        </DesktopWindow>
      )}
    </SliderDragScope>,
    document.body,
  )
}

/** useFocusTrap に渡す、何も指さない箱(PC の窓では留めない) */
const NO_BOX: RefObject<HTMLDivElement | null> = { current: null }

/**
 * Esc で閉じる(PC の表示スタイルの窓)。後ろのスレ表示も Esc を使う(ポップアップを閉じるなど)ので、先に受けて止める。
 * 上にダイアログ・画像のビューアーが開いていれば、Esc はそちらのもの
 */
function useEscClose(enabled: boolean, onClose: () => void) {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      if (document.querySelector('[data-modal], [data-lightbox]')) return
      // 後ろの文字を打つ欄(検索欄など)の Esc は、その欄のもの
      if ((e.target as HTMLElement).matches?.('input[type="text"], input[type="search"], input:not([type]), textarea, [contenteditable="true"]')) return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [enabled, onClose])
}

/** PC: 題の帯をつかんで動かせる窓。後ろは暗くせず、後ろの画面もそのまま触れる */
function DesktopWindow(props: { boxRef: RefObject<HTMLDivElement | null>; hidden: boolean; from: 'list' | 'thread'; tabs: ReactNode; onClose: () => void; children: ReactNode }) {
  // スレ一覧は左、スレは右にあることが多いので、変わっていく側が隠れないように反対の側に出す
  const win = useDialogRect(`bbs:style-dialog-rect:${props.from}`, { w: 440, h: 560, minW: 320, minH: 200, place: props.from === 'list' ? 'right' : 'left' })
  const width = Math.min(440, window.innerWidth - 16)
  return (
    <div
      ref={props.boxRef}
      className="fixed z-[9800] flex flex-col bg-c-surface border border-c-border rounded-[var(--card-radius)] shadow-xl overflow-hidden rise-in"
      style={{
        left: Math.max(8, Math.min(win.rect.x, window.innerWidth - width - 8)),
        top: win.rect.y,
        width,
        maxHeight: `calc(100vh - ${win.rect.y}px - 8px)`,
        ...(props.hidden ? { visibility: 'hidden' as const } : {}),
      }}
    >
      {/* 基本の文字を変えても、窓の中の字と大きさは変えない(動かしているスライダーが逃げないように) */}
      <div className="flex-1 min-h-0 flex flex-col" style={{ zoom: 'var(--dialog-zoom, 1)' }}>
        <div className="cursor-move select-none" onMouseDown={win.startMove} title="つかんで動かす">
          <DialogHeader title="表示スタイル" onClose={props.onClose} />
        </div>
        {props.tabs}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">{props.children}</div>
      </div>
    </div>
  )
}

/** スマホ: 下から半分ほどのシート。外(上に見えている画面)を押すか、つまみを下へなぞると閉じる */
function MobileSheet(props: { boxRef: RefObject<HTMLDivElement | null>; hidden: boolean; tabs: ReactNode; onClose: () => void; children: ReactNode }) {
  const backdrop = useBackdropClose(props.onClose)
  // つまみを下へずらした量(px)
  const [drag, setDrag] = useState(0)
  /** つまみを押した所(つかんでいない間は null) */
  const [start, setStart] = useState<number | null>(null)
  const grip = {
    onPointerDown: (e: ReactPointerEvent) => {
      setStart(e.clientY)
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (start !== null) setDrag(Math.max(0, e.clientY - start))
    },
    onPointerUp: () => {
      setStart(null)
      // 3 割より下へずらしていたら閉じる。足りなければ戻す
      const h = props.boxRef.current?.offsetHeight ?? 0
      if (drag > h * 0.3) props.onClose()
      else setDrag(0)
    },
  }
  return (
    <div className="fixed inset-0 z-[9800] flex items-end" {...backdrop}>
      <div
        ref={props.boxRef}
        className="w-full flex flex-col bg-c-surface border-t border-c-border rounded-t-[16px] shadow-[0_-8px_24px_rgba(0,0,0,0.25)] sheet-rise"
        style={{
          // 配色のタブ(テーマ・差し色)とスタイルのタブ(レスの見た目と、その見た目の設定)が最初に収まる高さで、上には画面が半分ほど見えるように
          height: 'min(calc(100dvh - 80px), max(50dvh, 380px))',
          paddingBottom: 'env(safe-area-inset-bottom)',
          transform: drag ? `translateY(${drag}px)` : undefined,
          transition: start === null ? 'transform 150ms' : undefined,
          ...(props.hidden ? { visibility: 'hidden' as const } : {}),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex-shrink-0 h-[22px] flex items-center justify-center touch-none" {...grip}>
          <span className="w-[36px] h-[4px] rounded-full bg-c-text-muted opacity-45" />
        </div>
        {props.tabs}
        <div className="flex-1 min-h-0 overflow-y-auto pb-[12px]" style={{ lineHeight: '21px' }}>
          {props.children}
        </div>
      </div>
    </div>
  )
}
