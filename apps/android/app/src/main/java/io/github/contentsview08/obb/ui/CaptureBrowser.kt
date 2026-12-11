package io.github.contentsview08.obb.ui

import android.annotation.SuppressLint
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import io.github.contentsview08.obb.AppViewModel

/**
 * 検索の窓(連携の「アプリの中で開き、スレだけアプリで開く」。PC 版のリンクの窓の capture と同じ)。
 * 外部の検索サイトをアプリの中の WebView で開き、元のサイトの外へのリンクを押したら、ページは移らずに:
 * アプリで読めるスレ・板ならアプリで開いてこの窓を閉じ、それ以外はブラウザで開く(この窓は残す)。
 * Chrome のカスタムタブでは押したリンクを横取りできないので、この用だけ自前の WebView を使う。アプリの命令は渡さない(JavaScript の橋はない)
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun CaptureBrowser(vm: AppViewModel, url: String, onClose: () -> Unit) {
    val context = LocalContext.current
    val origin = remember(url) { originOf(url) }
    var current by remember(url) { mutableStateOf(url) }
    var title by remember(url) { mutableStateOf("") }
    var web by remember { mutableStateOf<WebView?>(null) }
    val close by rememberUpdatedState(onClose)
    // 戻る: ページの中で戻れれば戻り、戻れなければ閉じる
    BackHandler { if (web?.canGoBack() == true) web?.goBack() else close() }
    Column(Modifier.fillMaxSize().background(Palette.base).safeDrawingPadding()) {
        HeaderBar(title.ifEmpty { current }, onNav = onClose, navIsBack = true, actions = {
            BarIcon(Icons.AutoMirrored.Filled.OpenInNew, "ブラウザで開く") { openExternal(context, current, false) }
            BarIcon(Icons.Filled.Close, "閉じる") { onClose() }
        })
        HorizontalDivider(color = Palette.border)
        AndroidView(
            factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val to = request.url.toString()
                            if (!request.isForMainFrame) return false
                            if (originOf(to) == origin) return false
                            // 元のサイトの外: アプリで読めるスレ・板ならアプリで、それ以外はブラウザで
                            if (to.startsWith("http://") || to.startsWith("https://")) {
                                if (vm.openUrl(to)) close() else openExternal(context, to, false)
                            }
                            return true
                        }

                        override fun onPageFinished(view: WebView, u: String) {
                            current = u
                            title = view.title.orEmpty()
                        }
                    }
                    loadUrl(url)
                    web = this
                }
            },
            modifier = Modifier.fillMaxWidth().weight(1f),
            onRelease = { it.stopLoading(); it.destroy() },
        )
    }
}

/** scheme + host + port(同じサイトか比べる) */
private fun originOf(url: String): String = runCatching {
    val u = java.net.URI(url)
    val port = if (u.port >= 0) u.port else if (u.scheme == "https") 443 else 80
    "${u.scheme}://${u.host?.lowercase()}:$port"
}.getOrDefault("")
