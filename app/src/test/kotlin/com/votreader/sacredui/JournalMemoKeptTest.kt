package com.votreader.sacredui

import android.Manifest
import android.app.Application
import android.media.MediaMetadataRetriever
import android.media.MediaRecorder
import android.os.Build
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowMediaMetadataRetriever
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import java.io.File
import java.io.RandomAccessFile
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
        ShadowMediaMetadataRetriever.reset()
        File(application.cacheDir, "memo-take").deleteRecursively()
        File(application.cacheDir, "recordings").deleteRecursively()
        recorder = NativeAudioRecorder(application)
    }

    @After
    fun tearDown() {
        recorder.cancel()
        ShadowMediaMetadataRetriever.reset()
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

    @Test
    fun `a kill partway through deleting parts keeps the leftover joined take instead of deleting it`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val joined = File(dir, "joined.m4a").apply { writeBytes(ByteArray(500) { 9 }) }
        ShadowMediaMetadataRetriever.addMetadata(joined.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
        // part-000.m4a was already deleted before the kill; only part-001.m4a remains beside joined.m4a.
        File(dir, "part-001.m4a").writeBytes(ByteArray(200) { 2 })

        var joinCalls = 0
        val next = NativeAudioRecorder(application)
        next.joinParts = { list, out -> joinCalls++; catJoin(list, out) }
        val listing = next.listRecordings()

        assertEquals(0, joinCalls, "a complete readable joined.m4a must be filed directly without re-joining")
        assertEquals(1, served().size, "joined.m4a must be filed as the one take: $listing")
        assertEquals(500L, served()[0].length())
        assertEquals(9.toByte(), served()[0].readBytes()[0])
        assertTrue(parts().isEmpty(), "leftover parts must be removed once joined.m4a is filed")
    }

    @Test
    fun `a leftover readable joined take beside all parts is filed and its parts removed without re-joining`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val joined = File(dir, "joined.m4a").apply { writeBytes(ByteArray(500) { 9 }) }
        ShadowMediaMetadataRetriever.addMetadata(joined.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
        File(dir, "part-000.m4a").writeBytes(ByteArray(300) { 1 })
        File(dir, "part-001.m4a").writeBytes(ByteArray(200) { 2 })

        var joinCalls = 0
        val next = NativeAudioRecorder(application)
        next.joinParts = { list, out -> joinCalls++; catJoin(list, out) }
        next.listRecordings()

        assertEquals(0, joinCalls)
        assertEquals(1, served().size)
        assertEquals(500L, served()[0].length())
        assertEquals(9.toByte(), served()[0].readBytes()[0])
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `joining writes to a temp file and keeps the parts until the joined take is moved into recordings`() {
        var joinOutName: String? = null
        recorder.joinParts = { list, out ->
            joinOutName = out.name
            catJoin(list, out)
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        // Block recordings/ by making it a regular file so moving joined.m4a into recordings/ fails.
        val recDir = File(application.cacheDir, "recordings")
        recDir.deleteRecursively()
        recDir.writeBytes(byteArrayOf(0))

        assertEquals(null, recorder.keep())
        assertTrue(joinOutName != null && joinOutName != "joined.m4a", "join must write to a temp name, got $joinOutName")

        val takeFiles = parts().associateBy { it.name }
        assertTrue(takeFiles.containsKey("joined.m4a"), "joined.m4a must remain in memo-take/ after failed move")
        assertEquals(500L, takeFiles["joined.m4a"]!!.length())
        assertTrue(takeFiles.containsKey("part-000.m4a"), "part-000.m4a must not be deleted before move succeeds")
        assertTrue(takeFiles.containsKey("part-001.m4a"), "part-001.m4a must not be deleted before move succeeds")

        // Unblock recordings/ and recover on the next start.
        recDir.delete()
        ShadowMediaMetadataRetriever.addMetadata(
            takeFiles["joined.m4a"]!!.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000"
        )
        var nextJoinCalls = 0
        val next = NativeAudioRecorder(application)
        next.joinParts = { list, out -> nextJoinCalls++; catJoin(list, out) }
        next.listRecordings()

        assertEquals(0, nextJoinCalls)
        assertEquals(1, served().size)
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `an unreadable leftover joined file beside parts is discarded and the parts are joined instead`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        // No duration metadata registered => MediaMetadataRetriever returns -1 (unreadable/corrupt).
        File(dir, "joined.m4a").writeBytes(ByteArray(50) { 0 })
        File(dir, "joining.m4a.tmp").writeBytes(ByteArray(10) { 0 })
        File(dir, "part-000.m4a").writeBytes(ByteArray(300) { 1 })
        File(dir, "part-001.m4a").writeBytes(ByteArray(200) { 2 })

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(1, served().size)
        assertEquals(500L, served()[0].length())
        assertEquals(1.toByte(), served()[0].readBytes()[0])
        assertEquals(2.toByte(), served()[0].readBytes()[499])
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `a join that fails at Finish reports part 1's actual length instead of the whole take's length`() {
        recorder.joinParts = { _, _ -> false }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(10) { 1 })
        assertTrue(recorder.checkpointForBackground())
        val part0 = parts().single()
        ShadowMediaMetadataRetriever.addMetadata(part0.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "4200")
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(20) { 2 })
        // Part 2 hits the 330 s native backstop so the whole take's length is far larger than part 1's 4200 ms.
        recorder.onRecorderInfo(MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED)

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertEquals(4200L, done.value.durationMs, "fallback must report part 1's actual length, not the whole take")
        assertTrue(done.value.splitPartsFiled, "remaining parts filed in recordings/ must flag immediate page recovery")
        assertEquals(listOf(10L, 20L), served().map { it.length() }.sorted())
    }

    @Test
    fun `a join that fails at Finish with unreadable metadata still falls back to part 1's own length`() {
        recorder.joinParts = { _, _ -> false }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(10) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(20) { 2 })
        recorder.onRecorderInfo(MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED)

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertTrue(
            done.value.durationMs < 60_000L,
            "without header metadata, fallback must report part 1's recorded duration, not ${done.value.durationMs}"
        )
    }

    @Test
    fun `a part whose rename into memo-take fails is copied there so recovery still finds it (LOW 3)`() {
        var renameFailedForTemp = false
        recorder.renameFile = { from, to ->
            if (from.name.startsWith("votrec_")) {
                renameFailedForTemp = true
                false
            } else {
                from.renameTo(to)
            }
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(640) { 6 })
        assertTrue(recorder.checkpointForBackground())

        assertTrue(renameFailedForTemp, "test must exercise a failed rename from cacheDir to memo-take/")
        assertEquals(null, liveTemp(), "votrec_*.m4a must not be left orphaned in cacheDir")
        assertEquals(listOf("part-000.m4a"), parts().map { it.name })
        assertEquals(listOf(640L), parts().map { it.length() })

        // Simulate process kill: a fresh recorder must recover the copied part.
        val listing = NativeAudioRecorder(application).listRecordings()
        assertEquals(1, served().size, "copied part must be recovered on the next start: $listing")
        assertEquals(640L, served()[0].length())
        assertEquals(6.toByte(), served()[0].readBytes()[0])
    }

    @Test
    fun `a part still reaches memo-take via direct copy when every rename fails (LOW 3)`() {
        recorder.renameFile = { _, _ -> false }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(320) { 8 })
        assertTrue(recorder.checkpointForBackground())

        assertEquals(null, liveTemp())
        assertEquals(listOf("part-000.m4a"), parts().map { it.name })
        assertEquals(listOf(320L), parts().map { it.length() })
        assertEquals(8.toByte(), parts()[0].readBytes()[0])
    }

    @Test
    fun `a kept take from an old part is stamped with the current time when filed and survives the 7-day sweep (LOW 4)`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val oldTime = System.currentTimeMillis() - NativeAudioRecorder.RECORDING_TTL_MS - 60_000L
        val oldPart = File(dir, "part-000.m4a").apply {
            writeBytes(ByteArray(512) { 4 })
            setLastModified(oldTime)
        }
        assertTrue(oldPart.lastModified() <= oldTime + 1_000L, "fixture must carry an mtime past the 7-day TTL")

        val beforeFiling = System.currentTimeMillis()
        NativeAudioRecorder(application).listRecordings()
        val filed = served().single()
        assertTrue(
            filed.lastModified() >= beforeFiling - 2_000L,
            "filed take must be stamped with current time, not its old checkpoint mtime (${filed.lastModified()})"
        )

        // A new record tap sweeps recordings/ past 7 days: the freshly filed take must survive.
        val next = NativeAudioRecorder(application)
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(next.start())
        try {
            assertTrue(filed.exists(), "a freshly filed take must not be eaten by the 7-day sweep on start()")
        } finally {
            next.cancel()
        }
    }

    @Test
    fun `stop writes temp, promotes to joined, moves into recordings, and only then deletes parts (LOW 7)`() {
        val events = mutableListOf<String>()
        recorder.joinParts = { list, out ->
            events += "join:${out.name}:parts=${parts().filter { it.name.startsWith("part-") }.size}"
            catJoin(list, out)
        }
        recorder.renameFile = { from, to ->
            val partCount = parts().count { it.name.startsWith("part-") }
            val destKind = if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) "recordings" else to.name
            events += "rename:${from.name}->$destKind:parts=$partCount"
            from.renameTo(to)
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertEquals(
            listOf(
                "join:joining.m4a.tmp:parts=2",
                "rename:joining.m4a.tmp->joined.m4a:parts=2",
                "rename:joined.m4a->recordings:parts=2",
            ),
            events.filter { it.startsWith("join:") || it.contains("joining.m4a.tmp") || it.startsWith("rename:joined.m4a") },
            "parts must remain intact through join, promote, and move into recordings/"
        )
        assertEquals(1, served().size)
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty(), "parts are deleted only after the joined take has moved into recordings/")
    }

    @Test
    fun `failed rename of leftover joined file during recovery keeps joined take and parts intact for retry (LOW 7)`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val joined = File(dir, "joined.m4a").apply { writeBytes(ByteArray(500) { 9 }) }
        ShadowMediaMetadataRetriever.addMetadata(joined.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
        File(dir, "part-000.m4a").writeBytes(ByteArray(300) { 1 })
        File(dir, "part-001.m4a").writeBytes(ByteArray(200) { 2 })

        val blocked = NativeAudioRecorder(application)
        blocked.renameFile = { _, _ -> false }
        assertEquals("[]", blocked.listRecordings())
        assertTrue(served().isEmpty())
        assertEquals(listOf("joined.m4a", "part-000.m4a", "part-001.m4a"), parts().map { it.name })

        // Once rename works again, recovery files joined.m4a and cleans up the leftover parts.
        var joinCalls = 0
        val retry = NativeAudioRecorder(application)
        retry.joinParts = { list, out -> joinCalls++; catJoin(list, out) }
        retry.listRecordings()
        assertEquals(0, joinCalls)
        assertEquals(1, served().size)
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `failed rename of joined file during stop keeps joined take and parts when base64 fallback fails (LOW 7)`() {
        // Produce an over-ceiling joined file so encodeFileToBase64() returns null after rename into recordings/ fails.
        recorder.joinParts = { _, out ->
            RandomAccessFile(out, "rw").use { it.setLength(NativeAudioRecorder.MAX_RECORDING_BYTES + 1) }
            true
        }
        recorder.renameFile = { from, to ->
            if (from.name == "joined.m4a" && to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
            else from.renameTo(to)
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        val res = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Failure>(res)
        assertEquals("read_failed", res.reason)
        assertEquals(listOf("joined.m4a", "part-000.m4a", "part-001.m4a"), parts().map { it.name })
    }

    @Test
    fun `listRecordings reports header duration via MediaMetadataRetriever for recovered takes (LOW 7)`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        File(dir, "part-000.m4a").writeBytes(ByteArray(512) { 5 })

        val next = NativeAudioRecorder(application)
        next.listRecordings()
        val filed = served().single()
        ShadowMediaMetadataRetriever.addMetadata(filed.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "4200")
        val listing = next.listRecordings()
        assertTrue(listing.contains("\"dur\":4200"), "expected dur:4200 in listing: $listing")
    }

    private class SimulatedKill : Error("simulated process kill")

    @Test
    fun `a kill while deleting parts after filing joined take does not file leftovers as a second memo`() {
        recorder.joinParts = catJoin
        recorder.renameFile = { from, to ->
            val ok = from.renameTo(to)
            if (ok && to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) {
                // Process dies right after joined take lands in recordings/, before part cleanup completes.
                throw SimulatedKill()
            }
            ok
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        try {
            recorder.stop()
        } catch (_: SimulatedKill) {
            // Expected simulated kill.
        }
        assertEquals(1, served().size, "joined take already landed in recordings/")
        assertEquals(500L, served()[0].length())
        // Simulate dying partway through deleting parts: delete one part, leave the other behind.
        parts().first { it.name.endsWith("000.m4a") }.delete()
        assertTrue(parts().any { it.name.endsWith("001.m4a") })

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(1, served().size, "leftover parts of an already-filed take must not be filed as a second memo")
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty(), "leftover parts and marker must be cleaned up")
    }

    @Test
    fun `a kill right after writing the filed marker but before moving joined take still recovers the take`() {
        recorder.joinParts = catJoin
        recorder.renameFile = { from, to ->
            if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) {
                throw SimulatedKill()
            }
            from.renameTo(to)
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        try {
            recorder.keep()
        } catch (_: SimulatedKill) {
            // Expected simulated kill right before move into recordings/.
        }
        assertTrue(served().isEmpty(), "move into recordings/ never completed")
        val joined = parts().first { it.name.startsWith("joined") }
        ShadowMediaMetadataRetriever.addMetadata(joined.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(1, served().size, "stale marker from an incomplete move must not discard the unmoved take")
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }
}
