package io.github.contentsview08.obb.data

import org.json.JSONArray
import org.json.JSONObject

/**
 * 板ごとの設定。全体の設定の上に、この板だけ変えたいものを重ねる(PC 版・Web の ui/settings.ts の BoardMeta と同じ項目・同じ JSON)。
 * 決めていないもの(null・空)は全体の設定のまま
 */
data class BoardMeta(
    /** 板名の代わりに出す名前 */
    val alias: String? = null,
    /** 名前欄・メール欄の既定値 */
    val defaultName: String? = null,
    val defaultMail: String? = null,
    /** 名無しの名前を省くか。null なら全体の設定(名無しの名前を省く) */
    val omitNoname: Boolean? = null,
    /** 板の既定の名前のほかに、名無しとみなす名前 */
    /** 名無しとみなす名前(2026-12-13 に外した。スレで一番多い名前で足りる。前の版・同期の値を落とさないよう形だけ残す) */
    val nonames: List<String> = emptyList(),
    /** ファビコンの上書き(画像の URL) */
    val icon: String? = null,
    /** この板だけの背景画像(filesDir/bg のパス。"none" ならこの板では出さない)。透け具合(面の不透明度)・スレ一覧に出すかは null で全体に合わせる。同期しない */
    val bgImage: String? = null,
    val bgAlpha: Float? = null,
    val bgListAlpha: Float? = null,
    val bgOnList: Boolean? = null,
) {
    val isEmpty get() = icon == null && alias == null && defaultName == null && defaultMail == null && omitNoname == null && nonames.isEmpty() && bgImage == null && bgAlpha == null && bgListAlpha == null && bgOnList == null

    /** 同期する項目。名前欄・メール欄の既定値とファビコンは手元に残す */
    fun syncFields(): Map<String, Any?> = buildMap {
        alias?.let { put("alias", it) }
        omitNoname?.let { put("omitNoname", it) }
        if (nonames.isNotEmpty()) put("nonames", nonames)
    }

    /** 許可された項目だけを差し替える。手元だけの項目は残す */
    fun withSyncFields(remote: Map<String, Any?>) = copy(
        alias = (remote["alias"] as? String)?.ifEmpty { null },
        omitNoname = remote["omitNoname"] as? Boolean,
        nonames = (remote["nonames"] as? List<*>).orEmpty().filterIsInstance<String>(),
    )

    fun toJson(): JSONObject = JSONObject().apply {
        alias?.let { put("alias", it) }
        icon?.let { put("icon", it) }
        defaultName?.let { put("defaultName", it) }
        defaultMail?.let { put("defaultMail", it) }
        omitNoname?.let { put("omitNoname", it) }
        if (nonames.isNotEmpty()) put("nonames", JSONArray(nonames))
        bgImage?.let { put("bgImage", it) }
        bgAlpha?.let { put("bgAlpha", it.toDouble()) }
        bgListAlpha?.let { put("bgListAlpha", it.toDouble()) }
        bgOnList?.let { put("bgOnList", it) }
    }

    companion object {
        fun fromJson(o: JSONObject) = BoardMeta(
            o.optString("alias").ifEmpty { null },
            o.optString("defaultName").ifEmpty { null },
            o.optString("defaultMail").ifEmpty { null },
            if (o.has("omitNoname")) o.optBoolean("omitNoname") else null,
            o.optJSONArray("nonames")?.let { a -> List(a.length()) { a.optString(it) }.filter { it.isNotEmpty() } } ?: emptyList(),
            o.optString("icon").ifEmpty { null },
            o.optString("bgImage").ifEmpty { null },
            if (o.has("bgAlpha")) o.optDouble("bgAlpha").toFloat() else null,
            if (o.has("bgListAlpha")) o.optDouble("bgListAlpha").toFloat() else null,
            if (o.has("bgOnList")) o.optBoolean("bgOnList") else null,
        )
    }
}
