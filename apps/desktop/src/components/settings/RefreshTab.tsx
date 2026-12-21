import { useState } from 'react'
import { NumberField, Toggle } from '../SettingParts'
import { Choice, type SettingsProps, Section } from './common'
import { formatLiveSpeed, LIVE_REFRESH_CHOICES } from '../../utils/autoScroll'
import LiveSpeedSlider from '../LiveSpeedSlider'
import { AUTO_REFRESH_SECS } from '../../ui/settings'

/** 開いているスレの自動更新の間隔(秒)。スマホ版の選択肢と同じ */
const AUTO_REFRESH_CHOICES = AUTO_REFRESH_SECS.map((n) => ({ key: n, name: n === 0 ? 'しない' : `${n} 秒ごと` }))

export function RefreshTab({ settings: s, update }: Pick<SettingsProps, 'settings' | 'update'>) {
  // 流す速さを動かしている間の値(離すまでは保存しない)
  const [speedPreview, setSpeedPreview] = useState<number>()
  return (
    <>
      <Section title="開いているスレの自動更新" note="実況板など、流れの速いスレ向けです。差分だけを取りに行きます">
        {/* 選択肢にない古い値は、読み込むときに寄せてある(ui/settings.ts の snapAutoRefresh) */}
        <Choice value={s.autoRefreshSec} options={AUTO_REFRESH_CHOICES} onChange={(v) => update('autoRefreshSec', v)} />
      </Section>
      <Section
        title="実況モード"
        note="スレ表示の ︙ から入ります(キー A)。読み残しを流し、届いたレスを下に積みます"
      >
        <div className="flex flex-col gap-3">
          <div>
            <p className="mb-1.5 text-sm text-c-text-body">更新の間隔</p>
            <Choice value={s.liveRefreshSec} options={LIVE_REFRESH_CHOICES.map((n) => ({ key: n, name: `${n} 秒ごと` }))} onChange={(v) => update('liveRefreshSec', v)} />
          </div>
          <div className="max-w-md">
            <p className="mb-1.5 text-sm text-c-text-body">
              流す速さ <span className="ml-1 tabular-nums font-bold text-c-text-strong">{formatLiveSpeed(speedPreview ?? s.liveScrollSpeed)}</span>
            </p>
            <LiveSpeedSlider value={s.liveScrollSpeed} onChange={(v) => update('liveScrollSpeed', v)} onPreview={setSpeedPreview} />
          </div>
        </div>
      </Section>
      <Section
        advanced title="お気に入りのスレの新着"
        note="お気に入りのスレの新着の数を確かめます"
      >
        <NumberField value={s.favCheckMin} min={0} max={1440} unit="分ごと" zeroLabel="しない" presets={[0, 3, 5, 10, 30]} onChange={(v) => update('favCheckMin', v)} />
      </Section>
      <Section
        title="閲覧履歴(既読のスレ)の新着"
        note="閲覧履歴のスレの新着と dat 落ちを確かめます。5 分より短くはできません"
      >
        <NumberField
          value={s.historyCheckMin}
          min={0}
          minNonZero={5}
          max={1440}
          unit="分ごと"
          zeroLabel="しない"
          presets={[0, 5, 10, 30, 60]}
          onChange={(v) => update('historyCheckMin', v)}
        />
      </Section>
      <Section title="新着">
        <Toggle
          checked={s.autoScrollOnNew}
          onChange={(v) => update('autoScrollOnNew', v)}
          label="いちばん下を見ているときは、新着まで自動でスクロールする"
        />
      </Section>
    </>
  )
}
