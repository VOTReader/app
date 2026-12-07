package com.votreader.sacredui

import android.os.Build
import android.os.Bundle
import android.widget.TextView
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * lw-engine-21: the first open of a fresh install on a full disk died in onCreate. Chromium makes
 * app_webview/webview_data.lock the first time a WebView starts in the process, and on a full /data
 * that throws out of the WebView constructor (RuntimeException "Failed to create lock file", seen on
 * vot_play36 in lw-engine-18). The same throw comes from a WebView package that is missing or being
 * updated. A reader got "VOTReader keeps stopping" and nothing else. Now: one plain line, no crash,
 * through every later lifecycle call.
 *
 * The real throw is inside Chromium, which Robolectric does not run; [MainActivity.webViewStartForTest]
 * throws at the same point. The emulator walk proves the real one.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.Q])
class MainActivityWebViewStartFailTest {

    @After fun reset() { MainActivity.webViewStartForTest = null }

    private fun failingStart() {
        MainActivity.webViewStartForTest = {
            throw RuntimeException("Failed to create lock file /data/user/0/com.votreader.sacredui/app_webview/webview_data.lock")
        }
    }

    @Test
    fun `a WebView that cannot start shows one plain line instead of crashing`() {
        failingStart()
        val controller = Robolectric.buildActivity(MainActivity::class.java).create().start().resume().visible()
        val activity = controller.get()
        val root = activity.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
        assertTrue(root is TextView, "the screen must be the plain line, not an empty window; was $root")
        assertEquals(
            MainActivityLogic.webViewStartFailWords(activity.filesDir.usableSpace),
            root.text.toString(),
        )
        assertTrue(root.isClickable, "the line is the way to try again")
    }

    @Test
    fun `the splash lets go when the WebView cannot start`() {
        failingStart()
        val activity = Robolectric.buildActivity(MainActivity::class.java).create().get()
        val vm = androidx.lifecycle.ViewModelProvider(activity)[MainViewModel::class.java]
        assertFalse(vm.splashHolding, "a splash held for a page that never comes covers the line forever")
    }

    @Test
    fun `every later lifecycle call survives a WebView that never started`() {
        failingStart()
        val controller = Robolectric.buildActivity(MainActivity::class.java).create().start().resume().visible()
        controller.pause().saveInstanceState(Bundle()).stop()
        controller.get().onTrimMemory(android.content.ComponentCallbacks2.TRIM_MEMORY_BACKGROUND)
        controller.destroy()
    }

    @Test
    fun `control - a WebView that starts gets the page, not the line`() {
        val activity = Robolectric.buildActivity(MainActivity::class.java).create().start().resume().visible().get()
        val root = activity.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
        assertTrue(root is android.webkit.WebView, "was $root")
    }
}
