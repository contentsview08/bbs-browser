package io.github.contentsview08.obb.data

import android.content.Context
import io.github.contentsview08.obb.sync.fromBase64Url
import io.github.contentsview08.obb.sync.toBase64Url
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

// AI の接続(bbs-suite の docs/ai.md。PC 版の utils/aiProviders.ts・src-tauri/src/ai.rs と同じ考え方)。
// - 接続先は OpenAI 互換の口(Gemini・Groq・OpenRouter・OpenAI・PC の Ollama)と Anthropic の口
// - 鍵は Android Keystore の鍵で包み、設定とは別の所(ai_keys)に置く(設定の書き出し・同期に入れない)
// - 鍵を付けて送ってよいのは https だけ。鍵なしなら http も許す(同じ Wi-Fi の PC の Ollama のため)
// - 転送(リダイレクト)はたどらない(鍵を別の送り先に渡さないように)。Cookie も持たない

object Ai {
    data class Provider(
        val id: String,
        val name: String,
        /** "openai"(OpenAI 互換)か "anthropic" */
        val api: String,
        /** 送り先(/chat/completions の手前まで)。空なら設定の URL(ollama・custom) */
        val baseUrl: String,
        val needsKey: Boolean,
        val keyPage: String? = null,
        val note: String,
    )

    val PROVIDERS = listOf(
        Provider("gemini", "Google Gemini", "openai", "https://generativelanguage.googleapis.com/v1beta/openai", true, "https://aistudio.google.com/apikey",
            "無料枠があります(回数の上限あり。無料枠では送った中身がサービスの改善に使われることがあります。条件は Google のページで確かめてください)"),
        Provider("groq", "Groq", "openai", "https://api.groq.com/openai/v1", true, "https://console.groq.com/keys", "返事が速いサービス。無料枠があります(回数の上限あり)"),
        Provider("openrouter", "OpenRouter", "openai", "https://openrouter.ai/api/v1", true, "https://openrouter.ai/keys", "いろいろな会社のモデルを 1 つの鍵で使えます。無料で使えるモデルもあります(名前の末尾が :free)"),
        Provider("openai", "OpenAI", "openai", "https://api.openai.com/v1", true, "https://platform.openai.com/api-keys", "使った分だけ払います"),
        Provider("anthropic", "Anthropic(Claude)", "anthropic", "https://api.anthropic.com/v1", true, "https://console.anthropic.com/settings/keys", "使った分だけ払います"),
        Provider("ollama", "PC の Ollama(同じ Wi-Fi)", "openai", "", false, null,
            "PC で動かしている Ollama を、同じ Wi-Fi から使います。PC で OLLAMA_HOST=0.0.0.0 にして Ollama を起動し、PC の IP の URL(例: http://192.168.0.10:11434/v1)を入れます"),
        Provider("custom", "そのほか(OpenAI 互換)", "openai", "", false, null, "OpenAI 互換の口を持つものなら使えます"),
    )
    const val DEFAULT_PROVIDER = "gemini"

    fun providerOf(id: String): Provider = PROVIDERS.firstOrNull { it.id == id } ?: PROVIDERS.first { it.id == DEFAULT_PROVIDER }

    data class Target(val provider: Provider, val baseUrl: String, val model: String)

    fun targetOf(p: Prefs): Target {
        val pr = providerOf(p.aiProvider)
        val base = when (pr.id) { "ollama" -> p.aiOllamaUrl; "custom" -> p.aiCustomUrl; else -> pr.baseUrl }.trim().trimEnd('/')
        return Target(pr, base, p.aiModel(pr.id))
    }

    /** 鍵を使う接続先か(custom は、置いてあれば使う) */
    private fun usesKey(pr: Provider) = pr.needsKey || pr.id == "custom"

    private val client by lazy {
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(300, TimeUnit.SECONDS)
            .followRedirects(false)
            .followSslRedirects(false)
            .build()
    }

    /** 送り先を確かめる: https か、鍵を付けないときだけ http */
    private fun checkedUrl(base: String, path: String, withKey: Boolean): okhttp3.HttpUrl {
        val url = "$base/$path".toHttpUrlOrNull() ?: throw IllegalArgumentException("送り先の URL が読めません")
        if (url.scheme != "https" && withKey) throw IllegalArgumentException("鍵を付けて送るときは、送り先を https にしてください")
        return url
    }

    private fun errorText(code: Int, body: String): String {
        val what = when (code) {
            401, 403 -> "鍵が違うか、この鍵では使えません"
            404 -> "モデルか送り先が見つかりません"
            429 -> "回数か量の上限に達しました(少し待つか、無料枠の上限を確かめてください)"
            in 500..599 -> "サービスの側で失敗しました"
            else -> "問い合わせに失敗しました"
        }
        return "$what($code)" + body.take(300).let { if (it.isBlank()) "" else ": $it" }
    }

    private fun Request.Builder.auth(pr: Provider, key: String?): Request.Builder {
        if (key == null) return this
        return if (pr.api == "anthropic") header("x-api-key", key).header("anthropic-version", "2023-06-01") else header("Authorization", "Bearer $key")
    }

    /** AI に聞いて、答えの文を返す。json なら JSON で返させる(OpenAI 互換の response_format) */
    suspend fun chat(context: Context, t: Target, system: String?, user: String, maxTokens: Int = 1024, temperature: Double = 0.3, json: Boolean = false): String = withContext(Dispatchers.IO) {
        if (t.baseUrl.isEmpty()) throw IllegalArgumentException("送り先の URL を決めてください")
        if (t.model.isEmpty()) throw IllegalArgumentException("モデルを選んでください")
        val key = if (usesKey(t.provider)) Keys.load(context, t.provider.id) else null
        if (t.provider.needsKey && key == null) throw IllegalArgumentException("鍵を入れてください(設定 → AI)")
        val anthropic = t.provider.api == "anthropic"
        val body = JSONObject().put("model", t.model).put("max_tokens", maxTokens).put("temperature", temperature)
        val messages = JSONArray()
        if (anthropic) {
            if (system != null) body.put("system", system)
        } else {
            if (system != null) messages.put(JSONObject().put("role", "system").put("content", system))
            body.put("stream", false)
            if (json) body.put("response_format", JSONObject().put("type", "json_object"))
        }
        messages.put(JSONObject().put("role", "user").put("content", user))
        body.put("messages", messages)
        val req = Request.Builder().url(checkedUrl(t.baseUrl, if (anthropic) "messages" else "chat/completions", key != null))
            .post(body.toString().toRequestBody("application/json".toMediaType())).auth(t.provider, key).build()
        client.newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException(errorText(res.code, text))
            val v = JSONObject(text)
            if (anthropic) {
                val parts = v.optJSONArray("content") ?: JSONArray()
                (0 until parts.length()).joinToString("") { parts.getJSONObject(it).optString("text") }
            } else v.optJSONArray("choices")?.optJSONObject(0)?.optJSONObject("message")?.optString("content").orEmpty()
        }
    }

    /** 使えるモデルの名前の一覧(つながるかの確かめも兼ねる) */
    suspend fun models(context: Context, t: Target): List<String> = withContext(Dispatchers.IO) {
        if (t.baseUrl.isEmpty()) throw IllegalArgumentException("送り先の URL を決めてください")
        val key = if (usesKey(t.provider)) Keys.load(context, t.provider.id) else null
        val req = Request.Builder().url(checkedUrl(t.baseUrl, "models", key != null)).get().auth(t.provider, key).build()
        client.newBuilder().readTimeout(15, TimeUnit.SECONDS).build().newCall(req).execute().use { res ->
            val text = res.body?.string().orEmpty()
            if (!res.isSuccessful) throw IllegalStateException(errorText(res.code, text))
            val data = JSONObject(text).optJSONArray("data") ?: JSONArray()
            (0 until data.length()).mapNotNull { data.optJSONObject(it)?.optString("id")?.takeIf { s -> s.isNotEmpty() } }.sorted()
        }
    }

    /** 鍵の置き場(Android Keystore で包む。設定の Prefs とは別。設定の書き出し・同期に入れない) */
    object Keys {
        private const val PREFS = "ai_keys"
        private val wrap by lazy { AndroidKeystoreWrap("obb_ai_wrap") }
        private fun sp(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

        fun load(c: Context, id: String): String? = sp(c).getString(id, null)?.let { runCatching { String(wrap.open(fromBase64Url(it)), Charsets.UTF_8) }.getOrNull() }
        fun exists(c: Context, id: String): Boolean = sp(c).contains(id)
        fun save(c: Context, id: String, key: String) {
            val k = key.trim()
            if (k.isEmpty()) return clear(c, id)
            sp(c).edit().putString(id, toBase64Url(wrap.seal(k.toByteArray(Charsets.UTF_8)))).apply()
        }
        fun clear(c: Context, id: String) { sp(c).edit().remove(id).apply() }
    }
}
