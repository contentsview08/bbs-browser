import { describe, expect, it } from 'vitest'
import { encodeShiftJisComponent, encodeShiftJisForm, shiftJisByteLength } from '../src/sjis'
import { parseBbsCgiResponse } from '../src/twoch/parse'
import { twoChConnector } from '../src/twoch/connector'
import type { ConnectorContext, HttpResponse, ThreadSummary } from '../src/types'

/** テスト側の復号: Shift_JIS の URL エンコードを戻す(eddist の shift_jis_url_encodeded_body_to_vec と同じ手順) */
function decodeForm(body: string): Record<string, string> {
  const dec = new TextDecoder('shift_jis')
  return Object.fromEntries(
    body.split('&').map((pair) => {
      const [k, v] = pair.split('=')
      const bytes: number[] = []
      for (let i = 0; i < v.length; i++) {
        if (v[i] === '%') {
          bytes.push(parseInt(v.slice(i + 1, i + 3), 16))
          i += 2
        } else bytes.push(v[i] === '+' ? 0x20 : v.charCodeAt(i))
      }
      return [k, dec.decode(new Uint8Array(bytes))]
    }),
  )
}

const sjisBytes = (s: string) => {
  // 応答の HTML は ASCII と、エンコーダーで作った Shift_JIS で組み立てる
  const enc = encodeShiftJisComponent(s)
  const out: number[] = []
  for (let i = 0; i < enc.length; i++) {
    if (enc[i] === '%') {
      out.push(parseInt(enc.slice(i + 1, i + 3), 16))
      i += 2
    } else out.push(enc[i] === '+' ? 0x20 : enc.charCodeAt(i))
  }
  return new Uint8Array(out)
}

// eddist-server/src の応答の文面をそのまま使う
const EDDIST_OK = `<html><!-- 2ch_X:true -->
<head>
    <meta http-equiv="Content-Type" content="text/html; charset=x-sjis">
    <title>書きこみました</title>
</head>
<body>書きこみました</body>
</html>`
const eddistError = (e: string, code: string) => `<html><!-- 2ch_X:error -->
<head>
    <meta http-equiv="Content-Type" content="text/html; charset=x-sjis">
    <meta name="error_code" content="E-${code}">
    <title>ＥＲＲＯＲ</title>
</head>
<body>
    エラー！<br>
    ${e}
</body>
</html>`
const EDDIST_AUTH = eddistError(
  "認証コード'123456'を用いて、以下のURLから認証を行ってください \n https://bbs.eddibb.cc/auth-code",
  'Unauthenticated',
)

describe('Shift_JIS のフォーム', () => {
  it('日本語・記号・空白・改行を往復できる', () => {
    const fields = { FROM: '名無し ◆tripkey', mail: 'sage', MESSAGE: 'テスト①～\n2行目 &<> 半角ｶﾅ 100%' }
    // 改行はブラウザと同じく CR LF で送る
    expect(decodeForm(encodeShiftJisForm(fields))).toEqual({ ...fields, MESSAGE: fields.MESSAGE.replace('\n', '\r\n') })
  })

  it('Shift_JIS にない文字は &#数字; にする', () => {
    expect(decodeForm(encodeShiftJisForm({ MESSAGE: '絵文字😀と𠮷' })).MESSAGE).toBe('絵文字&#128512;と&#134071;')
  })
})

describe('bbs.cgi の応答', () => {
  it('eddist の成功', () => {
    expect(parseBbsCgiResponse(EDDIST_OK)).toEqual({ status: 'ok', message: '書きこみました' })
  })

  it('eddist の認証待ちから、URL とコードを取り出す', () => {
    expect(parseBbsCgiResponse(EDDIST_AUTH)).toMatchObject({
      status: 'auth',
      url: 'https://bbs.eddibb.cc/auth-code',
      code: '123456',
    })
  })

  it('eddist の連投規制は、理由をそのまま返す', () => {
    const r = parseBbsCgiResponse(eddistError('投稿間隔制限により書き込みができません (次の投稿まで12秒待つ必要があります)', 'ResCreationSpanRestriction'))
    expect(r.status).toBe('error')
    expect(r.message).toContain('次の投稿まで12秒')
  })

  it('5ch の書き込み確認', () => {
    expect(parseBbsCgiResponse('<html><!-- 2ch_X:cookie --><head><title>■ 書き込み確認 ■</title></head><body>確認</body></html>').status).toBe('confirm')
  })
})

describe('createPost', () => {
  const thread: ThreadSummary = {
    connectorId: '2ch-compat',
    boardUrl: 'https://bbs.eddibb.cc/liveedge/',
    key: '1792065954',
    title: '',
    postCount: 0,
    order: 0,
  }

  /** 送られたものを記録し、用意した応答を順に返す偽サーバー。setting を渡すと SETTING.TXT の GET にそれを返す(板の文字コードの判定に使う) */
  function fake(responses: { html: string; status?: number; headers?: Record<string, string> }[], setting?: { body: string; contentType?: string }) {
    const sent: { url: string; body: string; headers: Record<string, string> }[] = []
    const ctx: ConnectorContext = {
      decode: (b, e) => new TextDecoder(e).decode(b),
      http: {
        get: async (url): Promise<HttpResponse> => {
          if (setting && url.endsWith('SETTING.TXT')) {
            return { status: 200, headers: setting.contentType ? { 'content-type': setting.contentType } : {}, body: new TextEncoder().encode(setting.body) }
          }
          throw new Error('get は使わない')
        },
        async post(url, body, opts): Promise<HttpResponse> {
          sent.push({ url, body: typeof body === 'string' ? body : new TextDecoder().decode(body), headers: opts?.headers ?? {} })
          const r = responses[sent.length - 1]
          return { status: r.status ?? 200, headers: { 'content-type': 'text/html; charset=x-sjis', ...r.headers }, body: sjisBytes(r.html) }
        },
      },
    }
    return { ctx, sent }
  }

  it('bbs.cgi に板・スレ・名前・メール・本文を Shift_JIS で送り、レス番号を受け取る', async () => {
    const { ctx, sent } = fake([{ html: EDDIST_OK, headers: { 'x-resnum': '18' } }])
    const r = await twoChConnector.createPost!(thread, { name: '', mail: 'sage', body: 'うおおお！！！' }, ctx)
    expect(r).toEqual({ status: 'ok', message: '書きこみました', resNumber: 18 })
    expect(sent[0].url).toBe('https://bbs.eddibb.cc/test/bbs.cgi')
    expect(sent[0].headers.Referer).toBe('https://bbs.eddibb.cc/test/read.cgi/liveedge/1792065954/')
    expect(decodeForm(sent[0].body)).toMatchObject({
      bbs: 'liveedge',
      key: '1792065954',
      FROM: '',
      mail: 'sage',
      MESSAGE: 'うおおお！！！',
      submit: '書き込む',
    })
  })

  it('板の SETTING.TXT が ASCII だけでも、Content-Type の charset=UTF-8 があれば UTF-8 で送る', async () => {
    const t = { ...thread, boardUrl: 'https://utf8-declared.test/board/' }
    const { ctx, sent } = fake([{ html: EDDIST_OK }], { body: 'BBS_TITLE=board\n', contentType: 'text/plain; charset=UTF-8' })
    await twoChConnector.createPost!(t, { name: '', mail: '', body: 'あ' }, ctx)
    expect(sent[0].body).toContain('MESSAGE=%E3%81%82')
  })

  it('板の SETTING.TXT が ASCII だけで宣言もなければ Shift_JIS で送る', async () => {
    const t = { ...thread, boardUrl: 'https://no-hint.test/board/' }
    const { ctx, sent } = fake([{ html: EDDIST_OK }], { body: 'BBS_TITLE=board\n' })
    await twoChConnector.createPost!(t, { name: '', mail: '', body: 'あ' }, ctx)
    expect(sent[0].body).toContain('MESSAGE=%82%A0')
  })

  it('認証待ちはそのまま返す(勝手に送り直さない)', async () => {
    const { ctx, sent } = fake([{ html: EDDIST_AUTH }])
    const r = await twoChConnector.createPost!(thread, { name: '', mail: '', body: 'a' }, ctx)
    expect(r.status).toBe('auth')
    expect(sent).toHaveLength(1)
  })

  it('5ch の書き込み確認は、勝手に送り直さず、承諾したときに送るものを添えて返す', async () => {
    const confirm = `<html><head><title>■ 書き込み確認 ■</title></head><body>
      書き込みに関して様々なログ情報が記録されています。
      <form method=POST action="../test/bbs.cgi?guid=ON">
        <input type=hidden name=subject value="">
        <input type="hidden" value="akari" name="yuki">
        <input TYPE=hidden NAME=MESSAGE VALUE="a">
        <input type=submit value="上記全てを承諾して書き込む" name="submit">
      </form></body></html>`
    const { ctx, sent } = fake([{ html: confirm }, { html: EDDIST_OK }])
    const r = await twoChConnector.createPost!(thread, { name: '', mail: '', body: 'a' }, ctx)
    expect(sent).toHaveLength(1)
    expect(r.status).toBe('confirm')
    if (r.status !== 'confirm') return
    expect(r.message).toContain('ログ情報が記録されています')
    expect(r.confirm.url).toBe('https://bbs.eddibb.cc/test/bbs.cgi?guid=ON')
    expect(r.confirm.fields).toMatchObject({ yuki: 'akari', MESSAGE: 'a', key: '1792065954', submit: '上記全てを承諾して書き込む' })

    const done = await twoChConnector.submitConfirm!(r.confirm, ctx)
    expect(done.status).toBe('ok')
    expect(sent[1].url).toBe('https://bbs.eddibb.cc/test/bbs.cgi?guid=ON')
    expect(decodeForm(sent[1].body)).toMatchObject({ yuki: 'akari', submit: '上記全てを承諾して書き込む' })
    expect(sent[1].headers.Referer).toBe('https://bbs.eddibb.cc/test/read.cgi/liveedge/1792065954/')
  })

  it('目印(2ch_X:cookie)があれば、文面がなくても書き込み確認とみなす', async () => {
    const { ctx } = fake([{ html: '<html><!-- 2ch_X:cookie --><head><title>確認</title></head><body>確認</body></html>' }])
    expect((await twoChConnector.createPost!(thread, { name: '', mail: '', body: 'a' }, ctx)).status).toBe('confirm')
  })

  it('エラーのときもページを返す', async () => {
    const { ctx } = fake([{ html: eddistError('NGワードが含まれています', 'NgWordDetected') }])
    const r = await twoChConnector.createPost!(thread, { name: '', mail: '', body: 'a' }, ctx)
    expect(r.status === 'error' && r.html).toContain('ＥＲＲＯＲ')
  })

  it('板の前に道があれば、その下の bbs.cgi へ板名だけを bbs にして送る', async () => {
    const { ctx, sent } = fake([{ html: EDDIST_OK }])
    await twoChConnector.createPost!({ ...thread, boardUrl: 'https://host.example/bbs/a/', key: '123' }, { name: '', mail: '', body: 'a' }, ctx)
    expect(sent[0].url).toBe('https://host.example/bbs/test/bbs.cgi')
    expect(sent[0].headers.Referer).toBe('https://host.example/bbs/test/read.cgi/a/123/')
    expect(decodeForm(sent[0].body).bbs).toBe('a')
  })

  it('スレ立ても同じ送り先と bbs にする', async () => {
    const { ctx, sent } = fake([{ html: EDDIST_OK }])
    await twoChConnector.createThread!({ connectorId: '2ch-compat', url: 'https://host.example/bbs/a/', name: 'a' }, { title: 't', name: '', mail: '', body: 'a' }, ctx)
    expect(sent[0].url).toBe('https://host.example/bbs/test/bbs.cgi')
    expect(decodeForm(sent[0].body).bbs).toBe('a')
  })

  it('HTTP エラーで本文から理由を読めなければ、番号を伝える', async () => {
    const { ctx } = fake([{ html: '', status: 500 }])
    expect(await twoChConnector.createPost!(thread, { name: '', mail: '', body: 'a' }, ctx)).toMatchObject({ status: 'error', message: 'HTTP 500' })
  })

  it('HTTP エラーでも本文に理由があれば、それを伝える', async () => {
    const { ctx } = fake([{ html: '<html><body>規制中です</body></html>', status: 403 }])
    expect(await twoChConnector.createPost!(thread, { name: '', mail: '', body: 'a' }, ctx)).toMatchObject({ status: 'error', message: '規制中です' })
  })
})

describe('createThread', () => {
  it('bbs.cgi にスレタイと「新規スレッド作成」を送る(key は送らない)', async () => {
    const sent: { body: string; headers: Record<string, string> }[] = []
    const ctx: ConnectorContext = {
      decode: (b, e) => new TextDecoder(e).decode(b),
      http: {
        get: async () => {
          throw new Error('get は使わない')
        },
        async post(_url, body, opts): Promise<HttpResponse> {
          sent.push({ body: typeof body === 'string' ? body : new TextDecoder().decode(body), headers: opts?.headers ?? {} })
          return { status: 200, headers: { 'content-type': 'text/html; charset=x-sjis' }, body: sjisBytes(EDDIST_OK) }
        },
      },
    }
    const board = { connectorId: '2ch-compat', url: 'https://bbs.eddibb.cc/liveedge/', name: 'エッヂ' }
    const r = await twoChConnector.createThread!(board, { title: '【実況】テスト', name: '', mail: '', body: '立てた' }, ctx)
    expect(r.status).toBe('ok')
    const form = decodeForm(sent[0].body)
    expect(form).toMatchObject({ bbs: 'liveedge', subject: '【実況】テスト', MESSAGE: '立てた', submit: '新規スレッド作成' })
    expect(form.key).toBeUndefined()
    expect(sent[0].headers.Referer).toBe('https://bbs.eddibb.cc/liveedge/')
  })
})

describe('shiftJisByteLength: 書き込みのバイト数', () => {
  it('半角は 1、全角は 2、改行は 2、表にない文字は &#数字; の長さ', () => {
    expect(shiftJisByteLength('abc')).toBe(3)
    expect(shiftJisByteLength('あいう')).toBe(6)
    expect(shiftJisByteLength('ｱ')).toBe(1)
    expect(shiftJisByteLength('a\nb')).toBe(4)
    expect(shiftJisByteLength('😀')).toBe('&#128512;'.length)
  })
})

describe('書き込みの確認画面の送り先と項目', async () => {
  const { confirmTarget, confirmFields } = await import('../src/twoch/connector')
  it('同じオリジンの送り先だけ使う。別のオリジンなら元の書き込み先', () => {
    const url = 'https://mi.5ch.io/test/bbs.cgi'
    expect(confirmTarget(url, '/test/bbs.cgi?guid=ON')).toBe('https://mi.5ch.io/test/bbs.cgi?guid=ON')
    expect(confirmTarget(url, 'https://evil.example/test/bbs.cgi')).toBe(url)
    expect(confirmTarget(url, 'http://mi.5ch.io/test/bbs.cgi')).toBe(url)
    expect(confirmTarget(url, undefined)).toBe(url)
  })
  it('板・スレ・本文などは隠し項目で書き換えさせない', () => {
    const f = confirmFields({ bbs: 'a', key: '1', MESSAGE: 'hi', FROM: '', mail: 'sage' }, { bbs: 'b', key: '2', MESSAGE: 'spam', yuki: 'akari', submit: '承諾' })
    expect(f).toEqual({ bbs: 'a', key: '1', MESSAGE: 'hi', FROM: '', mail: 'sage', yuki: 'akari', submit: '承諾' })
    // 元にない subject は隠し項目からも入れない(スレ立てでない書き込みがスレ立てにされない)
    expect(confirmFields({ bbs: 'a' }, { subject: 'x' })).toEqual({ bbs: 'a' })
  })
})

describe('dat のリダイレクト', () => {
  it('同じホスト・同じパスへの移動だけたどる', async () => {
    const { datMovedTo } = await import('../src/twoch/connector')
    const u = 'http://eagle.5ch.net/livejupiter/dat/1.dat'
    expect(datMovedTo(u, 301, 'https://eagle.5ch.net/livejupiter/dat/1.dat')).toBe('https://eagle.5ch.net/livejupiter/dat/1.dat')
    expect(datMovedTo(u, 302, 'https://eagle.5ch.net/livejupiter/dat/1.dat')).toBeUndefined()
    expect(datMovedTo(u, 301, 'https://other.example/livejupiter/dat/1.dat')).toBeUndefined()
    expect(datMovedTo(u, 308, '/livejupiter/kako/1.html')).toBeUndefined()
  })
})

describe('5ch の過去ログの閲覧のページ(kako.5ch.io)を dat の形に', () => {
  it('名前・日付・ID・本文(リンクは文字だけ)を読み、抜けた番号はあぼーんで埋める', async () => {
    const { kakoHtmlToDat } = await import('../src/twoch/parse')
    const html =
      '<html><head><title>テストのスレ</title></head><body>' +
      '<div id="1" data-date="1" class="clear post"><div class="post-header"><span class="postusername"><meta itemprop="name" content="x"><b>名無し</b></span> <span class="post-meta"><time class="date" datetime="x">2019/10/15(火) 00:01:00.985</time> <button type="button" class="uid" disabled="">ID:abc<span class="uid-count"> [2]</span></button></span></div><div class="post-content" itemprop="text"> <a class="image" href="http://jump.5ch.io/?https://i.imgur.com/x.png">https://i.imgur.com/x.png</a> <br> <a href="../test/read.cgi/v/1/3" class="reply_link">&gt;&gt;3</a>名前 </div></div>' +
      '<div id="3" data-date="2" class="clear post"><div class="post-header"><span class="postusername"><a href="mailto:sage"><b>名無し</b></a></span><time class="date">2019/10/15(火) 00:02:00.000</time> <button type="button" class="uid">ID:def</button></div><div class="post-content" itemprop="text">はい</div></div>' +
      '</body></html>'
    expect(kakoHtmlToDat(html)).toBe(
      '名無し<><>2019/10/15(火) 00:01:00.985 ID:abc<>https://i.imgur.com/x.png <br> &gt;&gt;3名前<>テストのスレ\n' +
        'あぼーん<>あぼーん<>あぼーん<>あぼーん<>\n' +
        '名無し<>sage<>2019/10/15(火) 00:02:00.000 ID:def<>はい<>\n',
    )
    expect(kakoHtmlToDat('<html>なにもない</html>')).toBe('')
  })
})
