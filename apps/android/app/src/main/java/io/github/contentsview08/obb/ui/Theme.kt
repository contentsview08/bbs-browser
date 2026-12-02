package io.github.contentsview08.obb.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.dp

/**
 * 配色 1 つ分。値は apps/desktop/src/theme/theme.css と app.css の [data-scheme] と同じ。
 * unread は --c-accent-self(未読・「ここから未読」)
 */
class Scheme(
    val key: String, val name: String, val dark: Boolean,
    val base: Color, val bar: Color, val surface: Color, val surface2: Color, val surface3: Color,
    val border: Color, val borderStrong: Color,
    val textStrong: Color, val textBody: Color, val textMuted: Color,
    val accent: Color, val accentText: Color, val accentWash: Color,
    val unread: Color, val unreadText: Color,
    val link: Color, val posterName: Color, val threadReadTitle: Color,
    val heatWarm: Color, val heatHot: Color, val heatVeryHot: Color,
    /** 自分の配色の細かい色(own・toOwn・mark* など。キーは ui/CustomScheme.kt の EXTRA_COLORS)。Palette は配色の決まりの色より先にこれを見る */
    val extra: Map<String, Color> = emptyMap(),
)

private fun c(hex: Long) = Color(hex or 0xFF000000)
private fun wash(hex: Long, a: Float) = c(hex).copy(alpha = a)

/** 選べる配色(PC 版・Web の COLOR_SCHEMES と同じ並び) */
val SCHEMES = listOf(
    Scheme(
        "indigo", "インディゴ", true,
        c(0x0C0E13), c(0x12151B), c(0x12151B), c(0x191D26), c(0x212633), c(0x242933), c(0x333A47),
        c(0xEEF0F5), c(0xC7CBD6), c(0x656B7A), c(0x7566E6), c(0xF5F3FF), wash(0x7566E6, 0.14f),
        c(0xE0729A), c(0x2B0A17), c(0x57A6FF), c(0x3F9D84), c(0xCFE2FF), c(0xF2B84B), c(0xF2914B), c(0xEF5350),
    ),
    Scheme(
        "amber-teal", "アンバー×ティール", true,
        c(0x14171F), c(0x171B26), c(0x171B26), c(0x1E2433), c(0x262E40), c(0x2A3247), c(0x3A4560),
        c(0xF2ECE2), c(0xD7D2C8), c(0x9A9488), c(0xE0993F), c(0x2B1804), wash(0xE0993F, 0.16f),
        c(0x7C93E8), c(0x0D1430), c(0x5EB8FF), c(0x4A9583), c(0xCFE2FF), c(0xE0993F), c(0xE2506E), c(0xC23B3B),
    ),
    Scheme(
        "soft-dark", "ダーク", true,
        c(0x1B1D22), c(0x202329), c(0x202329), c(0x262A31), c(0x2E333B), c(0x343A44), c(0x434A56),
        c(0xD4D7DD), c(0xB4B9C2), c(0x7D8491), c(0x8B93D9), c(0x15172A), wash(0x8B93D9, 0.14f),
        c(0xD08AA3), c(0x2B0A17), c(0x7FB0E8), c(0x5F9C8A), c(0xA9C4E8), c(0xD9B062), c(0xD9925F), c(0xD96A66),
    ),
    Scheme(
        "discord-dark", "Discord ダーク", true,
        c(0x1A1A1E), c(0x1A1A1E), c(0x202024), c(0x242429), c(0x2C2C30), c(0x29292D), c(0x3B3B41),
        c(0xFBFBFB), c(0xE3E3E6), c(0x81828A), c(0x5865F2), c(0xFFFFFF), wash(0x5865F2, 0.22f),
        c(0xF23F43), c(0xFFFFFF), c(0x4D96EE), c(0xA9BBFF), c(0x81828A), c(0xF0B232), c(0xF57731), c(0xF23F43),
    ),
    Scheme(
        "line-light", "LINE ライト", false,
        c(0xF5F6F8), c(0xFFFFFF), c(0xFFFFFF), c(0xEEF0F3), c(0xE4E7EC), c(0xDFE2E7), c(0xC5CAD3),
        // 薄い字・強調(送るボタン)・未読の札は、コントラスト比を満たすよう少し濃く(未読の札の字は濃い緑)
        c(0x111111), c(0x2B2B2B), c(0x747983), c(0x008C45), c(0xFFFFFF), wash(0x06C755, 0.12f),
        c(0x06C755), c(0x03230F), c(0x2A62C9), c(0x2E8B57), c(0x5B6472), c(0xCC5F00), c(0xD6440F), c(0xCF2A2A),
    ),
    // グレー(2ch Mate のグレーに近い形): 地は白い字がはっきり読める暗めの灰色、上下の帯はそれより明るい灰色、行の間は黒に近い線
    Scheme(
        "gray", "グレー", true,
        c(0x313131), c(0x575757), c(0x313131), c(0x3A3A3A), c(0x434343), c(0x232323), c(0x1A1A1A),
        c(0xF4F4F4), c(0xE2E2E2), c(0xA8A8A8), c(0xDCDCDC), c(0x1C1C1C), wash(0xFFFFFF, 0.10f),
        c(0xFF8FA3), c(0x2A0B12), c(0x9CC8FF), c(0x9FDDB8), c(0xC8D6E8), c(0xF2C14E), c(0xF2914B), c(0xFF6B6B),
    ),
    Scheme(
        "light-gray", "ライト", false,
        c(0xECECEC), c(0xE2E2E3), c(0xF6F6F6), c(0xE4E4E5), c(0xD9D9DB), c(0xD2D2D4), c(0xB4B5B8),
        c(0x222222), c(0x3E3E40), c(0x7E7F83), c(0x4E5A68), c(0xFFFFFF), wash(0x4E5A68, 0.10f),
        c(0xC4473F), c(0xFFFFFF), c(0x2F64A8), c(0x4F7F6D), c(0x3B5576), c(0xCC5F00), c(0xD6440F), c(0xCF2A2A),
    ),
    // 地を原典の Nord より一段暗く、字を一段明るくする。原典のままだと全体が薄く見える
    Scheme(
        "nord", "Nord", true,
        c(0x242933), c(0x2E3440), c(0x2E3440), c(0x3B4252), c(0x434C5E), c(0x3B4252), c(0x4C566A),
        c(0xF5F7FA), c(0xE5E9F0), c(0x9BA6BC), c(0x88C0D0), c(0x1E222A), wash(0x88C0D0, 0.16f),
        c(0xD06C76), c(0xFFFFFF), c(0x8FBCDB), c(0xA3BE8C), c(0xBFD0E3), c(0xEBCB8B), c(0xE0956E), c(0xE06C75),
    ),
    Scheme(
        "contrast", "ハイコントラスト", true,
        c(0x000000), c(0x000000), c(0x0B0B0B), c(0x161616), c(0x222222), c(0x5C5C5C), c(0x8A8A8A),
        c(0xFFFFFF), c(0xFFFFFF), c(0xD0D0D0), c(0xFFD400), c(0x000000), wash(0xFFD400, 0.18f),
        c(0xFF4D6D), c(0x000000), c(0x7CC4FF), c(0x7DFFB3), c(0xE6F0FF), c(0xFFD400), c(0xFF9F1C), c(0xFF4D6D),
    ),
    Scheme(
        "line-dark", "LINE ダーク", true,
        c(0x1B2129), c(0x20262F), c(0x222831), c(0x2A313B), c(0x343C47), c(0x323A45), c(0x434C59),
        c(0xE9EDF2), c(0xD7DDE5), c(0x8A96A6), c(0x06C755), c(0x04210E), wash(0x06C755, 0.14f),
        c(0xFF5B5B), c(0x2A0707), c(0x6FB1FF), c(0x7FD0A0), c(0xAFC0D6), c(0xFFB020), c(0xFF8A3D), c(0xFF5B5B),
    ),
    Scheme(
        "x-dim", "X(Twitter)ディム", true,
        c(0x15202B), c(0x15202B), c(0x192734), c(0x1E2732), c(0x273340), c(0x38444D), c(0x4A5864),
        c(0xF7F9F9), c(0xE1E6EA), c(0x8B98A5), c(0x1D9BF0), c(0xFFFFFF), wash(0x1D9BF0, 0.16f),
        c(0xF91880), c(0xFFFFFF), c(0x4FB2F5), c(0x00BA7C), c(0xA9C5DE), c(0xFFAD1F), c(0xF7853E), c(0xF4212E),
    ),
    // 灰色だけで作り、未読だけに色を残す
    Scheme(
        "mono", "モノクロ", true,
        c(0x181818), c(0x202020), c(0x1E1E1E), c(0x262626), c(0x303030), c(0x2E2E2E), c(0x3E3E3E),
        c(0xEDEDED), c(0xDADADA), c(0x8C8C8C), c(0xE8E8E8), c(0x111111), wash(0xFFFFFF, 0.10f),
        c(0xFF6B81), c(0x2A0710), c(0xBDBDBD), c(0xB8B8B8), c(0xC9C9C9), c(0xBDBDBD), c(0xD6D6D6), c(0xF0F0F0),
    ),
    Scheme(
        "oled", "真っ黒", true,
        c(0x000000), c(0x0A0A0A), c(0x0A0A0A), c(0x141414), c(0x1C1C1C), c(0x222222), c(0x333333),
        c(0xE8E8E8), c(0xC8C8C8), c(0x7A7A7A), c(0x7AA2FF), c(0x000814), wash(0x7AA2FF, 0.14f),
        c(0xFF7A9C), c(0x200008), c(0x7FB0FF), c(0x5F9C8A), c(0x8FA8D0), c(0xD9B062), c(0xD9925F), c(0xD96A66),
    ),
)

/** 差し色の候補。明るい配色と暗い配色で濃さを変える(どちらの地でも、押せる所の字として 3:1 を超えるように) */
data class Accent(val key: String, val name: String, val light: Color, val dark: Color)

val ACCENTS = listOf(
    Accent("indigo", "藍", Color(0xFF4757C9), Color(0xFF8F9BF5)),
    Accent("blue", "青", Color(0xFF1F6FD1), Color(0xFF6AA9F0)),
    Accent("teal", "青緑", Color(0xFF0E8A7E), Color(0xFF4FCDBE)),
    Accent("green", "緑", Color(0xFF2E8B3E), Color(0xFF6CCB7A)),
    Accent("orange", "橙", Color(0xFFC8641A), Color(0xFFF29A55)),
    Accent("red", "朱", Color(0xFFC9423A), Color(0xFFF07B72)),
    Accent("pink", "桃", Color(0xFFC23F7E), Color(0xFFF08DBA)),
    Accent("purple", "紫", Color(0xFF7E4FC4), Color(0xFFB792F2)),
)

fun accentOf(key: String) = ACCENTS.firstOrNull { it.key == key }

fun schemeOf(key: String) =
    if (key == "custom") CustomSchemes.def?.let { buildScheme(it) } ?: SCHEMES[0]
    else SCHEMES.firstOrNull { it.key == key } ?: SCHEMES[0]

/** 選べる配色(自分の配色を作っていれば、最後に足す) */
fun allSchemes(): List<Scheme> = CustomSchemes.def?.let { SCHEMES + buildScheme(it) } ?: SCHEMES

/**
 * 画面の色。いまの配色(scheme)から読む。配色を変えると、色を読んでいる所がすべて描き直される
 * (組み立て済みのレスの文字列は、ViewModel が組み立て直す)
 */
object Palette {
    var scheme by mutableStateOf(SCHEMES[0])
    val dark get() = scheme.dark

    val base get() = scheme.base
    val bar get() = scheme.bar
    val surface get() = scheme.surface
    val surface2 get() = scheme.surface2
    val surface3 get() = scheme.surface3
    val border get() = scheme.border
    val borderStrong get() = scheme.borderStrong
    val textStrong get() = scheme.textStrong
    val textBody get() = scheme.textBody
    val textMuted get() = scheme.textMuted
    /** null ならテーマの色 */
    var accentPick by mutableStateOf<Accent?>(null)
    val accent get() = accentPick?.let { if (scheme.dark) it.dark else it.light } ?: scheme.accent
    val accentText get() = accentPick?.let { if (contrast(Color(0xFF111111), accent) >= contrast(Color.White, accent)) Color(0xFF111111) else Color.White } ?: scheme.accentText
    val accentWash get() = accentPick?.let { accent.copy(alpha = if (scheme.dark) 0.18f else 0.12f) } ?: scheme.accentWash
    val unread get() = scheme.unread
    val unreadText get() = scheme.unreadText
    /** 「ここから未読」の字。未読の色は札の地に使う明るい色なので、明るい配色では濃くして読めるようにする */
    val unreadInk get() = if (scheme.dark) unread else androidx.compose.ui.graphics.Color(unread.red * 0.45f, unread.green * 0.45f, unread.blue * 0.45f)
    // 自分の書き込みは紫、自分へのレスは水色(名前欄の緑・未読の色と分ける。PC・Web の --c-own・--c-to-own と同じ)。
    // 値は extraOf に。自分の配色で細かい色を選んでいれば(scheme.extra)そちら
    val own get() = scheme.extra["own"] ?: extraOf(scheme, "own")
    val ownWash get() = own.copy(alpha = 0.16f)
    val toOwn get() = scheme.extra["toOwn"] ?: extraOf(scheme, "toOwn")
    val toOwnWash get() = toOwn.copy(alpha = 0.16f)
    val op get() = scheme.extra["op"] ?: extraOf(scheme, "op")
    val opWash get() = op.copy(alpha = 0.16f)
    /** スレ一覧の「新」の札(地と字)。暗い配色はお気に入りの金に暗い字、明るい配色は濃い金に白い字 */
    val newBadge get() = scheme.extra["newBadge"] ?: extraOf(scheme, "newBadge")
    val newBadgeText get() = scheme.extra["newBadgeText"] ?: extraOf(scheme, "newBadgeText")
    val link get() = scheme.link
    val posterName get() = scheme.posterName
    val threadReadTitle get() = scheme.threadReadTitle
    val heatWarm get() = scheme.heatWarm
    val heatHot get() = scheme.heatHot
    val heatVeryHot get() = scheme.heatVeryHot
    // 意味の色(差し色)。明るい配色では少し濃くする(値は extraOf)
    val markFav get() = scheme.extra["markFav"] ?: extraOf(scheme, "markFav")
    /** 読んだお気に入りのスレのスレタイ。自分の配色の細かい色で選んでいなければ「読んだスレのスレタイ」の色 */
    val threadFavReadTitle: Color get() = scheme.extra["threadFavReadTitle"] ?: threadReadTitle
    val markDanger get() = scheme.extra["markDanger"] ?: extraOf(scheme, "markDanger")
    val markNew get() = scheme.extra["markNew"] ?: extraOf(scheme, "markNew")
    val markVideo get() = markDanger
    val markImage get() = markNew
    val markHot get() = scheme.extra["markHot"] ?: extraOf(scheme, "markHot")
    val markLink get() = scheme.extra["markLink"] ?: extraOf(scheme, "markLink")
    val markPurple get() = scheme.extra["markPurple"] ?: extraOf(scheme, "markPurple")

    /**
     * 配色の決まりの色(配色ごとの値ではなく、明るい・暗いで決まる色)。own・toOwn・op・mark*・「新」の札・LINE 風の自分の吹き出し・LINE 風の地。
     * 自分の配色の細かい色(Scheme.extra)で選んでいなければこの値。tools/colors.py がこの表を読んで PC 版・Web の CSS と突き合わせる
     * (「"名前" -> if (s.dark) Color(0x…) else Color(0x…)」か「"名前" -> Color(0x…)」の形を崩さない)
     */
    fun extraOf(s: Scheme, key: String): Color = when (key) {
        "own" -> if (s.dark) Color(0xFFA28BFF) else Color(0xFF5A3CC0)
        "toOwn" -> if (s.dark) Color(0xFF4DD0E1) else Color(0xFF0B7A8C)
        "op" -> if (s.dark) Color(0xFFF0B44C) else Color(0xFF926019)
        "newBadge" -> if (s.dark) Color(0xFFF2C14E) else Color(0xFFB8860B)
        "newBadgeText" -> if (s.dark) Color(0xFF221A00) else Color(0xFFFFFFFF)
        "markFav" -> if (s.dark) Color(0xFFF2C14E) else Color(0xFFAC8016)
        "markDanger" -> if (s.dark) Color(0xFFEF7470) else Color(0xFFC53631)
        "markNew" -> if (s.dark) Color(0xFF5FC28A) else Color(0xFF24794A)
        "markHot" -> if (s.dark) Color(0xFFF0954A) else Color(0xFFCC5F00)
        "markLink" -> if (s.dark) Color(0xFF6AA9F0) else Color(0xFF2969C2)
        "markPurple" -> if (s.dark) Color(0xFFB48CF0) else Color(0xFF8051C7)
        "lineOwnBg" -> if (s.dark) Color(0xFFA6DB8A) else Color(0xFF8DE055)
        "lineOwnText" -> Color(0xFF10200A)
        "lineOwnLink" -> Color(0xFF0B4F9E)
        "lineOwnYoutube" -> Color(0xFF9B0F27)
        // 地と吹き出しが見分けられるように: 暗い配色は地を沈めて吹き出しを少し浮かせ、明るい配色は地に青灰をはっきり混ぜる
        // (地と吹き出しの明るさの比が 1.2〜2 になるように。字と吹き出しの差は大きいまま)
        "lineBg" -> if (s.dark) androidx.compose.ui.graphics.lerp(androidx.compose.ui.graphics.lerp(s.base, Color(0xFF6F8FB8), 0.06f), Color.Black, 0.35f)
            else androidx.compose.ui.graphics.lerp(s.base, Color(0xFF7F9CC0), 0.22f)
        else -> s.accent
    }

    /**
     * スレ表示の地。LINE 風のときだけ配色ごとに変える: LINE ライトは LINE のトーク画面のような空色(ライトとの見分け)、
     * グレーは濃い群青(灰色の吹き出しと白い字がはっきり見える)、ほかは配色の背景に青灰を少し混ぜる
     */
    fun threadBg(style: String) = when {
        style != "line" -> base
        // 自分の配色で LINE 風の地を選んでいればそれ
        scheme.extra["lineBg"] != null -> scheme.extra.getValue("lineBg")
        scheme.key == "line-light" -> Color(0xFF9DB8DC)
        scheme.key == "gray" -> Color(0xFF1C2838)
        else -> lineBg
    }
    /** 地が空色(LINE ライトの LINE 風)で、吹き出しの外の字(名前・日付・ID)を白っぽくするか */
    fun onSky(style: String) = style == "line" && scheme.key == "line-light"
    /** 選んだレスの地。空色の地はほんの少し白くする(名前・ID が白い字なので、これ以上白くすると読めなくなる)。PC 版の --c-cursor-tint と同じ */
    fun selectionWash(style: String): Color = if (onSky(style)) Color.White.copy(alpha = 0.12f) else accentWash
    val skyText get() = Color(0xFFF4F8FC)
    val skyMuted get() = Color(0xE6FFFFFF)
    val lineBg get() = scheme.extra["lineBg"] ?: extraOf(scheme, "lineBg")
    val lineBubble get() = if (scheme.key == "gray") surface2 else if (scheme.dark) androidx.compose.ui.graphics.lerp(surface2, Color.White, 0.08f) else Color.White
    // 自分の吹き出し: LINE と同じく、暗い配色でも明るい緑の地に黒い字(暗い緑は地に沈んで読みにくい)。
    // 暗い配色は眩しくないよう、明るい配色の緑より少し淡くする。字・リンクはどちらの地でも 4.5:1 を超える(PC・Web の --line-own-* と同じ)
    val lineOwnBg get() = scheme.extra["lineOwnBg"] ?: extraOf(scheme, "lineOwnBg")
    val lineOwnText get() = scheme.extra["lineOwnText"] ?: extraOf(scheme, "lineOwnText")
    val lineOwnLink get() = scheme.extra["lineOwnLink"] ?: extraOf(scheme, "lineOwnLink")
    val lineOwnYoutube get() = extraOf(scheme, "lineOwnYoutube")

    /**
     * ID ごとの色。ID の文字から色相を決め、彩度と明るさは配色の明るさで固定する(どの色相でも地との差が同じくらいになるように)。
     * 暖色の赤〜橙は「書き込みの多い ID」の色と紛れるので避ける
     */
    private val idColorCache = HashMap<String, Color>()
    fun idColor(id: String, sky: Boolean = false): Color {
        val key = "${scheme.key}|$sky|$id"
        idColorCache[key]?.let { return it }
        if (idColorCache.size > 5000) idColorCache.clear()
        return idColorOf(id, sky).also { idColorCache[key] = it }
    }
    private fun idColorOf(id: String, sky: Boolean): Color {
        val h = ((id.hashCode().toLong() and 0xffffffffL) % 280 + 40).toFloat()
        // 空色の地の上では、白っぽい字と同じくらいの明るさの淡い色に
        if (sky) {
            var l = 0.8f
            var c = Color.hsl(h, 0.85f, l)
            while (c.luminance() < 0.7f && l < 0.97f) { l += 0.02f; c = Color.hsl(h, 0.85f, l) }
            return c
        }
        // 黄や緑は同じ明るさでも明るく見えるので、輝度が目安に入るまで明るさをずらす(明るい地で 3:1、暗い地で 3.5:1 を超える)
        var l = if (scheme.dark) 0.62f else 0.36f
        var c = Color.hsl(h, 0.6f, l)
        if (scheme.dark) while (c.luminance() < 0.28f && l < 0.9f) { l += 0.02f; c = Color.hsl(h, 0.6f, l) }
        else while (c.luminance() > 0.1f && l > 0.1f) { l -= 0.02f; c = Color.hsl(h, 0.6f, l) }
        return c
    }

    /** 書き込み数・被アンカー数の色(PC 版の heatClass と同じ段階)。null なら色を付けない */
    fun heat(count: Int): Color? = when {
        count >= 7 -> heatVeryHot
        count >= 5 -> heatHot
        count >= 3 -> heatWarm
        else -> null
    }
}

@Composable
fun BbsTheme(content: @Composable () -> Unit) {
    val p = Palette
    val scheme = if (p.dark) {
        darkColorScheme(
            primary = p.accent, onPrimary = p.accentText, background = p.base, onBackground = p.textBody,
            surface = p.surface, onSurface = p.textBody, surfaceVariant = p.surface2, onSurfaceVariant = p.textMuted,
            surfaceContainerLow = p.surface, surfaceContainer = p.surface, surfaceContainerHigh = p.surface2, surfaceContainerHighest = p.surface3,
            outline = p.border, outlineVariant = p.border, secondaryContainer = p.accentWash, onSecondaryContainer = p.textStrong,
        )
    } else {
        lightColorScheme(
            primary = p.accent, onPrimary = p.accentText, background = p.base, onBackground = p.textBody,
            surface = p.surface, onSurface = p.textBody, surfaceVariant = p.surface2, onSurfaceVariant = p.textMuted,
            surfaceContainerLow = p.surface, surfaceContainer = p.surface, surfaceContainerHigh = p.surface2, surfaceContainerHighest = p.surface3,
            outline = p.border, outlineVariant = p.border, secondaryContainer = p.accentWash, onSecondaryContainer = p.textStrong,
        )
    }
    val shapes = androidx.compose.material3.Shapes(
        extraSmall = androidx.compose.foundation.shape.RoundedCornerShape(3.dp),
        small = androidx.compose.foundation.shape.RoundedCornerShape(5.dp),
        medium = androidx.compose.foundation.shape.RoundedCornerShape(6.dp),
        large = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
        extraLarge = androidx.compose.foundation.shape.RoundedCornerShape(10.dp),
    )
    // 字の上下に Android が足す余白(includeFontPadding)を外す。字の上側の余白が大きく見える
    val base = androidx.compose.material3.Typography()
    val font = io.github.contentsview08.obb.data.Fonts.family
    fun androidx.compose.ui.text.TextStyle.tight() = copy(
        fontFamily = font ?: fontFamily,
        platformStyle = androidx.compose.ui.text.PlatformTextStyle(includeFontPadding = false),
        lineHeightStyle = androidx.compose.ui.text.style.LineHeightStyle(
            androidx.compose.ui.text.style.LineHeightStyle.Alignment.Center, androidx.compose.ui.text.style.LineHeightStyle.Trim.Both,
        ),
    )
    val typography = androidx.compose.material3.Typography(
        displayLarge = base.displayLarge.tight(), displayMedium = base.displayMedium.tight(), displaySmall = base.displaySmall.tight(),
        headlineLarge = base.headlineLarge.tight(), headlineMedium = base.headlineMedium.tight(), headlineSmall = base.headlineSmall.tight(),
        titleLarge = base.titleLarge.tight(), titleMedium = base.titleMedium.tight(), titleSmall = base.titleSmall.tight(),
        bodyLarge = base.bodyLarge.tight(), bodyMedium = base.bodyMedium.tight(), bodySmall = base.bodySmall.tight(),
        labelLarge = base.labelLarge.tight(), labelMedium = base.labelMedium.tight(), labelSmall = base.labelSmall.tight(),
    )
    MaterialTheme(colorScheme = scheme, shapes = shapes, typography = typography, content = content)
}
