// 本文を選んでコピー(Ctrl+C・右クリックのコピー)したとき、短く見せた URL(「画像」の札・…で省いた URL)を元の URL に戻して写す。
// 複数のレスをまたいで選んだときは、かかったレスのヘッダーと本文だけを写す(画面の写しをそのまま取ると、空になったりボタンの字が混ざったりする)。
// 短くした所は postBody が data-copy に元の文字を持たせている。選んだ範囲にそれがなければ、ふつうのコピーのまま
const COPY_ATTR = 'data-copy'

const POST_ATTR = 'data-copy-post'

/**
 * 選んだ範囲が 2 つ以上のレスにかかっていれば、かかったレスのヘッダーと本文を順に(空行で区切って)。
 * 画面の写し(ボタン・アイコンの字・畳んだ所)を拾わず、URL も元のまま写す。1 つのレスの中だけなら undefined
 */
function multiPostText(sel: Selection, range: Range): string | undefined {
  const root = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement
  if (!root || root.closest(`[${POST_ATTR}]`)) return undefined
  // 端が触れただけ(1 文字も選んでいない)のレスは数えない。レスの範囲と選んだ範囲の重なりに文字があるものだけ
  const posts = [...root.querySelectorAll<HTMLElement>(`[${POST_ATTR}]`)].filter((el) => {
    if (!sel.containsNode(el, true)) return false
    const r = document.createRange()
    r.selectNodeContents(el)
    if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset)
    if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset)
    return r.toString().trim() !== ''
  })
  if (posts.length < 2) return undefined
  return posts.map((el) => el.getAttribute(POST_ATTR) ?? '').join('\n\n')
}

/** 選んだ範囲を、data-copy を元の文字に置き換えた文字にする。置き換えるものがなければ undefined */
export function selectionTextWithFullUrls(sel: Selection | null, opts: { posts?: boolean } = { posts: true }): string | undefined {
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return undefined
  const range = sel.getRangeAt(0)
  // レスをまたいだときにヘッダーと本文を写すのはコピーだけ(検索・NG・引用には、選んだ文字そのものを渡す)
  const multi = opts.posts ? multiPostText(sel, range) : undefined
  if (multi !== undefined) return multi
  // 札の中だけを選んだとき: その札の元の文字
  const startEl = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement
  const inside = startEl?.closest(`[${COPY_ATTR}]`)
  if (inside) return inside.getAttribute(COPY_ATTR) ?? undefined
  const frag = range.cloneContents()
  const marks = frag.querySelectorAll(`[${COPY_ATTR}]`)
  if (marks.length === 0) return undefined
  for (const el of marks) el.replaceWith(document.createTextNode(el.getAttribute(COPY_ATTR) ?? el.textContent ?? ''))
  // 改行(<br>・段落)を保つため、画面の外に置いて innerText で読む
  // 画面の外や content-visibility: auto のままだと、配置されずに innerText が空や改行なしになることがある。画面の中に透明で置き、中の要素も必ず描かせる
  const box = document.createElement('div')
  box.style.cssText = 'position:fixed;left:0;top:0;width:100vw;opacity:0;pointer-events:none;white-space:pre-wrap;z-index:-1;'
  // 画像・動画・埋め込みは外す(写しを画面に置いた途端に読み込みや再生が始まるため。文字には要らない)
  for (const el of frag.querySelectorAll('img, video, audio, iframe, picture, source, object, embed')) el.remove()
  box.appendChild(frag)
  for (const el of box.querySelectorAll<HTMLElement>('*')) el.style.contentVisibility = 'visible'
  document.body.appendChild(box)
  const text = box.innerText
  box.remove()
  return text
}

/** 文書全体のコピーを見張る(アプリの起動時に 1 回)。返す関数で外す */
export function installCopyFullUrls(): () => void {
  const onCopy = (e: ClipboardEvent) => {
    // 入力欄の中のコピーはそのまま
    const t = e.target as HTMLElement | null
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
    const text = selectionTextWithFullUrls(document.getSelection())
    if (text === undefined || !e.clipboardData) return
    e.clipboardData.setData('text/plain', text)
    e.preventDefault()
  }
  document.addEventListener('copy', onCopy)
  return () => document.removeEventListener('copy', onCopy)
}
