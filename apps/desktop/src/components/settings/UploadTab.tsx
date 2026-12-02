import { TADAUP_DEFAULT_AUTH, UPLOAD_HOSTS, type UploadHost } from '../../host/uploader'
import { useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import { ManagerDialog, TextSetting } from '../SettingParts'
import { ICON_BTN } from '../DialogParts'
import { type SettingsProps, Section, Choice } from './common'

/** 鍵の入力欄。ふだんは伏せて、目のボタンで見られるようにする */
export function SecretInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="flex items-center gap-2">
      <TextSetting type={shown ? 'text' : 'password'} autoComplete="off" value={value} onChange={onChange} placeholder={placeholder} mono className="flex-1" />
      <button type="button" className={ICON_BTN} title={shown ? '伏せる' : '見る'} onClick={() => setShown((v) => !v)}>
        <span className="material-symbols-outlined text-base">{shown ? 'visibility_off' : 'visibility'}</span>
      </button>
    </div>
  )
}

/** 上げ先ごとの登録(Client-ID・API キー・tadaup の鍵)の小画面 */
function UploadHostDialog({ host, settings: s, update, onClose }: Pick<SettingsProps, 'settings' | 'update'> & { host: UploadHost; onClose: () => void }) {
  const def = UPLOAD_HOSTS.find((h) => h.key === host)!
  return (
    <ManagerDialog title={`${def.name}の登録`} onClose={onClose}>
      <div className="space-y-3">
        {host === 'imgur' && (
          <>
            <p className="text-sm text-c-text-body">Client-ID</p>
            <TextSetting value={s.imgurClientId} onChange={(v) => update('imgurClientId', v)} placeholder="api.imgur.com で登録した Client-ID" trim mono className="w-full" />
            <p className="text-xs text-c-text-muted leading-relaxed">
              <button type="button" className="text-c-link hover:underline" onClick={() => void openUrl('https://api.imgur.com/oauth2/addclient')}>
                imgur でアプリを登録し
              </button>
              (Authorization type は「Anonymous usage without user authorization」)、出てきた Client-ID を入れます。上げた画像は、同じ Client-ID で imgur の API から消せます
            </p>
          </>
        )}
        {host === 'imgbb' && (
          <>
            <p className="text-sm text-c-text-body">API キー</p>
            <TextSetting value={s.imgbbApiKey} onChange={(v) => update('imgbbApiKey', v)} placeholder="api.imgbb.com で発行した API キー" trim mono className="w-full" />
            <p className="text-xs text-c-text-muted leading-relaxed">
              <button type="button" className="text-c-link hover:underline" onClick={() => void openUrl('https://api.imgbb.com/')}>
                imgbb でアカウントを作って API キーを発行し
              </button>
              、ここに入れます。キーはこのパソコンの中に保存し、imgbb に送るときだけ使います。消すときは imgbb の削除ページを開きます(API にはありません)
            </p>
          </>
        )}
        {host === 'tadaup' && (
          <>
            <p className="text-sm text-c-text-body">API の鍵(user:password)</p>
            <SecretInput value={s.tadaupAuth} onChange={(v) => update('tadaupAuth', v)} placeholder={`空なら仕様ページの共通の鍵(${TADAUP_DEFAULT_AUTH.split(':')[0]}:…)`} />
            <p className="text-xs text-c-text-muted leading-relaxed">
              ふだんは何も入れなくて使えます。
              <button type="button" className="text-c-link hover:underline" onClick={() => void openUrl('https://tadaup.jp/api/')}>
                ただのうｐろだの API の仕様ページ
              </button>
              で配られている共通の鍵が変わったときに、新しい鍵をここに入れます
            </p>
          </>
        )}
      </div>
    </ManagerDialog>
  )
}

/** 画像のアップロード: 上げ先(どれも API。鍵の要るものは上げ先ごとの小画面で登録)・上げる前の処理 */
export function UploadTab({ settings: s, update }: Pick<SettingsProps, 'settings' | 'update'>) {
  const [editing, setEditing] = useState<UploadHost>()
  const registered = (h: (typeof UPLOAD_HOSTS)[number]) => (h.setting ? s[h.setting].trim() !== '' : false)
  const choose = (key: UploadHost) => {
    update('uploadHost', key)
    // 利用者が自分で選んだ印(版を上げたときに既定へ戻さない)
    update('uploadHostChosen', true)
  }
  return (
    <>
      <Section
        title="上げ先"
        note="書き込み欄の画像ボタン・貼り付け・ドラッグで画像を置き場に上げ、本文に URL を入れます。上げた画像は誰でも見られます。どの置き場も、そのサイトが公開している API だけで上げ、消します。hono-bbs の板はいつもその掲示板の置き場に上げます。Pixhost・imgur・imgbb・ただのうｐろだ は各サービスの商標で、OBB はどのサービスとも提携・承認の関係にありません。"
      >
        <div className="divide-y divide-c-border border border-c-border rounded-[var(--card-radius)]">
          {UPLOAD_HOSTS.map((h) => {
            const on = s.uploadHost === h.key
            return (
              <div key={h.key} className={`flex items-center gap-3 px-3 py-2 ${on ? 'bg-[var(--c-accent-wash)]' : ''}`}>
                <input type="radio" name="uploadHost" checked={on} onChange={() => choose(h.key)} className="accent-[var(--c-accent)]" />
                <button type="button" onClick={() => choose(h.key)} className="flex-1 min-w-0 text-left">
                  <span className={`block text-sm ${on ? 'text-c-accent font-bold' : 'text-c-text-strong'}`}>
                    {h.name}
                    {h.setting && (
                      <span className={`ml-1.5 text-[10px] font-normal ${registered(h) ? 'text-mark-new' : 'text-c-text-muted'}`}>
                        {registered(h) ? `${h.settingName} 登録済み` : `${h.settingName} が要ります`}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-c-text-muted">{h.note}</span>
                </button>
                {(h.setting || h.key === 'tadaup') && (
                  <button type="button" onClick={() => setEditing(h.key)} className="flex items-center gap-0.5 px-2 py-1 text-xs rounded border border-c-border text-c-text-body hover:border-c-accent hover:text-c-accent">
                    {h.setting ? '登録' : '鍵'}
                    <span className="material-symbols-outlined text-base">chevron_right</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <ul className="mt-2 text-[11px] text-c-text-muted leading-relaxed list-disc pl-4 space-y-0.5">
          <li>Pixhost に上げられない動画と 10MB を超える画像は、ただのうｐろだに上げます(上げたときに知らせます)</li>
          <li>成人向けの画像は、上げる前の確かめで「成人向けの画像として上げる」を付けてください(Pixhost・ただのうｐろだ の決まりで分類します)</li>
          <li>Pixhost と imgur に上げた画像は、アップロード履歴やサムネイルの右クリックから置き場ごと消せます。ただのうｐろだ と imgbb は削除ページを開いて消します(ただのうｐろだ は削除パスをコピーしてから開きます)</li>
        </ul>
      </Section>
      <Section advanced title="上げる前に" note="JPEG・PNG・WebP は描き直して、位置情報など(EXIF)をいつも取り除きます。GIF と動画は描き直すとアニメが崩れるので、そのまま上げます">
        <div className="mt-3">
          <p className="text-sm text-c-text-body mb-1.5">大きい画像を縮めて上げる(長い辺)</p>
          <Choice
            value={s.uploadMaxDimension}
            options={[0, 1280, 1920, 2560, 4096].map((n) => ({ key: n, name: n === 0 ? '縮めない' : `${n}px まで` }))}
            onChange={(v) => update('uploadMaxDimension', v)}
          />
          <p className="text-[10px] text-c-text-muted mt-1">
            アップローダーの負担を減らすため、ほどほどの大きさにしてから上げます(JPEG・PNG・WebP)。まとめて貼られても 1 枚ずつ、一度に 10 枚まで上げます
          </p>
        </div>
      </Section>
      {editing && <UploadHostDialog host={editing} settings={s} update={update} onClose={() => setEditing(undefined)} />}
    </>
  )
}
