// 設定の「レス表示」。

import { Fragment, useEffect, useState } from 'react'
import { isMobile } from '../../utils/platform'
import { POST_DOUBLE_CLICKS, ID_STYLES, ID_POSITIONS, DEFAULT_SETTINGS, LIGHTBOX_CLOSE_CLICKS } from '../../ui/settings'
import { open as openDialog } from '@tauri-apps/plugin-dialog'
import FontSizeSlider, { PostFontSliders, setCssVar } from '../FontSizeSlider'
import { ListEditor, ThumbSample, Toggle, TextSetting } from '../SettingParts'
import { BTN_PRIMARY, ICON_BTN } from '../DialogParts'
import { type SettingsProps, Section, StickySample, Choice } from './common'
import { Segmented } from '../Segmented'
import { previewSavePath, timeVars } from '../../host/saveImage'
import { SAVE_NAME_EXAMPLES, SAVE_NAME_NOTE, SAVE_NAME_SAMPLE, SAVE_NAME_VARS } from '../../utils/saveName'

export function PostsTab({ settings: s, update }: Pick<SettingsProps, 'settings' | 'update'>) {
  return (
    <>
      <StickySample settings={s} />
      {/* 段は 1 つの話題ずつ(開いたとき / 名前と ID / 日時 / 人気のレス / リンクと本文 / ミニマップ)。行の名前は「もの」の名前、説明は 1 行。
          スマホのアプリの設定「スレ表示」と同じ段・同じ順(docs/settings-plan.md)。PC だけの段はその後ろ */}
      <Section title="開いたとき">
        <p className="text-xs text-c-text-muted mb-1.5">開く位置</p>
        <Choice
          value={s.openPosition}
          options={[
            { key: 'unread', name: '前回読んだところ' },
            { key: 'top', name: '先頭' },
            { key: 'bottom', name: '末尾' },
          ]}
          onChange={(v) => update('openPosition', v)}
        />
        <div className="mt-3">
          <Toggle checked={s.showNextCandidatesAtEnd} onChange={(v) => update('showNextCandidatesAtEnd', v)} label="次スレの候補" note="スレが終わったら一番下に出します。「次スレを探す」でも探せます" />
          <Toggle checked={s.showNextUnreadAtEnd} onChange={(v) => update('showNextUnreadAtEnd', v)} label="次の未読スレへのボタン" note="一番下に、いまのスレ一覧で次に未読のあるスレへ" />
        </div>
      </Section>
      <Section title="名前と ID" note="名前の省き方は、板ごとにも変えられます(掲示板ごとの設定)">
        <Toggle checked={s.omitNoname} onChange={(v) => update('omitNoname', v)} label="名無しの名前を省く" note="そのスレで一番多い名前(3 割以上)と、板の既定の名前。後ろのトリップなどは残します" />
        <Toggle checked={s.nameSubtle} onChange={(v) => update('nameSubtle', v)} label="名前欄を薄く" note="日付や ID と同じ色・同じ大きさに" />
        <Toggle checked={s.watchoiShort} onChange={(v) => update('watchoiShort', v)} label="ワッチョイを短く" note="(ワッチョイ 1a2b-3c4d) → (1a2b-3c4d)" />
        <Toggle checked={s.idShort} onChange={(v) => update('idShort', v)} label="ID を短く" note="先頭の 6 文字だけ。数えるのと色は ID 全体で" />
        <p className="text-xs text-c-text-muted mt-3 mb-1.5">ID の見せ方</p>
        <div className="max-w-md">
          <Segmented label="ID の見せ方" value={s.idStyle} options={ID_STYLES} onChange={(v) => update('idStyle', v)} />
        </div>
        <p className="text-[10px] text-c-text-muted mt-1">{ID_STYLES.find((x) => x.key === s.idStyle)?.note}</p>
        <p className="text-xs text-c-text-muted mt-3 mb-1.5">ID の位置</p>
        <div className="max-w-md">
          <Segmented label="ID の位置" value={s.idPosition} options={ID_POSITIONS} onChange={(v) => update('idPosition', v)} />
        </div>
        <p className="text-xs text-c-text-muted mt-3 mb-1.5">アイコンの種(Discord 風・LINE 風・模様の ID)</p>
        <div className="max-w-md">
          <Segmented
            label="アイコンの種"
            value={s.iconFromWatchoi ? 'watchoi' : 'id'}
            options={[
              { key: 'watchoi' as const, name: 'ワッチョイ(あれば)' },
              { key: 'id' as const, name: 'ID' },
            ]}
            onChange={(v) => update('iconFromWatchoi', v === 'watchoi')}
          />
        </div>
        <p className="text-[10px] text-c-text-muted mt-1">ワッチョイは週ごとなので、同じ人が同じアイコンで続きます(ID は日ごと)</p>
        <div className="mt-3">
          <Toggle checked={s.highlightOp} onChange={(v) => update('highlightOp', v)} label="スレ主の印" note=">>1 と同じ ID のレスに「主」(ID のない板では付きません)" />
        </div>
      </Section>
      <Section title="日時" note="元の形は、日時にマウスを乗せると出ます">
        <div className="max-w-md">
          <Segmented
            label="日時の出し方"
            value={s.dateStyle}
            options={[
              { key: 'md_w_hms' as const, name: '11/02(月) 19:01:15' },
              { key: 'md_hm' as const, name: '11/02 19:01' },
              { key: 'full' as const, name: '2026/11/02(月) 19:01:15.032' },
            ]}
            onChange={(v) => update('dateStyle', v)}
          />
        </div>
      </Section>
      <Section title="人気のレス" note="返信が 3 件からのレス。多いほど赤く">
        <Choice
          value={s.heatStyle}
          options={[
            { key: 'left' as const, name: '左の帯' },
            { key: 'right' as const, name: '右の帯' },
            { key: 'text' as const, name: '本文の色' },
          ]}
          onChange={(v) => update('heatStyle', v)}
        />
      </Section>
      <Section title="自分の書き込み" note="自分の書き込みと、自分への返信の帯の側">
        <Choice
          value={s.ownStyle}
          options={[
            { key: 'left' as const, name: '左の帯' },
            { key: 'right' as const, name: '右の帯' },
          ]}
          onChange={(v) => update('ownStyle', v)}
        />
      </Section>
      <Section title="リンクと本文">
        <Toggle checked={s.showLinkPreview} onChange={(v) => update('showLinkPreview', v)} label="リンクのカード" note="画像でも動画でもないリンクに、ページの題・説明・画像を本文の下に(見えたときに取りに行きます)" />
        <Toggle checked={s.openLinksInApp} onChange={(v) => update('openLinksInApp', v)} label="リンクをアプリの中で開く" note="画像ビューアーのように、今の画面の上に重ねたパネルでページを開きます。オフ: OS のブラウザで開く" />
        <Toggle checked={s.urlShorten} onChange={(v) => update('urlShorten', v)} label="URL を短く" note="https:// を外し、長いものは後ろを省きます。画像の URL は「画像」の札に(押すと元の URL)" />
        <Toggle checked={s.tidyBlankLines} onChange={(v) => update('tidyBlankLines', v)} label="空行を整える" note="3 行以上続いた空行を 1 行に。本文の最後の空行は消します" />
      </Section>
      <Section title="ミニマップ">
        <Toggle checked={s.showMinimap} onChange={(v) => update('showMinimap', v)} label="ミニマップ" note="右端に、人気レス・自分のレス・画像の位置と、未読の始まり" />
      </Section>
      <Section desktopOnly title="アンカー(>>1)のポップアップ" note="レス番号と ID は押すと一覧が出ます">
        <Choice
          value={s.anchorPopup}
          options={[
            { key: 'click', name: '押したら出す' },
            { key: 'hover', name: 'マウスを乗せたら出す' },
          ]}
          onChange={(v) => update('anchorPopup', v)}
        />
      </Section>
      <Section desktopOnly title="レスを 1 回押したとき" note="「何もしない」にすると、うっかり押してもアンカーツリーが出ません。ツリーはダブルクリックで出します(下の「ダブルクリックしたとき」がなしなら、アンカーツリーにします)">
        <Choice
          value={s.postClick}
          options={[
            { key: 'tree' as const, name: 'アンカーツリーを出す' },
            { key: 'none' as const, name: '何もしない(ダブルクリックで出す)' },
          ]}
          onChange={(v) => {
            update('postClick', v)
            if (v === 'none' && s.postDoubleClick === 'none') update('postDoubleClick', 'tree')
          }}
        />
      </Section>
      <Section desktopOnly title="レスをダブルクリックしたとき" note="ダブルクリックに操作を割り当てると、1 回押したときのアンカーツリーは少し遅れて出ます(2 回目を待つため)">
        <Choice value={s.postDoubleClick} options={POST_DOUBLE_CLICKS} onChange={(v) => update('postDoubleClick', v)} />
      </Section>
      <Section title="文字の大きさ・余白" note="スレ表示の ︙ の「文字の大きさ・余白」でも、見ながら変えられます。基本の文字の大きさは「表示」にあります">
        <PostFontSliders settings={s} update={update} />
      </Section>
      <Section title="画像とサムネイル" note="本文中の画像 URL(jpg・png・gif・webp)と動画を小さく出します">
        <p className="text-xs text-c-text-muted mb-1.5">サムネイルを読み込む</p>
        <Choice
          value={s.thumbLoad}
          options={[
            { key: 'always' as const, name: 'いつも' },
            // PC は回線の種類が分からず「いつも」と同じになるので、スマホだけ
            ...(isMobile ? [{ key: 'wifi' as const, name: 'Wi-Fi のときだけ' }] : []),
            { key: 'tap' as const, name: '押したら' },
            { key: 'never' as const, name: '出さない' },
          ]}
          onChange={(v) => update('thumbLoad', v)}
        />
        <p className="text-xs text-c-text-muted mt-1">
          読み込まないときは、サムネイルの枠だけを出します。押すと読み込み、もう一度押すと大きく見られます
        </p>
        <div className="mt-4">
        <ThumbSample kind="post" />
        <FontSizeSlider
          label="スレ表示(本文の画像・動画・YouTube)"
          value={s.postThumbSize}
          base={80}
          unset={-1}
          min={48}
          max={240}
          step={4}
          icons={['photo_size_select_small', 'photo_size_select_large']}
          preview={(px) => setCssVar('--post-thumb-size', `${px}px`)}
          onCommit={(px) => update('postThumbSize', px)}
        />
        <div className="mt-3">
          <ThumbSample kind="list" />
        </div>
        <FontSizeSlider
          label="スレ一覧(ふたばのカタログの絵など)"
          value={s.listThumbScale}
          base={1}
          unset={-1}
          min={0.5}
          max={3}
          step={0.25}
          format={(v) => `${v.toFixed(2)} 倍`}
          icons={['photo_size_select_small', 'photo_size_select_large']}
          preview={(v) => setCssVar('--list-thumb-scale', String(v))}
          onCommit={(v) => update('listThumbScale', v)}
        />
        </div>
        <Toggle
          checked={s.blurGross}
          onChange={(v) => update('blurGross', v)}
          label="グロ注意の画像をぼかす"
          note="下の言葉を含む返信が付いたレス(画像を貼った本人がそう書いたレスも)の、サムネイルと画像一覧をぼかします。押せばいつもどおり開けます"
        />
        {s.blurGross && (
          <div className="pl-1 mt-1 mb-3">
            <p className="text-xs text-c-text-muted mb-1.5">目印の言葉</p>
            <ListEditor noun="目印の言葉" items={s.grossWords} onChange={(v) => update('grossWords', v)} placeholder="例: 閲覧注意" />
          </div>
        )}
      </Section>
      <Section desktopOnly title="画像ビューワーを閉じるボタン" note="画像ビューワーの上でこのボタンを押すと閉じます。Esc・背景のクリックでも閉じます">
        <Choice value={s.lightboxCloseClick} options={LIGHTBOX_CLOSE_CLICKS} onChange={(v) => update('lightboxCloseClick', v)} />
      </Section>
      <Section advanced desktopOnly title="画像の保存先" note="画像ビューワーの保存ボタンで、このフォルダの下へ保存します。空のときはダウンロードフォルダです。フォルダとファイル名は、板・スレの名前や日付で分けられます">
        <div className="flex items-center gap-2">
          <TextSetting value={s.imageSaveDir} onChange={(v) => update('imageSaveDir', v)} placeholder="ダウンロードフォルダ" className="flex-1" />
          <button
            type="button"
            className={BTN_PRIMARY}
            onClick={async () => {
              const dir = await openDialog({ directory: true, title: '画像の保存先を選ぶ' })
              if (typeof dir === 'string') update('imageSaveDir', dir)
            }}
          >
            フォルダを選ぶ
          </button>
          {s.imageSaveDir && (
            <button type="button" className={ICON_BTN} title="ダウンロードフォルダに戻す" onClick={() => update('imageSaveDir', '')}>
              <span className="material-symbols-outlined text-base">restart_alt</span>
            </button>
          )}
        </div>
        <div className="mt-3 text-sm text-c-text-body">フォルダとファイル名</div>
        <div className="mt-1 flex items-center gap-2">
          <TextSetting value={s.imageSaveName} onChange={(v) => update('imageSaveName', v)} placeholder={DEFAULT_SETTINGS.imageSaveName} mono className="flex-1" />
          {s.imageSaveName !== DEFAULT_SETTINGS.imageSaveName && (
            <button type="button" className={ICON_BTN} title="元のファイル名に戻す" onClick={() => update('imageSaveName', DEFAULT_SETTINGS.imageSaveName)}>
              <span className="material-symbols-outlined text-base">restart_alt</span>
            </button>
          )}
        </div>
        <SavePathPreview dir={s.imageSaveDir} pattern={s.imageSaveName} />
        <SaveNameHelp onPick={(p) => update('imageSaveName', p)} />
      </Section>
    </>
  )
}

/** 書き方から、見本の画像の保存先を作る(置き換えは Rust の save_name と同じもの) */
function useSavePath(pattern: string): string[] | undefined {
  const [parts, setParts] = useState<string[]>()
  useEffect(() => {
    let live = true
    previewSavePath(pattern, SAVE_NAME_SAMPLE.url, SAVE_NAME_SAMPLE.ext, { ...SAVE_NAME_SAMPLE.vars, ...timeVars() }).then(
      (p) => live && setParts(p),
      () => live && setParts(undefined),
    )
    return () => {
      live = false
    }
  }, [pattern])
  return parts
}

/** 今の書き方で、見本の画像がどこへ保存されるか */
function SavePathPreview(props: { dir: string; pattern: string }) {
  const parts = useSavePath(props.pattern)
  // Windows の区切りで見せる
  const sep = props.dir.includes('\\') || navigator.userAgent.includes('Windows') ? '\\' : '/'
  return (
    <div className="mt-2 text-xs text-c-text-muted">
      見本(エッヂの「なんでも実況E」の 12 番の abc123.jpg):
      <div className="mt-0.5 font-mono text-c-text-body break-all">{parts ? [props.dir || 'ダウンロード', ...parts].join(sep) : '…'}</div>
    </div>
  )
}

/** 使える変数と例(例を押すとその書き方にする) */
function SaveNameHelp(props: { onPick: (pattern: string) => void }) {
  return (
    <div className="mt-3 text-xs text-c-text-muted leading-relaxed">
      <p>{SAVE_NAME_NOTE}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {SAVE_NAME_VARS.map((v) => (
          <Fragment key={v.name}>
            <dt className="font-mono text-c-text-body">{v.name}</dt>
            <dd>{v.label}</dd>
          </Fragment>
        ))}
      </dl>
      <div className="mt-2">例(押すとその書き方にします)</div>
      <ul className="mt-0.5">
        {SAVE_NAME_EXAMPLES.map((p) => (
          <SaveNameExample key={p} pattern={p} onPick={props.onPick} />
        ))}
      </ul>
    </div>
  )
}

function SaveNameExample(props: { pattern: string; onPick: (pattern: string) => void }) {
  const parts = useSavePath(props.pattern)
  return (
    <li>
      <button type="button" className="font-mono text-c-text-body hover:underline" onClick={() => props.onPick(props.pattern)}>
        {props.pattern}
      </button>
      {parts && <span> → {parts.join('/')}</span>}
    </li>
  )
}
