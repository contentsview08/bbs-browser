import { useEffect, useRef, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { OpenRow, Toggle } from '../SettingParts'
import { broadcast, onBroadcast } from '../../host/crossWindow'
import { PROBE_REQUEST, PROBE_RESULT, type measureMainWindow } from '../../utils/displayProbe'
import { BTN_PRIMARY } from '../DialogParts'
import LicensesDialog from '../LicensesDialog'
import { getVersion } from '@tauri-apps/api/app'
import { getDataPaths, type DataPaths } from '../../host/logStore'
import { canCheckUpdate, compareVersions, fetchLatestRelease, installUpdate, type ReleaseInfo, canSelfUpdate } from '../../host/update'
import { VideoPlaybackHelp } from '../MediaFailed'
import { canPlayVideo } from '../../utils/videoSupport'
import { type SettingsProps, Section } from './common'

/** 運営要望板(この製品の掲示板)。要望・不具合はここか GitHub の Issues へ */
export const OPERATION_BOARD_URL = 'https://red-edge.net/boards/operation01/'

export function AboutTab({ settings: s, update }: Pick<SettingsProps, 'settings' | 'update'>) {
  // 版はインストーラーの版(apps/desktop/package.json。tauri.conf.json がそこを読む)
  const [version, setVersion] = useState<string>()
  const [selfUpdate, setSelfUpdate] = useState<boolean>()
  const [paths, setPaths] = useState<DataPaths>()
  const [licensesOpen, setLicensesOpen] = useState(false)
  useEffect(() => {
    void getVersion().then(setVersion, () => setVersion(undefined))
    void canSelfUpdate().then(setSelfUpdate, () => setSelfUpdate(false))
    void getDataPaths().then(setPaths, () => setPaths(undefined))
  }, [])
  return (
    <>
      <Section title={`OBB ${version ?? ''}`}>
        <p className="text-sm text-c-text-body leading-relaxed">
          掲示板を読む専用ブラウザです。組み込みのコネクタで 2ch 互換(5ch・eddibb・bbspink など)・したらば・まちBBS・ふたば・hono-bbs を読めます。
        </p>
        <p className="text-xs text-c-text-muted mt-1 select-none">版 {version ?? ''}</p>
      </Section>
      {canCheckUpdate && <UpdateSection version={version} selfUpdate={selfUpdate} autoUpdate={s.autoUpdate} onAutoUpdate={(v) => update('autoUpdate', v)} />}
      {canCheckUpdate && !canPlayVideo('video.mp4') && (
        <Section title="動画の再生">
          <VideoPlaybackHelp />
        </Section>
      )}
      <Section title="商標">
        <p className="text-xs text-c-text-muted leading-relaxed">5ちゃんねる・エッヂ・ふたば・したらば・まちBBS、imgur・imgbb・catbox・imgbox は各サービスの商標で、OBB はどのサービスとも提携・承認の関係にありません。OBB は個人が作っている無料のアプリです。</p>
      </Section>
      <Section title="掲示板" note="要望や不具合は、運営要望板か GitHub の Issues へ">
        <OpenRow label="運営要望板を開く" value="red-edge.net" onOpen={() => void broadcast('open-in-app', OPERATION_BOARD_URL)} />
      </Section>
      <Section title="ライセンス" note="このアプリに入っているオープンソースのソフトウェアと、そのライセンスを見られます">
        <OpenRow label="使っているソフトウェア" onOpen={() => setLicensesOpen(true)} />
        {licensesOpen && <LicensesDialog onClose={() => setLicensesOpen(false)} />}
      </Section>
      <Section desktopOnly title="データの保存場所" note={paths?.portable ? 'ZIP 版: 展開したフォルダの data に置きます。フォルダごと消せばまっさらになり、別の場所に展開すれば別のデータになります' : undefined}>
        <p className="text-sm font-mono text-c-text-body break-all">{paths?.db ?? '%APPDATA%\\io.github.contentsview08.obb\\bbs-browser.db'}</p>
        <p className="text-xs text-c-text-muted mt-1">ログ・既読位置・設定はすべてこのファイルに入っています</p>
        <p className="text-sm font-mono text-c-text-body break-all mt-3">{paths?.backups ?? '%APPDATA%\\io.github.contentsview08.obb\\backups\\'}</p>
        <p className="text-xs text-c-text-muted mt-1">
          DB の形が変わる版に上げたとき、上げる前の DB の写しを自動で置きます(新しいものから 3 つ)。困ったときは、設定 → バックアップ の「バックアップから戻す」で、ここのファイルを選んで戻せます
        </p>
      </Section>
      <DisplayCheck />
    </>
  )
}

/** 表示の確かめの見本(指定の仕方を変えた文字・アイコン)。指定の大きさと、実際に描かれた大きさを並べる */
const DISPLAY_SAMPLES: { label: string; className: string; want: string; icon?: boolean }[] = [
  { label: 'px で 15px(左のメニューの大項目)', className: 'text-[15px] font-semibold', want: '15px' },
  { label: 'px で 13px(履歴のスレタイ)', className: 'text-[13px]', want: '13px' },
  { label: '基準の 0.875 倍(左のメニューの板名・text-sm)', className: 'text-sm', want: '基準×0.875' },
  { label: '基準の大きさ(text-base)', className: 'text-base', want: '基準' },
  { label: 'アイコン 24px(text-2xl)', className: 'material-symbols-outlined text-2xl', want: '24px', icon: true },
]

/**
 * 表示の確かめ(このアプリについての一番下)。Linux の WebKitGTK などで、余白・文字・アイコンの大きさが Windows と違って見えるときに、
 * どの指定がずれるのかを見るためのもの。画面の拡大率・基準の文字の大きさ・WebView を出し、見本ごとに実際に描かれた字の大きさと高さを測って並べる
 */
function DisplayCheck() {
  const [open, setOpen] = useState(false)
  const refs = useRef<(HTMLSpanElement | null)[]>([])
  const [measured, setMeasured] = useState<{ size: string; height: number; family: string }[]>([])
  useEffect(() => {
    if (!open) return
    // 書体を読み終えてから測る(読み込み前の代わりの書体で測らないように)
    void document.fonts.ready.then(() =>
      setMeasured(
        refs.current.map((el) => {
          if (!el) return { size: '-', height: 0, family: '-' }
          const cs = getComputedStyle(el)
          return { size: cs.fontSize, height: Math.round(el.getBoundingClientRect().height * 10) / 10, family: cs.fontFamily.split(',')[0] }
        }),
      ),
    )
  }, [open])
  // メインの窓の値(崩れはメインの窓で起きる。この設定の窓は基準の文字の大きさを当てていない)
  const [main, setMain] = useState<ReturnType<typeof measureMainWindow> | null>(null)
  useEffect(() => {
    if (!open) return
    const off = onBroadcast<ReturnType<typeof measureMainWindow>>(PROBE_RESULT, setMain)
    void off.then(() => broadcast(PROBE_REQUEST, {}))
    return () => void off.then((f) => f())
  }, [open])
  const rootSize = typeof document !== 'undefined' ? getComputedStyle(document.documentElement).fontSize : '-'
  const fontLoaded = typeof document !== 'undefined' ? document.fonts.check('16px "Noto Sans JP Variable"') : false
  return (
    <Section title="表示の確かめ" note="余白・文字・アイコンの大きさが崩れて見えるときに、どこがずれているかを調べるためのものです。開いた画面を撮って送ってください">
      {!open ? (
        <button type="button" className={BTN_PRIMARY} onClick={() => setOpen(true)}>
          表示の値を出す
        </button>
      ) : (
        <div className="text-xs text-c-text-body">
          <table className="w-full mb-3 tabular-nums">
            <tbody>
              {[
                ['画面の拡大率(devicePixelRatio)', String(window.devicePixelRatio)],
                ['窓の大きさ(CSS の px)', `${window.innerWidth} × ${window.innerHeight}`],
                ['基準の文字の大きさ(html の font-size)', rootSize],
                ['本文の書体(Noto Sans JP Variable)', fontLoaded ? '読めている' : '読めていない(代わりの書体)'],
                ['WebView', navigator.userAgent],
              ].map(([k, v]) => (
                <tr key={k} className="border-b border-c-border align-top">
                  <td className="py-1 pr-3 text-c-text-muted whitespace-nowrap">{k}</td>
                  <td className="py-1 break-all font-mono">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-col gap-2">
            {DISPLAY_SAMPLES.map((x, i) => (
              <div key={x.label} className="flex items-center gap-3 border-b border-c-border pb-2">
                <span ref={(el) => void (refs.current[i] = el)} className={`${x.className} text-c-text-strong leading-none`}>
                  {x.icon ? 'star' : 'あAa板'}
                </span>
                <span className="flex-1 text-c-text-muted">{x.label}</span>
                <span className="font-mono tabular-nums whitespace-nowrap">
                  指定 {x.want} → 字 {measured[i]?.size ?? '…'}・高さ {measured[i]?.height ?? '…'}px
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-c-text-muted">書体(先頭): {measured[0]?.family ?? '…'}</p>
          <p className="mt-4 mb-1 font-bold text-c-text-strong">メインの窓(実際の画面)</p>
          {!main ? (
            <p className="text-c-text-muted">メインの窓から返事がありません</p>
          ) : (
            <table className="w-full tabular-nums">
              <tbody>
                <tr className="border-b border-c-border">
                  <td className="py-1 pr-3 text-c-text-muted">基準の文字・拡大率・窓</td>
                  <td className="py-1 font-mono">{main.root}・{main.dpr}・{main.size}</td>
                </tr>
                <tr className="border-b border-c-border">
                  <td className="py-1 pr-3 text-c-text-muted">アプリが入れた値・基本の文字の設定・既定の大きさ</td>
                  <td className="py-1 font-mono">{main.inline}・{main.fontPx ?? '-'}・{main.medium}</td>
                </tr>
                {main.rows.map((r) => (
                  <tr key={r.label} className="border-b border-c-border align-top">
                    <td className="py-1 pr-3 text-c-text-muted whitespace-nowrap">{r.label}</td>
                    <td className="py-1 font-mono break-all">
                      {r.size === undefined ? '(画面にない)' : `字 ${r.size}・高さ ${r.height}px・zoom ${r.zoom}・${r.family}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Section>
  )
}

/**
 * 更新(設定 → このアプリについて)。起動時に自動で入れ替えるかの設定と、手で確かめるボタン。
 * ボタンは GitHub の最新のリリースと版を比べ、新しければ自動更新と同じ道(署名を確かめる)で入れ替える。ZIP 版・.deb は入れ替えずにリリースのページを開く
 */
function UpdateSection(props: { version?: string; selfUpdate?: boolean; autoUpdate: boolean; onAutoUpdate: (v: boolean) => void }) {
  const canInstall = props.selfUpdate !== false
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'checking' } | { kind: 'found'; release: ReleaseInfo } | { kind: 'latest'; release: ReleaseInfo; newer: boolean } | { kind: 'error'; message: string } | { kind: 'installing'; percent?: number }>({ kind: 'idle' })
  const check = async () => {
    setState({ kind: 'checking' })
    try {
      const release = await fetchLatestRelease()
      const diff = props.version ? compareVersions(release.version, props.version) : 0
      setState(diff > 0 ? { kind: 'found', release } : { kind: 'latest', release, newer: diff < 0 })
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }
  const install = async (release: ReleaseInfo) => {
    // ZIP 版・.deb にインストーラーを入れると別の場所に入ってしまうので、ページを開いて選んでもらう
    if (!canInstall) return void openUrl(release.url)
    setState({ kind: 'installing' })
    try {
      // 入れ替えるとこのアプリは終わって起動し直すので、終わったあとの表示は要らない
      await installUpdate((p) => setState({ kind: 'installing', percent: p.percent }))
    } catch (e) {
      setState({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }
  const release = state.kind === 'found' || state.kind === 'latest' ? state.release : undefined
  return (
    <Section title="更新" note={canInstall ? 'GitHub の最新のリリースと比べます。新しい版があれば、署名を確かめてから入れ替えて起動し直します' : 'GitHub の最新のリリースと比べます。新しい版があれば、ダウンロードのページを開けます'}>
      {props.selfUpdate === false ? (
        <p className="mb-2 text-sm text-c-text-muted">この入れ方(ZIP 版・.deb)は自動で更新しません。新しい版があれば通知で知らせます</p>
      ) : (
        <Toggle
          checked={props.autoUpdate}
          onChange={props.onAutoUpdate}
          label="自動で更新する"
          note="起動時に新しい版があれば、入れ替えて起動し直します。オフのときは通知で知らせるだけです"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BTN_PRIMARY} onClick={() => void check()} disabled={state.kind === 'checking' || state.kind === 'installing'}>
          {state.kind === 'checking' ? '確かめています…' : '更新を確かめる'}
        </button>
        {state.kind === 'found' && (
          <button type="button" className={BTN_PRIMARY} onClick={() => void install(state.release)}>
            {canInstall ? `${state.release.version} に更新する` : 'ダウンロードのページを開く'}
          </button>
        )}
        {state.kind === 'latest' && <span className="text-sm text-c-text-muted">{state.newer ? `公開中の版(${state.release.version})より新しい版を使っています` : `いまが最新です(${state.release.version})`}</span>}
        {state.kind === 'installing' && <span className="text-sm text-c-text-muted">{`更新を落としています…${state.percent !== undefined ? `${state.percent}%` : ''}`}</span>}
        {state.kind === 'error' && <span className="text-sm" style={{ color: 'var(--c-error)' }}>{state.message}</span>}
      </div>
      {release && (
        <div className="mt-3">
          <p className="text-sm text-c-text-body">
            公開中の最新: {release.version}
            <button type="button" className="ml-2 text-c-link hover:underline" onClick={() => void openUrl(release.url)}>
              リリースのページ
            </button>
          </p>
          {release.notes && <pre className="mt-1 p-3 text-xs text-c-text-body bg-c-surface2 rounded-[var(--card-radius)] whitespace-pre-wrap max-h-48 overflow-y-auto custom-scrollbar">{release.notes}</pre>}
        </div>
      )}
    </Section>
  )
}
