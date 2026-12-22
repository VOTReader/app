package com.votreader.sacredui

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * U17 — JS↔Kotlin bridge contract.
 *
 * AppInterface's @JavascriptInterface methods ARE the `window.AndroidBridge`
 * surface that the JS PlatformBridge (src/utils/platform-bridge.js → androidImpl)
 * mirrors method-for-method. There was no test pinning that surface, so a
 * rename / removal / signature change on the Kotlin side could silently diverge
 * from the JS callers (a runtime "undefined is not a function" on device only).
 *
 * This reflects the live @JavascriptInterface set and asserts it equals the
 * documented contract below. Add / rename / remove a bridge method ⇒ this test
 * fails until you update BOTH this map AND platform-bridge.js's androidImpl.
 * (The JS side's existence is pinned by platform-bridge.test.js's method asserts;
 * together the two sides can't drift unnoticed.)
 *
 * Pure-JVM (no Robolectric) + reflection only — never instantiates AppInterface,
 * so it needs none of its Activity-coupled constructor deps.
 */
class BridgeContractTest {

    // method name → parameter count. The single source of truth for the bridge.
    private val expectedContract = mapOf(
        "setLightStatusBar" to 1,
        // Reached through setStatusBarTint, which guards for an app installed before it (utils/platform-bridge.js).
        "setLightStatusIcons" to 1,
        "setKeepScreenOn" to 1,
        // setAudioActive is called DIRECTLY (guarded window.AndroidBridge) by
        // src/utils/audio-player.js, not via platform-bridge.js — PlatformBridge
        // module state must not be duplicated into bundle-d. So androidImpl
        // intentionally has no mirror for it.
        "setAudioActive" to 1,
        "onAppReady" to 0,
        "setImmersiveMode" to 1,
        "requestMicPermission" to 0,
        "startAudioSession" to 0,
        "endAudioSession" to 0,
        "nativeRecordStart" to 0,
        "nativeRecordPause" to 0,
        "nativeRecordResume" to 0,
        "nativeRecordAmplitude" to 0,
        "nativeRecordStop" to 0,
        "nativeRecordCancel" to 0,
        // MED 4 (lw-engine-21): let the take go kept, not deleted (a teardown, the sheet gone without a Discard).
        "nativeRecordKeep" to 0,
        // journal-3 2a: the second route to a finished memo, and the handshake that
        // releases it. Both land callerless for one cycle -- the JS call sites arrive
        // with 2a-web -- so this map is what stops them rotting unnoticed meanwhile.
        "nativeReadRecording" to 1,
        "nativeDeleteRecording" to 1,
        // journal-3 2b: enumerate the served memos still on disk, so the JS sweep can
        // recover a memo the app was killed before it could claim. This row was PINNED
        // BEFORE THE IMPLEMENTATION EXISTED (park branch journal3-2b-native, deliberately
        // RED) so the Web Builder's caller and the Kotlin verb agreed on a NAME before
        // either was written. The name keeps the `native` prefix its two siblings use,
        // because PlatformBridge mirrors it verbatim (platform-bridge.js:141-142): JS
        // calls PlatformBridge.nativeListRecordings(), NOT listRecordings, whatever a
        // contract note shortens it to. A caller written against the short name compiles,
        // passes its JS tests against a stub, and fails on device only, as "undefined is
        // not a function" -- exactly the drift this class was created to stop.
        //
        // THE RETURN CONTRACT, one table, both sides. Always a String, never null.
        //
        //   case                                  nativeListRecordings   nativeReadRecording(name)
        //   ------------------------------------  ---------------------  -------------------------
        //   served file JS never claimed          row, see below         base64 of the bytes
        //   no file (swept, or never written)     name absent            null
        //   unreadable (refused name, I/O,        name absent            null
        //     over the size ceiling)
        //   zero bytes (exists, holds nothing)    row with "size": 0     null
        //   looked, directory empty               "[]"                   n/a
        //   could not look (listFiles() null)     "error:list_failed"    n/a
        //
        //   row shape: { "name": <SERVED_NAME>, "size": <Int>, "mtime": <epoch millis> }
        //   mtime is File.lastModified(), WALL CLOCK, and describes the FILE. The claim
        //   ceiling runs on SystemClock.elapsedRealtime() and is invisible here.
        //
        // Two rules the table encodes, both of them "a null must never impersonate a
        // value": an empty directory answers "[]" and a FAILED listing must not be able
        // to say that, so it answers "error:list_failed" -- a String (so the never-null
        // rule holds), which fails JSON.parse-is-an-array on the JS side and lands in
        // "could not enumerate", which is NOT "nothing to recover". And every name in
        // the array has passed resolveServedRecording, so the lister can never offer a
        // row the reader will refuse. The one deliberate asymmetry is the zero-byte
        // file: LISTED with "size": 0 and REFUSED by the reader, which is what lets JS
        // say "that memo is empty" instead of retrying a name forever.
        "nativeListRecordings" to 0,
        // Clear All My Data: every served memo goes (NativeAudioRecorder.clearRecordings). PlatformBridge mirrors it;
        // the web impl is a no-op, since the web keeps no memos on the device.
        "nativeClearRecordings" to 0,
        "saveToFile" to 2,
        // v3 streaming backup — native chunked bridge (BACKUP-STREAMING-PLAN P3).
        "v3ExportOpen" to 1,
        "v3ExportBegin" to 1,
        "v3ExportWriteBlob" to 1,
        "v3ExportChunk" to 1,
        "v3ExportFinish" to 1,
        "v3ImportOpen" to 0,
        "v3ImportBegin" to 0,
        "v3ImportNextBlob" to 0,
        "v3ImportReadChunk" to 1,
        "v3ImportVerify" to 0,
        "v3ImportClose" to 0,
        "getCrashLog" to 0,
        "clearGardenCache" to 0,
        // datasafe 10-05: rolling snapshots outside WebView storage. Called directly
        // (guarded window.AndroidBridge) by src/utils/snapshot-sink.js, like
        // setAudioActive: no platform-bridge.js mirror.
        "snapshotSave" to 1,
        "snapshotList" to 0,
        "snapshotRead" to 1,
        "snapshotClear" to 0,
        // dl-weekly: the weekly copy in Downloads/VOTReader (DownloadsCopy), called
        // directly by src/utils/data-safety.js, guarded.
        "weeklyCopySave" to 1,
        "weeklyCopyStatus" to 0,
        "weeklyCopyClear" to 0,
        // rp-s1: the daily reading-plan reminder (PlanReminder), called directly by
        // src/utils/plan-reminder.js, guarded. JSON in, JSON out.
        "planReminderSet" to 1,
        "planReminderStatus" to 0,
        "planReminderAsk" to 0,
        "planReminderSettings" to 0,
        "planReminderOpened" to 0,
        // sy4-3 song votes: called directly (guarded) by utils/song-votes.js, no platform-bridge mirror.
        "queueSongVote" to 1,
        "songVoteInstallId" to 0,
        // sh1: the phone's share sheet. Mirrored by platform-bridge.js androidImpl
        // (utils/copy-share.js calls PlatformBridge.shareText before navigator.share).
        "shareText" to 1,
        // The Answers share card (AOGCG O6): the PNG the page drew, as base64. Mirrored by platform-bridge.js
        // androidImpl (utils/copy-share.js shareCanvasImage calls PlatformBridge.shareImage).
        "shareImage" to 1,
        "haptic" to 1,
        // Listening item 8, downloaded recordings: called DIRECTLY (guarded
        // window.AndroidBridge) by src/utils/offline-audio.js, the same pattern as
        // setAudioActive, so androidImpl has no mirror. JSON in, JSON out.
        "offlineAudioState" to 0,
        "offlineAudioSave" to 1,
        "offlineAudioRemove" to 1,
        "offlineAudioCancel" to 1,
        "offlineAudioSizes" to 1,
        "offlineAudioCheck" to 0,
        "offlineAudioWifiOnly" to 1,
        // dl-d2: Pause all / Resume all (the saved queue).
        "offlineAudioPause" to 0,
        "offlineAudioResume" to 0,
        // dl-rework: Retry all (the "will try again" list).
        "offlineAudioRetry" to 0,
        // dl-d5: auto-download reads it directly (guarded window.AndroidBridge) in utils/auto-download.js.
        "offlineAudioUnmetered" to 0,
        // m3, the native player: called DIRECTLY (guarded window.AndroidBridge)
        // by src/utils/native-audio.js, the page's stand-in <audio>; no
        // platform-bridge mirror. JSON in; audioJournal answers JSON.
        "audioLoad" to 1,
        "audioPlay" to 0,
        "audioPause" to 0,
        "audioSeek" to 1,
        "audioRate" to 1,
        "audioVolume" to 1,
        // player-1025: the skip step, from audio-player/transport.js setSkipSeconds (guarded window.AndroidBridge).
        "audioSkip" to 1,
        "audioUpcoming" to 1,
        "audioLoop" to 1,
        "audioRelease" to 0,
        "audioJournal" to 0,
        "audioAskNotifications" to 0,
        "audioMeta" to 1,
        "audioPrewarm" to 0,
        // held4 #24: the phone's font size, read DIRECTLY (guarded window.AndroidBridge) by
        // src/utils/phone-text-scale.js once, on a profile that never chose a Text size.
        "getFontScale" to 0
    )

    @Test
    fun `the @JavascriptInterface surface matches the documented JS bridge contract`() {
        // Filter by annotation SIMPLE NAME (string), not the JavascriptInterface
        // class identity — robust against the mockable android.jar's annotation
        // class resolution in the unit-test classpath.
        val actual = AppInterface::class.java.declaredMethods
            .filter { m -> m.annotations.any { it.annotationClass.simpleName == "JavascriptInterface" } }
            .associate { it.name to it.parameterCount }

        assertEquals(
            "AppInterface @JavascriptInterface methods drifted from the window.AndroidBridge " +
                "contract — update platform-bridge.js androidImpl + this map together.",
            expectedContract,
            actual
        )
    }
}
