package com.votreader.sacredui

import android.content.Context
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import io.mockk.mockk
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** #24: the page's first Text size comes from the phone's font size, read through getFontScale. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.VANILLA_ICE_CREAM])
class AppInterfaceFontScaleTest {

    private fun newApp(): AppInterface {
        val context = ApplicationProvider.getApplicationContext<Context>()
        return AppInterface(FakeBridgeHost(activityContext = context), mockk(relaxed = true), mockk(relaxed = true))
    }

    @Test
    fun `getFontScale answers the phone's font size`() {
        RuntimeEnvironment.setFontScale(1.3f)
        assertEquals(1.3f, newApp().getFontScale(), 0.001f)
        RuntimeEnvironment.setFontScale(2.0f)
        assertEquals(2.0f, newApp().getFontScale(), 0.001f)
    }

    @Test
    fun `getFontScale is 1 at the standard size`() {
        RuntimeEnvironment.setFontScale(1.0f)
        assertEquals(1.0f, newApp().getFontScale(), 0.001f)
    }
}
