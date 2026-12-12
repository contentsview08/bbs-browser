package io.github.contentsview08.obb.ui

import android.annotation.SuppressLint
import android.content.MutableContextWrapper
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import io.github.contentsview08.obb.AppViewModel
import io.github.contentsview08.obb.Page

/**
 * サイトの外へのリンクを押したら、サイトの JavaScript より先に拾ってリンク先へ移す(PC 版の link_panel.rs の CAPTURE_SCRIPT と同じ)。
 * 押すと URL をコピーするだけで移らないサイトがあるため(エッヂの過去ログ)。移る先は shouldOverrideUrlLoading で拾ってアプリで開く。
 * ページの捕捉の段階(capture)で受けるので、サイトがリンクに付けた処理より先に走る
 */
internal const val CAPTURE_SCRIPT = """(function(){if(window.__obbCapture)return;window.__obbCapture=true;document.addEventListener('click',function(e){var t=e.target;var a=t&&t.closest?t.closest('a[href]'):null;if(!a)return;var u;try{u=new URL(a.getAttribute('href'),location.href)}catch(_){return}if(u.origin===location.origin||!/^https?:$/.test(u.protocol))return;e.preventDefault();e.stopImmediatePropagation();location.href=u.href},true)})();"""

/**
 * 検索の窓(連携の「アプリの中で開き、スレだけアプリで開く」。PC 版のリンクの窓の capture と同じ)。
 * 外部の検索サイトを自前の WebView で開き、元のサイトの外へのリンクを押したら、ページは移らずに:
 * アプリで読めるスレ・板ならアプリで開いてこの上に重ね(戻るとこの窓に戻る)、それ以外はブラウザで開く。
 * WebView は page に持たせて、重ねた画面から戻ったときに元のページ・スクロールの位置のまま出す。積み重ねから外れたら壊す。
 * Chrome のカスタムタブでは押したリンクを横取りできないので、この用だけ自前の WebView を使う。アプリの命令は渡さない(JavaScript の橋はない)
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun CaptureBrowser(vm: AppViewModel, page: Page.Capture, live: Boolean) {
    val context = LocalContext.current
    val origin = originOf(page.url)
    val ctx by rememberUpdatedState(context)
    // 戻る: ページの中で戻れれば戻り、戻れなければ前の画面へ
    BackHandler(enabled = live) { if (page.web?.canGoBack() == true) page.web?.goBack() else vm.back() }
    Column(Modifier.fillMaxSize().background(Palette.base)) {
        HeaderBar(page.title.ifEmpty { page.current }, onNav = { vm.back() }, navIsBack = true, actions = {
            BarIcon(Icons.AutoMirrored.Filled.OpenInNew, "ブラウザで開く") { openExternal(context, page.current, false) }
            BarIcon(Icons.Filled.Close, "閉じる") { vm.back() }
        })
        HorizontalDivider(color = Palette.border)
        if (!live) {
            // なぞって戻る途中の後ろの画面: WebView は 1 か所にしか置けないので、面だけ
            Box(Modifier.fillMaxWidth().weight(1f).background(Palette.base))
            return@Column
        }
        AndroidView(
            factory = { c ->
                val web = page.web ?: WebView(MutableContextWrapper(c)).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val to = request.url.toString()
                            if (!request.isForMainFrame) return false
                            if (originOf(to) == origin) return false
                            // 元のサイトの外: アプリで読めるスレ・板ならアプリで(この上に重ねる)、それ以外はブラウザで
                            if (to.startsWith("http://") || to.startsWith("https://")) {
                                if (!vm.openUrl(to)) openExternal(ctx, to, false)
                            }
                            return true
                        }

                        override fun onPageFinished(view: WebView, u: String) {
                            page.current = u
                            page.title = view.title.orEmpty()
                            view.evaluateJavascript(CAPTURE_SCRIPT, null)
                        }
                    }
                    loadUrl(page.url)
                    page.web = this
                }
                // いまの画面の context に付け替える(前の画面の context を持ち続けない)
                (web.context as? MutableContextWrapper)?.baseContext = c
                (web.parent as? ViewGroup)?.removeView(web)
                web
            },
            modifier = Modifier.fillMaxWidth().weight(1f),
            onRelease = { web ->
                (web.parent as? ViewGroup)?.removeView(web)
                // 積み重ねから外れた(戻るで閉じた)ら壊す。上に画面を重ねただけなら取っておく
                if (vm.stack.none { it === page }) {
                    web.stopLoading()
                    web.destroy()
                    page.web = null
                }
            },
        )
    }
}

/** scheme + host + port(同じサイトか比べる) */
private fun originOf(url: String): String = runCatching {
    val u = java.net.URI(url)
    val port = if (u.port >= 0) u.port else if (u.scheme == "https") 443 else 80
    "${u.scheme}://${u.host?.lowercase()}:$port"
}.getOrDefault("")
