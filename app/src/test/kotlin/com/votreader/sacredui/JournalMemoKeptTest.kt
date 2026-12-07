package com.votreader.sacredui

import android.Manifest
import android.app.Application
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

/**
 * MED 4 (lw-engine-21 piece 3, review-audio): on Android, closing the app mid-take deleted the voice memo. release()
 * (MainViewModel.onCleared) and the activity teardown called cancel(), which stopped the recorder and deleted the file;
 * there is no draft on Android (platform-bridge.js nativeRecordSnapshot is null). Record, Home, swipe from Recents:
 * gone, and the Journal Hub offered nothing back. Only the reader's own Discard may delete a take.
 *
 * Robolectric's MediaRecorder writes nothing, so a test puts bytes where the recorder would have.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.Q])
class JournalMemoKeptTest {

    private lateinit var application: Application
    private lateinit var recorder: NativeAudioRecorder

    @Before
    fun setup() {
        application = ApplicationProvider.getApplicationContext()
        shadowOf(application).grantPermissions(Manifest.permission.RECORD_AUDIO)
        File(application.cacheDir, "memo-take").deleteRecursively()
        File(application.cacheDir, "recordings").deleteRecursively()
        recorder = NativeAudioRecorder(application)
    }

    @After
    fun tearDown() {
        recorder.cancel()
    }

    private fun served(): List<File> = File(application.cacheDir, "recordings").listFiles()?.filter { it.isFile }.orEmpty()
    private fun liveTemp(): File? = application.cacheDir.listFiles()?.firstOrNull { it.name.startsWith("votrec_") }
    private fun parts(): List<File> = File(application.cacheDir, "memo-take").listFiles()?.filter { it.isFile }?.sortedBy { it.name }.orEmpty()
    /** A join that concatenates bytes: MediaMuxer does nothing under Robolectric; the real one is walked on the emulator. */
    private val catJoin: (List<File>, File) -> Boolean = { list, out -> out.writeBytes(list.fold(ByteArray(0)) { a, f -> a + f.readBytes() }); true }

    /** Record [bytes] into the live part. */
    private fun say(bytes: ByteArray) { liveTemp()!!.writeBytes(bytes) }

    @Test
    fun `the app closing mid-take keeps the memo, filed for the page to offer back`() {
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        liveTemp()!!.writeBytes(ByteArray(4096) { 7 })
        recorder.release()   // MainViewModel.onCleared: the app closed
        val kept = served()
        assertEquals(1, kept.size, "the take the reader never discarded was deleted")
        assertEquals(4096L, kept[0].length())
        assertTrue(recorder.listRecordings().contains(kept[0].name), "the page's recovery lists it")
    }

    @Test
    fun `a take a killed app left on disk is listed for the page`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        File(dir, "part-000.m4a").writeBytes(ByteArray(2048) { 1 })
        val listing = NativeAudioRecorder(application).listRecordings()   // a fresh process's recorder, as the page asks
        assertEquals(1, served().size, "the part a killed app finished stayed out of reach: $listing")
        assertTrue(listing.contains(served()[0].name))
    }

    @Test
    fun `leaving the screen finishes the take so far into a part, which a kill in the background keeps`() {
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(1000) { 1 })
        assertTrue(recorder.checkpointForBackground(), "a live memo pauses as the app leaves the screen, and the page is told")
        assertEquals(listOf(1000L), parts().map { it.length() }, "the take so far is on disk as a finished part")
        assertFalse(recorder.checkpointForBackground(), "a memo already stopped is not stopped again")
        // The process is killed here: nothing runs. The next process's recorder finds it.
        val next = NativeAudioRecorder(application)
        val listing = next.listRecordings()
        assertEquals(1, served().size, listing)
        assertEquals(1000L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `Resume after leaving the screen records the next part, and Finish joins them into one memo`() {
        recorder.joinParts = catJoin
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })
        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        val name = done.value.fileName!!
        val f = File(application.cacheDir, "recordings/$name")
        assertEquals(500L, f.length(), "both parts, in order, in the one memo")
        assertEquals(1.toByte(), f.readBytes()[0]); assertEquals(2.toByte(), f.readBytes()[499])
        assertTrue(parts().isEmpty(), "the parts are gone once joined")
    }

    @Test
    fun `a reader who paused before leaving gets no second Paused and the take is still kept in parts`() {
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(64) { 3 })
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.pause())
        assertFalse(recorder.checkpointForBackground(), "the page already shows Paused")
        assertEquals(1, parts().size)
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
    }

    @Test
    fun `the reader's Discard deletes the take, every part and the live file`() {
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(64) { 3 })
        recorder.checkpointForBackground()
        recorder.resume()
        say(ByteArray(64) { 4 })
        recorder.cancel()
        assertTrue(parts().isEmpty())
        assertTrue(served().isEmpty())
        assertEquals(null, liveTemp())
    }

    @Test
    fun `a join that fails loses nothing and every part is filed on its own`() {
        recorder.joinParts = { _, _ -> false }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(10) { 1 })
        recorder.checkpointForBackground()
        recorder.resume()
        say(ByteArray(20) { 2 })
        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertEquals(listOf(10L, 20L), served().map { it.length() }.sorted())
    }

    @Test
    fun `a new take keeps one still in progress rather than throwing it away`() {
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(77) { 5 })
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        assertEquals(listOf(77L), served().map { it.length() })
    }

    @Test
    fun `the page asking for leftovers mid-take does not take the live take's parts`() {
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(40) { 1 })
        recorder.checkpointForBackground()
        recorder.listRecordings()
        assertTrue(served().isEmpty(), "the take in progress was filed as a leftover")
        assertEquals(1, parts().size)
    }

    @Test
    fun `a teardown keeps the take and only the page's Discard cancels it`() {
        val audio = mockk<NativeAudioRecorder>(relaxed = true)
        val vm = mockk<MainViewModel>(relaxed = true)
        every { vm.audioRecorder } returns audio
        every { vm.audioFocusRequest } returns null
        every { audio.keep() } returns "abc.m4a"
        val app = AppInterface(FakeBridgeHost(), mockk(relaxed = true), vm)
        app.stopAudioCaptureForTeardown()
        verify(exactly = 1) { audio.keep() }
        verify(exactly = 0) { audio.cancel() }
        assertEquals("abc.m4a", app.nativeRecordKeep())
        every { audio.keep() } returns null
        assertEquals("", app.nativeRecordKeep())
        app.nativeRecordCancel()
        verify(exactly = 1) { audio.cancel() }
    }
}
