package io.github.contentsview08.obb.data

import io.github.contentsview08.obb.ui.ACCENTS
import io.github.contentsview08.obb.ui.SCHEMES
import io.github.contentsview08.obb.ui.pickablePostStyles
import org.json.JSONObject

// 見た目のおまかせ(クイックセットアップの最初の段。bbs-suite の docs/ai.md)。
// 利用者が言葉で好みを言うと、AI が「変える設定と値」を JSON で返し、ここで確かめてから当てる。
// AI に触らせてよい設定(ITEMS)と選べる値を全部並べて渡し、知らない設定・選べない値・範囲の外は捨てる(手元の小さいモデルが外しても壊さない)。
// 書体は選ぶとファイルを落とすので触らせない

object AiStyle {
    /** AI に触らせる設定 1 つ。values があれば選べる値(キー → 名前)、なければ数(min..max)か真偽 */
    class Item(
        val key: String,
        val label: String,
        val get: (Prefs) -> Any,
        val set: (Prefs, Any) -> Unit,
        val values: ((Prefs) -> List<Pair<String, String>>)? = null,
        val range: ClosedFloatingPointRange<Double>? = null,
        val bool: Boolean = false,
    )

    private fun str(key: String, label: String, values: (Prefs) -> List<Pair<String, String>>, get: (Prefs) -> String, set: (Prefs, String) -> Unit) =
        Item(key, label, get, { p, v -> set(p, v as String) }, values = values)
    private fun bool(key: String, label: String, get: (Prefs) -> Boolean, set: (Prefs, Boolean) -> Unit) =
        Item(key, label, get, { p, v -> set(p, v as Boolean) }, bool = true)
    private fun num(key: String, label: String, range: ClosedFloatingPointRange<Double>, get: (Prefs) -> Double, set: (Prefs, Double) -> Unit) =
        Item(key, label, get, { p, v -> set(p, v as Double) }, range = range)

    val ITEMS: List<Item> = listOf(
        bool("followOsTheme", "スマホのダーク・ライトに合わせる(true なら darkScheme・lightScheme を使い、scheme は使わない)", { it.followOsTheme }, { p, v -> p.followOsTheme = v }),
        str("scheme", "配色(スマホに合わせないとき)", { SCHEMES.filter { it.key != "custom" }.map { it.key to "${it.name}${if (it.dark) "(暗い)" else "(明るい)"}" } }, { it.scheme }, { p, v -> p.scheme = v }),
        str("darkScheme", "暗いときの配色(スマホに合わせるとき)", { SCHEMES.filter { it.dark && it.key != "custom" }.map { it.key to it.name } }, { it.darkScheme }, { p, v -> p.darkScheme = v }),
        str("lightScheme", "明るいときの配色(スマホに合わせるとき)", { SCHEMES.filter { !it.dark && it.key != "custom" }.map { it.key to it.name } }, { it.lightScheme }, { p, v -> p.lightScheme = v }),
        str("accent", "差し色(空ならテーマの色)", { listOf("" to "テーマの色") + ACCENTS.map { it.key to it.name } }, { it.accent }, { p, v -> p.accent = v }),
        str("postStyle", "レスの見た目", { pickablePostStyles(it.postStyle) }, { it.postStyle }, { p, v -> p.postStyle = v }),
        num("fontScale", "基本の文字の大きさ(倍。メニュー・ボタンなど)", 0.8..1.5, { it.fontScale.toDouble() }, { p, v -> p.fontScale = v.toFloat() }),
        num("bodyScale", "レスの本文の文字の大きさ(倍)", 0.8..1.6, { it.bodyScale.toDouble() }, { p, v -> p.bodyScale = v.toFloat() }),
        num("postHeadScale", "レスの頭(名前・日付・ID)の文字の大きさ(倍)", 0.8..1.5, { it.postHeadScale.toDouble() }, { p, v -> p.postHeadScale = v.toFloat() }),
        num("lineHeight", "レスの本文の行間(字の高さの倍)", 1.1..2.2, { it.lineHeight.toDouble() }, { p, v -> p.lineHeight = v.toFloat() }),
        num("postPad", "レスの上下の余白(0〜24。大きいほどゆったり)", 0.0..24.0, { it.postPad.toDouble() }, { p, v -> p.postPad = v.toInt() }),
        num("listFontScale", "スレ一覧の文字の大きさ(倍)", 0.8..1.5, { it.listFontScale.toDouble() }, { p, v -> p.listFontScale = v.toFloat() }),
        str("idStyle", "ID の見せ方", { listOf("none" to "文字だけ", "color" to "2 回以上書いた ID を ID ごとの色に") }, { it.idStyle }, { p, v -> p.idStyle = v }),
        bool("idShort", "ID を短く出す", { it.idShort }, { p, v -> p.idShort = v }),
        str("idPosition", "ID の位置", { listOf("header" to "日時の後ろ", "topRight" to "レスの右上", "bottomRight" to "レスの右下") }, { it.idPosition }, { p, v -> p.idPosition = v }),
        str("dateStyle", "日時の出し方", { listOf("md_w_hms" to "11/02(月) 19:01:15", "md_hm" to "11/02 19:01", "full" to "掲示板が出したまま") }, { it.dateStyle }, { p, v -> p.dateStyle = v }),
        bool("nameSubtle", "名前欄を薄く小さく出す", { it.nameSubtle }, { p, v -> p.nameSubtle = v }),
        bool("omitNoname", "名無しの名前を省く", { it.omitNoname }, { p, v -> p.omitNoname = v }),
        bool("watchoiShort", "ワッチョイを短く出す", { it.watchoiShort }, { p, v -> p.watchoiShort = v }),
        str("heatStyle", "人気のレスの示し方", { listOf("left" to "左の帯", "right" to "右の帯", "text" to "本文の色") }, { it.heatStyle }, { p, v -> p.heatStyle = v }),
        str("ownStyle", "自分の書き込みの帯の側", { listOf("left" to "左", "right" to "右") }, { it.ownStyle }, { p, v -> p.ownStyle = v }),
    )

    private val byKey = ITEMS.associateBy { it.key }

    const val SYSTEM = "あなたは掲示板を読むスマホアプリの見た目を、利用者の好みに合わせて調整します。" +
        "利用者の言葉から、変えるべき設定だけを選び、決められた値の中から値を決めます。答えは JSON だけで返してください。"

    /** 頼む文。いまの値・選べる値と、これまでのやり取り(続けて直すため) */
    fun prompt(p: Prefs, request: String, history: List<Pair<String, String>>): String = buildString {
        appendLine("設定の一覧(キー: 説明 / いまの値 / 選べる値):")
        for (it in ITEMS) {
            val choices = when {
                it.values != null -> it.values.invoke(p).joinToString("、") { (k, n) -> "\"$k\"=$n" }
                it.bool -> "true か false"
                else -> "${it.range!!.start}〜${it.range.endInclusive} の数"
            }
            val cur = it.get(p).let { v -> if (v is String) "\"$v\"" else if (v is Double) "%.2f".format(v) else v.toString() }
            appendLine("- ${it.key}: ${it.label} / いま $cur / $choices")
        }
        if (history.isNotEmpty()) {
            appendLine()
            appendLine("これまでのやり取り:")
            for ((u, a) in history.takeLast(4)) { appendLine("利用者: $u"); appendLine("あなた: $a") }
        }
        appendLine()
        appendLine("利用者の頼み: $request")
        appendLine()
        appendLine("次の形の JSON で答えてください。changes には変える設定だけを入れます(変えないものは入れない)。")
        appendLine("message は、何をどう変えたかを日本語で 1〜2 文。suggestions は、次に試すとよさそうな別の方向の頼みを 3 つ(短い日本語。例: 「もっと明るく」)。")
        append("""{"changes":{"キー":値},"message":"…","suggestions":["…","…","…"]}""")
    }

    data class Change(val key: String, val label: String, val before: Any, val after: Any)
    data class Answer(val changes: List<Change>, val message: String, val suggestions: List<String>)

    /** AI の返事を読み、確かめた変更だけを返す(当てはしない)。読めなければ空 */
    fun parse(p: Prefs, text: String): Answer {
        val json = Regex("\\{[\\s\\S]*\\}").find(text)?.value ?: return Answer(emptyList(), "答えが読めませんでした。言い方を変えてもう一度試してください", emptyList())
        val o = runCatching { JSONObject(json) }.getOrNull() ?: return Answer(emptyList(), "答えが読めませんでした。言い方を変えてもう一度試してください", emptyList())
        val ch = o.optJSONObject("changes") ?: JSONObject()
        val out = ArrayList<Change>()
        for (k in ch.keys()) {
            val item = byKey[k] ?: continue
            val raw = ch.get(k)
            val v: Any = when {
                item.values != null -> raw.toString().takeIf { s -> item.values.invoke(p).any { it.first == s } } ?: continue
                item.bool -> when (raw) { is Boolean -> raw; "true" -> true; "false" -> false; else -> continue }
                else -> (raw as? Number)?.toDouble() ?: raw.toString().toDoubleOrNull() ?: continue
            }.let { if (it is Double) it.coerceIn(item.range!!) else it }
            val before = item.get(p)
            if (before == v || (before is Double && v is Double && kotlin.math.abs(before - v) < 0.005)) continue
            out += Change(k, item.label.substringBefore('('), before, v)
        }
        val sugg = o.optJSONArray("suggestions")?.let { a -> (0 until a.length()).mapNotNull { a.optString(it).trim().takeIf { s -> s.isNotEmpty() } } }.orEmpty().take(3)
        return Answer(out, o.optString("message").trim(), sugg)
    }

    fun apply(p: Prefs, c: Change) = byKey[c.key]?.set?.invoke(p, c.after)
    fun revert(p: Prefs, c: Change) = byKey[c.key]?.set?.invoke(p, c.before)

    /** 値を人に見せる形に */
    fun show(p: Prefs, key: String, v: Any): String {
        val item = byKey[key] ?: return v.toString()
        return when {
            item.values != null -> item.values.invoke(p).firstOrNull { it.first == v }?.second ?: v.toString()
            item.bool -> if (v == true) "オン" else "オフ"
            else -> "%.2f".format(v as Double).trimEnd('0').trimEnd('.')
        }
    }
}
