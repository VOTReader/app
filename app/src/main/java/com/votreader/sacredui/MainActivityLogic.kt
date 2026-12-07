package com.votreader.sacredui

/**
 * T5 — pure helpers extracted from MainActivity so they can be unit-tested.
 *
 * Both functions are framework-free (no Android imports), so plain JUnit
 * exercises them and JaCoCo instruments them without Robolectric. MainActivity
 * passes in the framework-derived inputs (display density, System.currentTime-
 * Millis()) and applies the result; the decision math lives here.
 */
object MainActivityLogic {

    /** lw-engine-21: below this much free space on /data a WebView that cannot start is blamed on the full disk. */
    const val WEBVIEW_LOW_SPACE_BYTES = 64L * 1024 * 1024

    /**
     * The one line a reader sees when the WebView cannot start (Chromium cannot make webview_data.lock on a
     * full disk, or the WebView package is missing or being updated). [freeBytes] is /data's usable space;
     * a negative value means it could not be read, and then storage is not blamed.
     */
    fun webViewStartFailWords(freeBytes: Long): String =
        if (freeBytes in 0 until WEBVIEW_LOW_SPACE_BYTES)
            "Your phone's storage is full, so VOTReader can't open. Free up some space, then tap here to try again."
        else
            "VOTReader can't open because Android System WebView didn't start. Restart your phone or update Android System WebView, then tap here to try again."

    /**
     * Convert a device-pixel tap coordinate to CSS px. The WebView reports the
     * document at `density * scale` physical px per CSS px, so both factors
     * divide out. [scale] is the app-normalized WebView scale (vm.currentScale;
     * 1.0 == no zoom). Zoom is disabled today (setSupportZoom(false), the zoom bridge
     * retired, index.html user-scalable=no), so scale is 1.0 in practice and this
     * reduces to deviceX / density — accounting for scale keeps the tap hit-test
     * correct if zoom is ever re-enabled instead of silently off by the
     * scale factor. Returns null on a non-positive density OR scale so the tap is
     * dropped rather than emitting Infinity/NaN coordinates (which would hit-test
     * the wrong annotation). [scale] defaults to 1.0 for callers that never zoom.
     */
    fun deviceToCssPx(
        deviceX: Float,
        deviceY: Float,
        density: Float,
        scale: Float = 1f
    ): Pair<Float, Float>? {
        if (density <= 0f || scale <= 0f) return null
        val effective = density * scale
        return Pair(deviceX / effective, deviceY / effective)
    }

    /** Outcome of a renderer-crash recovery decision. */
    data class RecoveryDecision(
        val firstRecoveryMs: Long,
        val renderRecoveryCount: Int,
        val showRetryView: Boolean
    )

    /**
     * Decide how to update the renderer-crash recovery counter when the WebView
     * renderer dies. A crash more than [windowMs] after the first one resets the
     * window; the (maxRecoveries+1)-th crash within the window trips the retry
     * view. Mirrors the inline math in MainActivity.onRenderProcessGone exactly
     * (default 60s window, retry after the 3rd crash).
     */
    fun decideRecovery(
        prevFirstMs: Long,
        prevCount: Int,
        now: Long,
        windowMs: Long = 60_000L,
        maxRecoveries: Int = 2
    ): RecoveryDecision {
        val reset = prevFirstMs == 0L || now - prevFirstMs > windowMs
        val baseFirst = if (reset) now else prevFirstMs
        val baseCount = if (reset) 0 else prevCount
        val newCount = baseCount + 1
        return RecoveryDecision(baseFirst, newCount, newCount > maxRecoveries)
    }

    /**
     * Classify the evaluateJavascript result of window.handleAndroidBack():
     * true when JS consumed the hardware back press (closed a sheet, popped
     * fromLetterStack, navigated to a parent screen), false when MainActivity
     * should finish().
     *
     * DUAL ENCODING: evaluateJavascript JSON-encodes the JS return value, so
     * the SAME logical answer arrives in two shapes depending on what the JS
     * function returns — a JS string "true" arrives as `"true"` (quoted),
     * while a JS boolean true arrives as `true` (unquoted). The JS side
     * returns the string today, but a refactor to a bare boolean must not
     * silently break the contract (the app would exit despite JS consuming
     * the press) — so both encodings are accepted. Everything else ("false"
     * either encoding, "null" when the handler is missing, a Kotlin null
     * result) means not-consumed.
     */
    fun isBackPressConsumed(result: String?): Boolean =
        result == "\"true\"" || result == "true"

    /**
     * The onTrimMemory level at/above which MainActivity prunes the WebView's
     * in-memory resource cache. Mirrors ComponentCallbacks2.TRIM_MEMORY_MODERATE
     * (a frozen platform constant == 60), kept as a literal here so this module
     * stays framework-free (no android import) and JaCoCo-instrumentable.
     */
    const val TRIM_MEMORY_MODERATE_LEVEL = 60

    /** ComponentCallbacks2.TRIM_MEMORY_BACKGROUND (a frozen platform constant == 40). */
    const val TRIM_MEMORY_BACKGROUND_LEVEL = 40

    /** Android 14 (UPSIDE_DOWN_CAKE): from here onTrimMemory sends only UI_HIDDEN(20) and BACKGROUND(40). */
    const val SDK_TRIM_LEVELS_REDUCED = 34

    /**
     * Decide whether an onTrimMemory([level]) signal is severe enough to drop
     * the WebView's in-memory resource cache. Up to Android 13 ([sdkInt] < 34):
     * true only at TRIM_MEMORY_MODERATE (60) and above — the background
     * LRU-midpoint / COMPLETE(80) states — so the lighter background signals
     * (UI_HIDDEN 20, BACKGROUND 40) and every foreground RUNNING_* level
     * (5/10/15) are left alone: clearing the cache while the app is still
     * interactive would only cost re-fetch jank for no pressure win.
     * Android 14+ never sends 60 or 80 (sweep W71: the release never ran there),
     * so BACKGROUND (40, the process joined the cached list) is the release
     * point; UI_HIDDEN (20) still is not, so a quick app switch keeps its caches.
     * Assets are local (WebViewAssetLoader) so a background drop is cheap to
     * repopulate on the next foregrounding.
     */
    fun shouldTrimWebViewCache(level: Int, sdkInt: Int): Boolean =
        level >= if (sdkInt >= SDK_TRIM_LEVELS_REDUCED) TRIM_MEMORY_BACKGROUND_LEVEL else TRIM_MEMORY_MODERATE_LEVEL

    /** Source crop + final thumbnail dimensions for a screenshot capture. */
    data class ScreenshotGeometry(
        val topCropPx: Int,
        val destWidth: Int,
        val destHeight: Int
    )

    /**
     * Geometry for a single-allocation screenshot: PixelCopy accepts a source
     * Rect and scales it into whatever Bitmap it's given, so the nav-bar crop
     * AND the maxDim downscale both happen inside the hardware copy — the
     * full-resolution and cropped intermediate bitmaps the old pipeline
     * allocated (up to ~3 concurrent copies of the screen) are never needed.
     * MainActivity turns [topCropPx] into the srcRect top edge and allocates
     * the dest Bitmap at [destWidth]×[destHeight].
     *
     * Mirrors the old inline math exactly: crop clamped to leave ≥1 source
     * row, aspect preserved, dims floor()ed then clamped to ≥1 (so a
     * degenerate maxDim still yields a 1×1 capture rather than a crash).
     * Returns null when the view has no drawable area (zero/negative size).
     */
    fun screenshotGeometry(
        viewWidth: Int,
        viewHeight: Int,
        topCropDp: Int,
        density: Float,
        maxDim: Int
    ): ScreenshotGeometry? {
        if (viewWidth <= 0 || viewHeight <= 0) return null
        // The crop leaves at least one row (coerceIn to viewHeight - 1), so srcH >= 1.
        val topCropPx = (topCropDp * density).toInt().coerceIn(0, viewHeight - 1)
        val srcH = viewHeight - topCropPx
        val longest = maxOf(viewWidth, srcH)
        val scale = if (longest > maxDim) maxDim.toFloat() / longest else 1f
        return ScreenshotGeometry(
            topCropPx,
            (viewWidth * scale).toInt().coerceAtLeast(1),
            (srcH * scale).toInt().coerceAtLeast(1)
        )
    }

    /**
     * Decide what (if anything) MainActivity's WebViewClient should Timber-log
     * from an onReceivedHttpError callback. HTTP-level failures (404/500) never
     * fire onReceivedError, so a Garden image URL that fell through
     * gardenCache.intercept() to the WebView's own load used to fail SILENTLY.
     *
     * Returns a message ONLY when [isGardenHost] (MainActivity computes that
     * via GardenImageCache.hostAllowed — the same U7 allowlist the fetch path
     * uses, so the fetch gate and the log gate can never drift apart) and the
     * message names ONLY host + status: the full URL can carry signed query
     * params (rscd tokens) that don't belong in the log. Every other host
     * returns null — logging all sub-resource HTTP errors would spam the log
     * with failures the app can't act on. Pure diagnostic; no UX change (the
     * WebView still renders its own error surface).
     */
    fun gardenHttpErrorLogMessage(
        isGardenHost: Boolean,
        host: String?,
        statusCode: Int
    ): String? =
        if (isGardenHost) "Garden asset HTTP $statusCode for host ${host ?: "<unknown>"}" else null

    /**
     * ds5 s42.3: the WebView cache is cleared only on the first launch after an install or update,
     * when the old cached modules would be served; an ordinary cold start keeps it. Daily builds can
     * keep their versionCode, so the stamp carries the package's lastUpdateTime too.
     */
    fun webCacheStamp(versionCode: Long, lastUpdateTime: Long): String = "$versionCode:$lastUpdateTime"

    fun shouldClearWebCache(previous: String?, current: String): Boolean = previous != current
}
