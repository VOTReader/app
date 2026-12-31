package com.votreader.sacredui

import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder

/**
 * n6-15 (sweep 2): a shared passage link opens the installed app.
 *
 * Share puts `https://votreader.github.io/app/?p=<key>` under a quote (utils/passage-link.js). The manifest's
 * autoVerify VIEW filter, verified by the site root's `/.well-known/assetlinks.json` (repo VOTReader/VOTReader.github.io,
 * this APK's signing-key SHA-256), sends that link here instead of the browser. MainActivity boots the page with the key
 * ([bootUrl]) or, when the app is already open, hands it to the running page ([openInPageJs]).
 *
 * The key is read with the page's own rule (passage-link.js PUBLIC_KEY), so what the page would refuse never reaches it,
 * and a key can only ever hold `[A-Za-z0-9._:-]`: safe inside the JS string [openInPageJs] builds.
 */
object SharedLink {
    const val HOST = "votreader.github.io"
    const val PAGE = "https://appassets.androidplatform.net/assets/index.html"

    // Mirror of passage-link.js PUBLIC_KEY; keep the two in step. passage-link.corpus.test.js runs every corpus id
    // through this copy too (the longest is 149 characters, sweep v008).
    private val PUBLIC_KEY = Regex(
        "^(?:bible:[a-z0-9-]{2,40}:\\d{1,3}:\\d{1,3}|study:[a-z0-9-]{2,60}:[a-z0-9-]{1,16}" +
            "|(?:letter|wtlb|blessed|holy-days):[A-Za-z0-9._-]{1,200}:\\d{1,4}(?::(?:intro|ot|nt|vot):\\d{1,4})?)$",
    )
    private val RANGE = Regex(":\\d+-\\d+$")
    private val PAGE_NAME = Regex("^/app/(?!(?:privacy|offline)$)([A-Za-z0-9_-]{1,200})$")
    private val PAGE_AT = Regex("^[0-9]{1,4}(?:-[a-z]{2,5}-[0-9]{1,4})?$")
    private val PLACE_ASK = Regex("^(?:songs|song|garden|plan|web)=[A-Za-z0-9%:._~!*'()-]{1,200}$")

    /**
     * W57 (sweep 2026-10-13): an address on this app's own path (https, [HOST], /app or /app/...). The manifest's
     * verified App Link claims its page (/app, /app/, /app/index.html), and Android hands any VIEW of one straight
     * back to this package, so the page's own links of this shape must open in the page or in a browser, never by a
     * plain ACTION_VIEW: that looped back to onNewIntent, which found no key and showed nothing. Kept as wide as the
     * old /app/ prefix claim was (About's Privacy policy, /app/privacy.html, takes the browser route too).
     */
    fun isAppLink(url: String?): Boolean = appLinkUri(url) != null

    private fun appLinkUri(url: String?): URI? {
        if (url.isNullOrBlank()) return null
        val uri = try { URI(url) } catch (_: Exception) { return null }
        if (!"https".equals(uri.scheme, ignoreCase = true)) return null
        if (!HOST.equals(uri.host, ignoreCase = true)) return null
        val path = uri.rawPath ?: ""
        return if (path == "/app" || path.startsWith("/app/")) uri else null
    }

    /** The public passage key a shared link carries, or null for any other address. */
    fun keyOf(url: String?): String? {
        val uri = appLinkUri(url) ?: return null
        val raw = uri.rawQuery ?: return null
        val p = raw.split('&').firstOrNull { it.startsWith("p=") }?.substring(2) ?: return null
        val key = try { URLDecoder.decode(p, "UTF-8") } catch (_: Exception) { return null }.replace(RANGE, "")
        return if (PUBLIC_KEY.matches(key)) key else null
    }

    /**
     * share (12-23): the page to load for a link to songs, one picture of the Garden, a reading plan or a verse on the
     * Scripture Web (a passage's key and web=), and for a page's own address (/app/the-wide-path#3, utils/page-names.js); null for any
     * other. The page reads these when it boots (use-shared-songs-link.js), so a running one is loaded again.
     */
    fun placeUrlOf(url: String?): String? {
        val uri = appLinkUri(url) ?: return null
        val raw = uri.rawQuery ?: return pageUrlOf(uri)
        val asks = raw.split('&').filter { PLACE_ASK.matches(it) }
        val web = asks.firstOrNull { it.startsWith("web=") }
        if (web != null) return keyOf(url)?.let { bootUrl(it) + "&" + web }
        return if (!asks.isEmpty()) PAGE + "?" + asks.joinToString("&") else if (keyOf(url) == null) pageUrlOf(uri) else null
    }

    private fun pageUrlOf(uri: URI): String? {
        val name = PAGE_NAME.find(uri.rawPath ?: "")?.groupValues?.get(1) ?: return null
        val at = uri.rawFragment?.takeIf { PAGE_AT.matches(it) }
        return PAGE + "?page=" + name + (if (at == null) "" else "#$at")
    }

    /** The page's boot address, carrying the key the way openSharedPassage reads it. */
    fun bootUrl(key: String?): String = if (key == null) PAGE else PAGE + "?p=" + URLEncoder.encode(key, "UTF-8")

    /** JS for the running page: opens [key] through its hook; evaluates to false when the hook is not there yet. */
    fun openInPageJs(key: String): String {
        require(PUBLIC_KEY.matches(key)) { "SharedLink: not a public key" }
        return "(function(){var f=window.__votOpenSharedPassage;if(typeof f!=='function')return false;" +
            "return f('$key')===true;})()"
    }
}
