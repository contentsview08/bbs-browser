// スレ表示のツリー(返信を最初のアンカー先の下に字下げして並べる)の組み立て。
// 画面には触らず、番号の並びとアンカー先だけから決める(テストは test/postTree.test.ts)。
// 決まりは bbs-suite の docs/style-tree.md。Android 版(bbs/PostTree.kt)と同じ結果にすることを packages/conformance/tree.json で確かめる。

/** ツリーの 1 行 */
export interface TreeRow {
  no: number
  /** 字下げの段(深さの上限で止めたもの。根は 0) */
  depth: number
  /** 2 つ目・3 つ目のアンカー先の下に重ねて出す、2 回目以降の出現。子は付けない */
  dup?: boolean
  /** 親のレス番号(根は undefined) */
  parent?: number
  /**
   * 新着のまとまり(freshFrom)の中で、新着の返信先になった前からのレスを薄く出す行(引用元)。子は付けず、既読・順にも数えない。
   * 押すとアンカーと同じポップアップでそのレスを出す。その下に新着の返信が 1 段で並ぶ
   */
  quote?: boolean
}

export interface PostTree {
  /** 画面に並べる順の行(重ねて出す分を含む) */
  rows: TreeRow[]
  /** 1 回目の出現だけの番号の並び(既読・キー操作・ミニマップの順) */
  order: number[]
}

/** 2 回目以降も重ねて出すのは、アンカー先がこの数まで。超えたら荒らし・まとめのアンカーとみなし、最初の親の下だけ */
export const TREE_SHARED_MAX = 3

/**
 * ツリーを組む。nos は番号の順のレス、targetsOf はそのレスのアンカー先(本文に出てくる順。範囲・複数は広げたもの)。
 * - アンカー先が自分より後ろ・自分・スレにない・isGone(NG であぼーん)のものは、ないものとして扱う。残らなければ根
 * - 残ったアンカー先の最初の 1 つを親にし、親の子の中では番号の順
 * - 残ったアンカー先が 2〜TREE_SHARED_MAX 個なら、2 つ目からの親の下にも重ねて出す(dup。子は付けない。あぼーんのレス自身は重ねない)
 * - 字下げは maxDepth で止める(親子の順は保つ)
 * - freshFrom(2 以上)があれば、その番号からのレス(新着)は前からの木に入れず、木の後ろに**新着のまとまり**として並べる。
 *   新着どうしの返信はまとまりの中で木にする。前からのレスへの返信は、その返信先を薄い引用元の行(quote)として出し、その下に 1 段で並べる
 *   (同じ返信先への新着はその 1 つの引用元の下にまとめる。引用元の行は、最初の返信が出てくる位置)。
 *   2 つ目以降のアンカー先が前からのレスなら重ねない(引用元は増やさない)。次に組み直すとき(freshFrom が進む)に本来の位置へ入る
 * 手間はレスとアンカーの数に比例する(親 → 子の表を 1 回で作り、深さ優先で 1 回なめる)
 */
export function buildPostTree(
  nos: readonly number[],
  targetsOf: (no: number) => readonly number[],
  o: { maxDepth: number; isGone?: (no: number) => boolean; freshFrom?: number },
): PostTree {
  const has = new Set(nos)
  const maxDepth = Math.max(0, o.maxDepth)
  const freshFrom = o.freshFrom !== undefined && o.freshFrom > 1 ? o.freshFrom : Infinity
  const kids = new Map<number, { no: number; dup: boolean }[]>()
  const addKid = (parent: number, kid: { no: number; dup: boolean }) => {
    const list = kids.get(parent)
    if (list) list.push(kid)
    else kids.set(parent, [kid])
  }
  const roots: number[] = []
  /** 新着のまとまりの根(そのままのレス番号か、引用元 { quote: 前からのレス番号 })。出てきた順 */
  const freshRoots: (number | { quote: number })[] = []
  /** 引用元 → その下に並べる新着の返信 */
  const quoted = new Map<number, { no: number; dup: boolean }[]>()
  for (const no of nos) {
    const fresh = no >= freshFrom
    const valid: number[] = []
    for (const t of targetsOf(no)) {
      if (t >= no || !has.has(t) || valid.includes(t) || o.isGone?.(t)) continue
      valid.push(t)
    }
    if (valid.length === 0) {
      ;(fresh ? freshRoots : roots).push(no)
      continue
    }
    const first = valid[0]
    if (fresh && first < freshFrom) {
      // 前からのレスへの新着の返信: 引用元の下に(引用元の行は最初の返信の位置に)
      let list = quoted.get(first)
      if (!list) {
        list = []
        quoted.set(first, list)
        freshRoots.push({ quote: first })
      }
      list.push({ no, dup: false })
    } else addKid(first, { no, dup: false })
    // あぼーんのレス自身は重ねて出さない。新着は、アンカー先が新着のものにだけ重ねる
    if (valid.length <= TREE_SHARED_MAX && !o.isGone?.(no)) for (let k = 1; k < valid.length; k++) if (!fresh || valid[k] >= freshFrom) addKid(valid[k], { no, dup: true })
  }
  const rows: TreeRow[] = []
  const order: number[] = []
  // 再帰しない(1000 段の返信の鎖でも、呼び出しの深さを使い切らないように)
  const stack: { no: number; dup: boolean; depth: number; parent?: number }[] = []
  const walk = () => {
    while (stack.length > 0) {
      const cur = stack.pop()!
      const row: TreeRow = { no: cur.no, depth: Math.min(cur.depth, maxDepth) }
      if (cur.parent !== undefined) row.parent = cur.parent
      if (cur.dup) {
        row.dup = true
        rows.push(row)
        continue
      }
      rows.push(row)
      order.push(cur.no)
      const list = kids.get(cur.no)
      // 番号の若い子から出すよう、後ろから積む
      if (list) for (let k = list.length - 1; k >= 0; k--) stack.push({ ...list[k], depth: cur.depth + 1, parent: cur.no })
    }
  }
  for (const root of roots) {
    stack.push({ no: root, dup: false, depth: 0 })
    walk()
  }
  for (const root of freshRoots) {
    if (typeof root === 'number') {
      stack.push({ no: root, dup: false, depth: 0 })
    } else {
      rows.push({ no: root.quote, depth: 0, quote: true })
      const list = quoted.get(root.quote)!
      for (let k = list.length - 1; k >= 0; k--) stack.push({ ...list[k], depth: 1, parent: root.quote })
    }
    walk()
  }
  return { rows, order }
}

/** 新着のまとまりが始まる行の位置(なければ -1)。「ここから未読」の線と、開いたときに送る先に使う */
export function freshRowAt(tree: PostTree, freshFrom: number): number {
  if (freshFrom <= 1) return -1
  return tree.rows.findIndex((r) => r.quote || (!r.dup && r.no >= freshFrom))
}

/**
 * アンカーツリー(レスのポップアップ)の 1 行。ツリー表示の行に、罫線を引くための印を足したもの(スマホ版の bbs/PostTree.kt の TreeRow と同じ)
 */
export interface AnchorTreeRow extends TreeRow {
  /** 親より上の段ごとに、縦線を下まで続けるか(その段にまだ兄弟が残っているか) */
  rails: boolean[]
  /** 同じ親の最後の子か(最後なら └、まだ兄弟がいれば ├) */
  last: boolean
}

/**
 * アンカーツリー: ツリー表示と同じ組み立て(buildPostTree の結果)から、start の 1 回目の出現を含む根の部分木を切り出す
 * (並べ方・重ねて出す分・深さの上限はツリー表示と同じ。別の組み方を持たない)。start がなければ空
 */
export function anchorTreeOf(tree: PostTree, start: number): AnchorTreeRow[] {
  const lines = tree.rows
  const at = lines.findIndex((l) => !l.dup && l.no === start)
  if (at < 0) return []
  // 根(親のない 1 回目の出現)から、次の根の手前まで
  const isRoot = (l: TreeRow) => !l.dup && l.parent === undefined
  let from = at
  while (!isRoot(lines[from])) from--
  let to = from + 1
  while (to < lines.length && !isRoot(lines[to])) to++
  const part = lines.slice(from, to)
  // 後ろから見て、段ごとに「この後に(より浅い行を挟まずに)同じ段の行がまだあるか」を持つ
  const open = new Array<boolean>(Math.max(...part.map((l) => l.depth)) + 2).fill(false)
  const out = new Array<AnchorTreeRow>(part.length)
  for (let i = part.length - 1; i >= 0; i--) {
    const l = part[i]
    const d = l.depth
    out[i] = { ...l, rails: d <= 1 ? [] : Array.from({ length: d - 1 }, (_, k) => open[k + 1]), last: !open[d] }
    open[d] = true
    open.fill(false, d + 1)
  }
  return out
}
