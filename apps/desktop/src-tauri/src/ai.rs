//! AI の接続(bbs-suite の docs/ai.md)。AI のサービスへの問い合わせと、その鍵を受け持つ。
//! - 鍵は OS の鍵の保管(同期の鍵と同じ所。sync_key.rs)に置き、画面には渡さない(画面から見えるのは「鍵があるか」だけ)
//! - 問い合わせはここで鍵を付けて送る。鍵付きで送ってよいのは https か、このパソコンの中(localhost)の http だけ
//! - 送り先は OpenAI 互換の口(Ollama・LM Studio・Gemini・Groq・OpenRouter・OpenAI)と Anthropic の口
//! - 転送(リダイレクト)はたどらない(鍵を別の送り先に渡さないように)

use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::sync_key;

const SERVICE: &str = "OBB ai";
/// 返事を待つ長さ。手元の LLM は遅い PC だと長くかかる
const TIMEOUT: Duration = Duration::from_secs(300);
/// 失敗の文に添える、相手の返事の長さ
const ERROR_SNIPPET: usize = 300;

fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<Result<reqwest::Client, ()>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            reqwest::Client::builder()
                .user_agent(concat!("OBB/", env!("CARGO_PKG_VERSION"), " (ai)"))
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(10))
                .timeout(TIMEOUT)
                .build()
                .map_err(|_| ())
        })
        .as_ref()
        .map_err(|_| "network".to_string())
}

/// 鍵の名前に使える、サービスの印(utils/aiProviders.ts の id)
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 32 && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// 設定を触れるのは、主の窓と設定の窓だけ
fn allowed(window: &tauri::Window) -> Result<(), String> {
    match window.label() {
        "main" | "settings" => Ok(()),
        _ => Err("not_allowed".into()),
    }
}

/// 送り先を確かめる: https か、このパソコンの中の http
fn checked_base(base: &str) -> Result<reqwest::Url, String> {
    let url = reqwest::Url::parse(base.trim_end_matches('/')).map_err(|_| "送り先の URL が読めません".to_string())?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]" | "::1"));
    match url.scheme() {
        "https" => Ok(url),
        "http" if local => Ok(url),
        _ => Err("送り先は https か、このパソコンの中(localhost)の http にしてください".into()),
    }
}

fn join(base: &reqwest::Url, path: &str) -> Result<reqwest::Url, String> {
    reqwest::Url::parse(&format!("{}/{}", base.as_str().trim_end_matches('/'), path)).map_err(|_| "送り先の URL が読めません".to_string())
}

/// JSON の中身で送る(reqwest の json の機能に頼らない)
fn post_json(url: reqwest::Url, body: &Value) -> Result<reqwest::RequestBuilder, String> {
    Ok(client()?.post(url).header(reqwest::header::CONTENT_TYPE, "application/json").body(body.to_string()))
}

async fn key_of(key_id: &Option<String>) -> Result<Option<String>, String> {
    let Some(id) = key_id.clone() else { return Ok(None) };
    if !valid_id(&id) {
        return Err("bad_id".into());
    }
    sync_key::blocking(move || sync_key::load(SERVICE, &id)).await
}

#[tauri::command]
pub async fn ai_key_save(window: tauri::Window, id: String, key: String) -> Result<(), String> {
    allowed(&window)?;
    if !valid_id(&id) {
        return Err("bad_id".into());
    }
    let key = key.trim().to_string();
    if key.is_empty() {
        return sync_key::blocking(move || sync_key::clear(SERVICE, &id)).await;
    }
    sync_key::blocking(move || sync_key::save(SERVICE, &id, &key)).await
}

#[tauri::command]
pub async fn ai_key_clear(window: tauri::Window, id: String) -> Result<(), String> {
    allowed(&window)?;
    if !valid_id(&id) {
        return Err("bad_id".into());
    }
    sync_key::blocking(move || sync_key::clear(SERVICE, &id)).await
}

/// 鍵が置いてあるか(鍵そのものは返さない)
#[tauri::command]
pub async fn ai_key_exists(window: tauri::Window, id: String) -> Result<bool, String> {
    allowed(&window)?;
    Ok(key_of(&Some(id)).await?.is_some())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiMessage {
    role: String,
    content: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    /// "openai"(OpenAI 互換の口)か "anthropic"
    api: String,
    base_url: String,
    model: String,
    /// 鍵の名前(サービスの印)。鍵の要らない手元の LLM は無し
    key_id: Option<String>,
    system: Option<String>,
    messages: Vec<AiMessage>,
    max_tokens: Option<u32>,
    temperature: Option<f32>,
    /// 答えを JSON で返させる(OpenAI 互換の口の response_format)
    json: Option<bool>,
}

#[derive(Serialize)]
pub struct AiChatResponse {
    text: String,
}

/// 失敗を利用者に分かる言葉に(鍵は入れない)
fn status_error(status: reqwest::StatusCode, body: &str) -> String {
    let what = match status.as_u16() {
        401 | 403 => "鍵が違うか、この鍵では使えません",
        404 => "モデルか送り先が見つかりません",
        429 => "回数か量の上限に達しました(少し待つか、無料枠の上限を確かめてください)",
        500..=599 => "サービスの側で失敗しました",
        _ => "問い合わせに失敗しました",
    };
    let snippet: String = body.chars().take(ERROR_SNIPPET).collect();
    format!("{what}({}){}", status.as_u16(), if snippet.is_empty() { String::new() } else { format!(": {snippet}") })
}

fn send_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "返事が来ませんでした(時間切れ)".into()
    } else if e.is_connect() {
        "つながりません(手元の LLM なら、Ollama・LM Studio が動いているか確かめてください)".into()
    } else {
        "問い合わせに失敗しました(通信)".into()
    }
}

#[tauri::command]
pub async fn ai_chat(window: tauri::Window, req: AiChatRequest) -> Result<AiChatResponse, String> {
    allowed(&window)?;
    let base = checked_base(&req.base_url)?;
    let key = key_of(&req.key_id).await?;
    let max_tokens = req.max_tokens.unwrap_or(1024).min(16384);
    let messages: Vec<Value> = req.messages.iter().map(|m| json!({ "role": m.role, "content": m.content })).collect();
    let builder = match req.api.as_str() {
        "anthropic" => {
            let mut body = json!({ "model": req.model, "max_tokens": max_tokens, "messages": messages });
            if let Some(s) = &req.system {
                body["system"] = json!(s);
            }
            if let Some(t) = req.temperature {
                body["temperature"] = json!(t);
            }
            let mut b = post_json(join(&base, "messages")?, &body)?.header("anthropic-version", "2023-06-01");
            if let Some(k) = &key {
                b = b.header("x-api-key", k);
            }
            b
        }
        "openai" => {
            let mut all = Vec::new();
            if let Some(s) = &req.system {
                all.push(json!({ "role": "system", "content": s }));
            }
            all.extend(messages);
            let mut body = json!({ "model": req.model, "max_tokens": max_tokens, "messages": all, "stream": false });
            if let Some(t) = req.temperature {
                body["temperature"] = json!(t);
            }
            if req.json == Some(true) {
                body["response_format"] = json!({ "type": "json_object" });
            }
            let mut b = post_json(join(&base, "chat/completions")?, &body)?;
            if let Some(k) = &key {
                b = b.bearer_auth(k);
            }
            b
        }
        _ => return Err("bad_api".into()),
    };
    let res = builder.send().await.map_err(send_error)?;
    let status = res.status();
    let body = res.text().await.map_err(send_error)?;
    if !status.is_success() {
        return Err(status_error(status, &body));
    }
    let v: Value = serde_json::from_str(&body).map_err(|_| "返事が読めませんでした".to_string())?;
    let text = if req.api == "anthropic" {
        v["content"].as_array().map(|parts| parts.iter().filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("")).unwrap_or_default()
    } else {
        v["choices"][0]["message"]["content"].as_str().unwrap_or_default().to_string()
    };
    Ok(AiChatResponse { text })
}

/// 使えるモデルの名前の一覧(OpenAI 互換・Anthropic とも GET /models)。手元の LLM が動いているかの確かめにも使う
#[tauri::command]
pub async fn ai_models(window: tauri::Window, api: String, base_url: String, key_id: Option<String>) -> Result<Vec<String>, String> {
    allowed(&window)?;
    let base = checked_base(&base_url)?;
    let key = key_of(&key_id).await?;
    let mut b = client()?.get(join(&base, "models")?).timeout(Duration::from_secs(15));
    if let Some(k) = &key {
        b = if api == "anthropic" { b.header("x-api-key", k).header("anthropic-version", "2023-06-01") } else { b.bearer_auth(k) };
    }
    let res = b.send().await.map_err(send_error)?;
    let status = res.status();
    let body = res.text().await.map_err(send_error)?;
    if !status.is_success() {
        return Err(status_error(status, &body));
    }
    let v: Value = serde_json::from_str(&body).map_err(|_| "返事が読めませんでした".to_string())?;
    let mut names: Vec<String> = v["data"].as_array().map(|a| a.iter().filter_map(|m| m["id"].as_str().map(String::from)).collect()).unwrap_or_default();
    names.sort();
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base_only_https_or_local_http() {
        assert!(checked_base("https://api.groq.com/openai/v1").is_ok());
        assert!(checked_base("http://localhost:11434/v1").is_ok());
        assert!(checked_base("http://127.0.0.1:1234/v1").is_ok());
        assert!(checked_base("http://example.com/v1").is_err());
        assert!(checked_base("file:///etc/passwd").is_err());
    }

    #[test]
    fn ids() {
        assert!(valid_id("openrouter"));
        assert!(!valid_id("../x"));
        assert!(!valid_id(""));
    }
}
