package com.votreader.sacredui

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.assertFalse

/** lw-engine-21: the words may say "storage is full" only when the disk really is nearly full. */
class WebViewStartFailWordsTest {
    private val full = MainActivityLogic.webViewStartFailWords(0L)
    private val other = MainActivityLogic.webViewStartFailWords(4L * 1024 * 1024 * 1024)

    @Test fun `a full disk is named as the cause`() {
        assertTrue(full.contains("storage is full"), full)
        assertTrue(full.contains("Free up some space"), full)
    }

    @Test fun `just under the bar is still full, at the bar it is not`() {
        val bar = MainActivityLogic.WEBVIEW_LOW_SPACE_BYTES
        assertEquals(full, MainActivityLogic.webViewStartFailWords(bar - 1))
        assertEquals(other, MainActivityLogic.webViewStartFailWords(bar))
    }

    @Test fun `with room on the disk the words do not blame storage`() {
        assertFalse(other.contains("storage"), other)
        assertTrue(other.contains("Android System WebView"), other)
    }

    @Test fun `an unknown free space (negative) does not blame storage`() {
        assertEquals(other, MainActivityLogic.webViewStartFailWords(-1L))
    }

    @Test fun `both say how to try again`() {
        assertTrue(full.contains("tap here to try again"), full)
        assertTrue(other.contains("tap here to try again"), other)
    }
}
