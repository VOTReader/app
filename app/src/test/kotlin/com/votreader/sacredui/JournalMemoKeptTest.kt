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
        File(application.cacheDir, "recordings-meta").deleteRecursively()
        application.cacheDir.listFiles()?.filter { it.name.startsWith("votrec_") }?.forEach { it.delete() }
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
        assertTrue(joinOutName != null && joinOutName!!.endsWith(".tmp"), "join must write to a temp name, got $joinOutName")

        val takeFiles = parts()
        val joinedFile = takeFiles.single { it.name.startsWith("joined-") && it.name.endsWith(".m4a") }
        assertEquals(500L, joinedFile.length())
        assertEquals(
            2,
            takeFiles.count { it.name.startsWith("part-") && it.name.endsWith(".m4a") },
            "parts must not be deleted before move succeeds: ${takeFiles.map { it.name }}"
        )

        // Unblock recordings/ and recover on the next start.
        recDir.delete()
        ShadowMediaMetadataRetriever.addMetadata(
            joinedFile.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000"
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
        assertTrue(parts().size == 1 && Regex("^part-[0-9a-f]+-000\\.m4a$").matches(parts()[0].name))
        assertEquals(listOf(640L), parts().map { it.length() })

        // Simulate process kill: a fresh recorder must recover the copied part.
        val listing = NativeAudioRecorder(application).listRecordings()
        assertEquals(1, served().size, "copied part must be recovered on the next start: $listing")
        assertEquals(640L, served()[0].length())
        assertEquals(6.toByte(), served()[0].readBytes()[0])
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
            events += "join:${out.name.endsWith(".tmp")}:parts=${parts().count { it.name.startsWith("part-") }}"
            catJoin(list, out)
        }
        recorder.renameFile = { from, to ->
            val partCount = parts().count { it.name.startsWith("part-") }
            val fromKind = when {
                from.name.startsWith("joining-") -> "joining"
                from.name.startsWith("joined-") -> "joined"
                else -> from.name
            }
            val destKind = when {
                to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR -> "recordings"
                to.name.startsWith("joined-") -> "joined"
                else -> to.name
            }
            if (fromKind == "joining" || fromKind == "joined") {
                events += "rename:$fromKind->$destKind:parts=$partCount"
            }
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
                "join:true:parts=2",
                "rename:joining->joined:parts=2",
                "rename:joined->recordings:parts=2",
            ),
            events,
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
            if (from.name.startsWith("joined-") && to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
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
        assertEquals(1, parts().count { it.name.startsWith("joined-") })
        assertEquals(2, parts().count { it.name.startsWith("part-") })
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

    @Test
    fun `a new take checkpoint does not overwrite an unmoved old single-part leftover and recovery files both takes`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        // Old-style leftover from a prior take whose move into recordings/ failed.
        File(dir, "part-000.m4a").writeBytes(ByteArray(111) { 1 })

        recorder.renameFile = { from, to ->
            if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
            else from.renameTo(to)
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(222) { 2 })
        assertTrue(recorder.checkpointForBackground())

        // Both the old leftover and the new take's part must coexist in memo-take/.
        assertEquals(listOf(111L, 222L), parts().map { it.length() }.sorted())

        // Process killed: a fresh recorder recovers both takes separately.
        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(listOf(111L, 222L), served().map { it.length() }.sorted())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `recovery of an old joined take deletes only its own parts and still recovers a separate new take`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val oldJoined = File(dir, "joined.m4a").apply { writeBytes(ByteArray(500) { 9 }) }
        ShadowMediaMetadataRetriever.addMetadata(oldJoined.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
        File(dir, "part-000.m4a").writeBytes(ByteArray(300) { 1 })

        recorder.renameFile = { from, to ->
            if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
            else from.renameTo(to)
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(400) { 4 })
        assertTrue(recorder.checkpointForBackground())

        // Process killed: recovery files old joined.m4a (deleting only old part-000.m4a) AND files the new take (400 B).
        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(listOf(400L, 500L), served().map { it.length() }.sorted())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `recovery handles distinct take ids and legacy part-NNN files each as their own take`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        // Legacy take (build before per-take ids) — distinct bytes per part to prove part order is preserved.
        File(dir, "part-000.m4a").writeBytes(ByteArray(100) { 1 })
        File(dir, "part-001.m4a").writeBytes(ByteArray(50) { 7 })
        // Take aaaa — distinct bytes per part too.
        File(dir, "part-aaaa11112222-000.m4a").writeBytes(ByteArray(200) { 2 })
        File(dir, "part-aaaa11112222-001.m4a").writeBytes(ByteArray(60) { 8 })
        // Take bbbb
        File(dir, "part-bbbb33334444-000.m4a").writeBytes(ByteArray(300) { 3 })

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        val files = served()
        assertEquals(listOf(150L, 260L, 300L), files.map { it.length() }.sorted())
        val byLen = files.associateBy { it.length() }
        val legacyBytes = byLen[150L]!!.readBytes()
        assertEquals(1.toByte(), legacyBytes[0])
        assertEquals(1.toByte(), legacyBytes[99])
        assertEquals(7.toByte(), legacyBytes[100])
        assertEquals(7.toByte(), legacyBytes[149])
        val takeABytes = byLen[260L]!!.readBytes()
        assertEquals(2.toByte(), takeABytes[0])
        assertEquals(8.toByte(), takeABytes[259])
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `when every rename fails, part copy never writes directly to a part file and keeps the original in cacheDir`() {
        recorder.renameFile = { _, _ -> false }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(320) { 8 })
        assertTrue(recorder.checkpointForBackground())

        // No non-atomic direct copy to memo-take/part-*; original stays intact in cacheDir.
        assertTrue(parts().isEmpty(), "direct copy must not write a non-atomic part file when temp rename fails")
        val orig = liveTemp()
        assertTrue(orig != null && orig.length() == 320L, "original votrec_*.m4a must remain intact in cacheDir")

        // On recovery after kill, a readable finished votrec_*.m4a in cacheDir is still recovered.
        ShadowMediaMetadataRetriever.addMetadata(orig!!.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "3000")
        val next = NativeAudioRecorder(application)
        next.listRecordings()
        assertEquals(listOf(320L), served().map { it.length() })
        assertEquals(8.toByte(), served()[0].readBytes()[0])
        assertFalse(orig.exists())
    }

    @Test
    fun `an unreadable truncated part in memo-take is not filed while an original votrec temp file still exists`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val goodPart = File(dir, "part-000.m4a").apply { writeBytes(ByteArray(300) { 1 }) }
        ShadowMediaMetadataRetriever.addMetadata(goodPart.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "3000")
        // Truncated half-copy with no valid MPEG-4 duration metadata:
        File(dir, "part-001.m4a").writeBytes(ByteArray(50) { 0 })
        // Intact readable original still sitting in cacheDir:
        val orig = File(application.cacheDir, "votrec_orig.m4a").apply { writeBytes(ByteArray(200) { 2 }) }
        ShadowMediaMetadataRetriever.addMetadata(orig.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "2000")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(
            listOf(200L, 300L),
            served().map { it.length() }.sorted(),
            "unreadable half-copied part must not be filed while original exists; readable part and original are kept"
        )
        assertTrue(parts().isEmpty())
        assertFalse(orig.exists())
    }

    @Test
    fun `a recovered take preserves its original recording time in recordedAt while mtime is stamped for the sweep`() {
        val dir = File(application.cacheDir, "memo-take").apply { mkdirs() }
        val oldTime = System.currentTimeMillis() - NativeAudioRecorder.RECORDING_TTL_MS - 60_000L
        val oldPart = File(dir, "part-000.m4a").apply {
            writeBytes(ByteArray(512) { 4 })
            setLastModified(oldTime)
        }
        val recordedAt = oldPart.lastModified()
        val beforeFiling = System.currentTimeMillis()

        val next = NativeAudioRecorder(application)
        val listing = next.listRecordings()
        val filed = served().single()
        assertTrue(filed.lastModified() >= beforeFiling - 2_000L, "mtime must still be stamped now for the 7-day sweep")
        assertTrue(
            listing.contains("\"recordedAt\":$recordedAt"),
            "listing row must carry the original recording time ($recordedAt): $listing"
        )
        assertTrue(next.deleteRecording(filed.name))
        assertFalse(
            File(File(application.cacheDir, NativeAudioRecorder.RECORDINGS_META_DIR), "${filed.name}.ts").exists(),
            "deleteRecording must clean up the timestamp sidecar"
        )
    }

    @Test
    fun `a kill before move when joining-to-joined rename failed does not delete the take (LOW 1)`() {
        recorder.joinParts = catJoin
        recorder.renameFile = { from, to ->
            when {
                from.name.startsWith("joining-") && to.name.startsWith("joined-") -> false
                to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR -> throw SimulatedKill()
                else -> from.renameTo(to)
            }
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        try {
            recorder.keep()
        } catch (_: SimulatedKill) {
            // Killed after writing filed-<id>.done for joining-<id>.m4a.tmp, before move into recordings/.
        }
        assertTrue(served().isEmpty(), "move into recordings/ never happened")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(1, served().size, "stale marker with missing target in recordings/ must not delete the parts")
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `a failed part delete keeps the filed marker so recovery cleans up instead of filing a duplicate (LOW 1)`() {
        recorder.joinParts = catJoin
        recorder.deleteFile = { f ->
            if (f.name.endsWith("001.m4a")) false else f.delete()
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertEquals(1, served().size)
        assertEquals(500L, served()[0].length())
        assertTrue(parts().any { it.name.endsWith("001.m4a") }, "part-001 remained after failed delete")
        assertTrue(parts().any { it.name.startsWith("filed-") && it.name.endsWith(".done") }, "marker must stay while a part remains")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(1, served().size, "leftover part must be cleaned up, not filed as a duplicate")
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `base64 fallback writes no marker and deletes parts before deleting the joined file last (LOW 2)`() {
        val deletedOrder = mutableListOf<String>()
        var markerSeenDuringCleanup = false
        recorder.joinParts = catJoin
        recorder.renameFile = { from, to ->
            if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
            else from.renameTo(to)
        }
        recorder.deleteFile = { f ->
            if (parts().any { it.name.startsWith("filed-") }) markerSeenDuringCleanup = true
            deletedOrder += when {
                f.name.startsWith("part-") -> "part"
                f.name.startsWith("joined-") -> "joined"
                else -> f.name
            }
            f.delete()
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertTrue(done.value.base64 != null && done.value.fileName == null)
        assertFalse(markerSeenDuringCleanup, "base64 fallback must not write a filed marker")
        assertEquals(listOf("part", "part", "joined"), deletedOrder, "parts must be deleted before the joined file")
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `a kill partway through base64 fallback part deletion keeps the complete joined file for recovery (LOW 2)`() {
        recorder.joinParts = catJoin
        recorder.renameFile = { from, to ->
            if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
            else from.renameTo(to)
        }
        recorder.deleteFile = { f ->
            if (f.name.endsWith("001.m4a")) throw SimulatedKill()
            f.delete()
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        var killed = false
        try {
            recorder.stop()
        } catch (_: SimulatedKill) {
            killed = true
        }
        assertTrue(killed, "simulated kill must trigger during part deletion")
        assertFalse(parts().any { it.name.startsWith("filed-") }, "no marker on base64 fallback path")
        val joined = parts().single { it.name.startsWith("joined-") }
        ShadowMediaMetadataRetriever.addMetadata(joined.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertEquals(1, served().size, "complete joined take must survive a kill during base64 cleanup")
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `sweep, clearRecordings, and malformed timestamp sidecars behave safely (LOW 5)`() {
        val recDir = File(application.cacheDir, NativeAudioRecorder.RECORDINGS_DIR).apply { mkdirs() }
        val metaDir = File(application.cacheDir, NativeAudioRecorder.RECORDINGS_META_DIR).apply { mkdirs() }
        val oldMs = System.currentTimeMillis() - NativeAudioRecorder.RECORDING_TTL_MS - 60_000L

        val staleName = "11111111-1111-1111-1111-111111111111.m4a"
        val freshName = "22222222-2222-2222-2222-222222222222.m4a"
        val orphanTs = File(metaDir, "33333333-3333-3333-3333-333333333333.m4a.ts").apply { writeText("1700000000000") }
        val staleRec = File(recDir, staleName).apply { writeBytes(ByteArray(16) { 1 }); setLastModified(oldMs) }
        val staleTs = File(metaDir, "$staleName.ts").apply { writeText("1700000000000") }
        File(recDir, freshName).writeBytes(ByteArray(16) { 2 })
        val freshTs = File(metaDir, "$freshName.ts").apply { writeText("not-a-number") }

        // Malformed .ts is ignored (omits recordedAt on that row) without breaking listRecordings().
        val listing = recorder.listRecordings()
        assertTrue(listing.contains(freshName))
        assertTrue(listing.substringAfter(staleName).substringBefore("}").contains("\"recordedAt\":1700000000000"))
        assertFalse(listing.substringAfter(freshName).substringBefore("}").contains("\"recordedAt\":"))

        // start() sweep removes the expired recording, its sidecar, and the orphaned sidecar, leaving fresh ones.
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        recorder.cancel()
        assertFalse(staleRec.exists())
        assertFalse(staleTs.exists())
        assertFalse(orphanTs.exists())
        assertTrue(freshTs.exists())

        // Empty .ts also omits recordedAt safely, and clearRecordings() removes remaining sidecars.
        freshTs.writeText("")
        assertFalse(recorder.listRecordings().contains("\"recordedAt\":"))
        recorder.clearRecordings()
        assertFalse(freshTs.exists())
    }

    @Test
    fun `a leftover part after failed delete is not re-filed even after the page deletes the served file`() {
        recorder.joinParts = catJoin
        recorder.deleteFile = { f -> if (f.name.endsWith("001.m4a")) false else f.delete() }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        val servedName = done.value.fileName!!
        // The page fetches, commits to IndexedDB, and releases the served file before the next recovery.
        assertTrue(recorder.deleteRecording(servedName))
        assertTrue(served().isEmpty())
        assertTrue(parts().any { it.name.endsWith("001.m4a") })

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertTrue(served().isEmpty(), "leftover part must be discarded, not filed as a duplicate after deleteRecording")
        assertTrue(parts().isEmpty(), "leftover part and moved marker must both be cleaned up")
    }

    @Test
    fun `a kill during part deletion does not re-file leftovers after a 7-day sweep removes the filed take`() {
        recorder.joinParts = catJoin
        recorder.deleteFile = { f ->
            if (f.name.endsWith("001.m4a")) throw SimulatedKill()
            f.delete()
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        try {
            recorder.keep()
        } catch (_: SimulatedKill) {
            // Killed partway through deleting parts after the joined take landed in recordings/.
        }
        val filed = served().single()
        filed.setLastModified(System.currentTimeMillis() - NativeAudioRecorder.RECORDING_TTL_MS - 60_000L)

        // Next start >7 days later: start() sweeps recordings/ first, then runs recoverLeftoverTake().
        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(next.start())
        try {
            assertTrue(served().isEmpty(), "sweep-deleted take must not have its leftover part re-filed as a new memo")
            assertTrue(parts().isEmpty(), "leftover part and moved marker must be cleaned up")
        } finally {
            next.cancel()
        }
    }

    @Test
    fun `a kill during base64 fallback after joining-to-joined rename failed still recovers the readable temp file`() {
        recorder.joinParts = { list, out ->
            val ok = catJoin(list, out)
            ShadowMediaMetadataRetriever.addMetadata(out.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
            ok
        }
        recorder.renameFile = { from, to ->
            when {
                from.name.startsWith("joining-") && to.name.startsWith("joined-") -> false
                to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR -> false
                else -> from.renameTo(to)
            }
        }
        recorder.deleteFile = { f ->
            if (f.name.endsWith("001.m4a")) throw SimulatedKill()
            f.delete()
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        var killed = false
        try {
            recorder.stop()
        } catch (_: SimulatedKill) {
            killed = true
        }
        assertTrue(killed)
        assertTrue(parts().any { it.name.startsWith("joining-") && it.name.endsWith(".m4a.tmp") })
        assertFalse(parts().any { it.name.endsWith("000.m4a") }, "part-000 was already deleted before the kill")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        // After promoting joining-<id>.m4a.tmp -> joined-<id>.m4a, register duration on the promoted path too.
        val promotedPath = File(
            File(application.cacheDir, "memo-take"),
            parts().single { it.name.startsWith("joining-") }.name
                .replaceFirst("joining-", "joined-")
                .removeSuffix(".tmp")
        ).path
        ShadowMediaMetadataRetriever.addMetadata(promotedPath, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
        next.listRecordings()

        assertEquals(1, served().size, "readable joining-*.m4a.tmp must be promoted and filed, not deleted")
        assertEquals(500L, served()[0].length())
        assertTrue(parts().isEmpty())
    }

    @Test
    fun `base64 fallback deletes joined file and marks moved-base64 when a part delete fails so recovery drops leftovers`() {
        recorder.joinParts = { list, out ->
            val ok = catJoin(list, out)
            val promotedPath = File(out.parentFile, out.name.replaceFirst("joining-", "joined-").removeSuffix(".tmp")).path
            ShadowMediaMetadataRetriever.addMetadata(out.path, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
            ShadowMediaMetadataRetriever.addMetadata(promotedPath, MediaMetadataRetriever.METADATA_KEY_DURATION, "5000")
            ok
        }
        recorder.renameFile = { from, to ->
            if (to.parentFile?.name == NativeAudioRecorder.RECORDINGS_DIR) false
            else from.renameTo(to)
        }
        recorder.deleteFile = { f ->
            if (f.name.endsWith("001.m4a")) false else f.delete()
        }
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.start())
        say(ByteArray(300) { 1 })
        assertTrue(recorder.checkpointForBackground())
        assertIs<NativeAudioRecorder.Result.Success<Unit>>(recorder.resume())
        say(ByteArray(200) { 2 })

        val done = recorder.stop()
        assertIs<NativeAudioRecorder.Result.Success<NativeAudioRecorder.RecordingResult>>(done)
        assertTrue(done.value.base64 != null && done.value.fileName == null)
        assertFalse(parts().any { it.name.startsWith("joined-") }, "joined file must be deleted once base64 is in hand")
        assertTrue(parts().any { it.name.endsWith("001.m4a") }, "part-001 failed to delete")
        val marker = parts().singleOrNull { it.name.startsWith("filed-") && it.name.endsWith(".done") }
        assertEquals("moved:base64", marker?.readText()?.trim(), "leftover parts must be marked moved:base64")

        val next = NativeAudioRecorder(application)
        next.joinParts = catJoin
        next.listRecordings()

        assertTrue(served().isEmpty(), "next recovery must not file a duplicate take or leftover part")
        assertTrue(parts().isEmpty(), "next recovery must delete leftover part and marker")
    }
}
