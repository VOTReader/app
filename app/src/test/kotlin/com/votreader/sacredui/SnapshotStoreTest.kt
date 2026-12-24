package com.votreader.sacredui

import org.json.JSONArray
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import android.os.Build
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.util.Calendar
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * SnapshotStore (datasafe 2026-10-05): the rolling snapshots kept outside the
 * WebView's storage. Robolectric only for org.json; the store itself is plain
 * file I/O on a temp dir.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [Build.VERSION_CODES.Q])
class SnapshotStoreTest {

    private lateinit var dir: File
    private lateinit var store: SnapshotStore

    @Before fun setUp() {
        dir = Files.createTempDirectory("snaps").toFile()
        store = SnapshotStore(File(dir, "snapshots"))
    }

    @After fun tearDown() { dir.deleteRecursively() }

    private fun at(y: Int, m: Int, d: Int, h: Int = 12): Long =
        Calendar.getInstance().apply { clear(); set(y, m - 1, d, h, 0, 0) }.timeInMillis

    /** A snapshot's shape: the page always hands over a JSON object with its stores. */
    private fun j(v: String) = """{"app":"VOTReader","stores":{"v":"$v"}}"""

    /** A snapshot as the page handed it over: without the number a save puts at its head. */
    private fun plain(text: String) = text.replace(Regex("^\\{\"seq\":\\d+,"), "{")
    private fun read(name: String?) = plain(store.read(name))

    private fun names(): List<String> {
        val arr = JSONArray(store.listJson())
        return (0 until arr.length()).map { arr.getJSONObject(it).getString("name") }
    }

    @Test fun `save then list and read round-trips, newest first`() {
        assertTrue(store.save(j("1"), at(2026, 10, 1)))
        assertTrue(store.save(j("2"), at(2026, 10, 2)))
        val n = names()
        assertEquals(listOf("snap-20261002-120000.json", "snap-20261001-120000.json"), n)
        assertEquals(j("2"), read(n[0]))
        assertEquals(at(2026, 10, 2), JSONArray(store.listJson()).getJSONObject(0).getLong("at"))
    }

    @Test fun `refuses empty, blank and oversized snapshots`() {
        assertFalse(store.save(null))
        assertFalse(store.save("  "))
        assertFalse(store.save("x".repeat((SnapshotStore.MAX_BYTES + 1).toInt())))
        assertEquals(emptyList(), names())
    }

    @Test fun `read never leaves the directory`() {
        File(dir, "secret.json").writeText("nope")
        assertEquals("", read("../secret.json"))
        assertEquals("", read("snap-20261001-120000.json"))   // absent
        assertEquals("", read(null))
    }

    @Test fun `two saves in one second both survive the save and the newest wins the day`() {
        val t = at(2026, 10, 3)
        assertTrue(store.save(j("one"), t))
        assertTrue(store.save(j("two"), t))
        // Same day: prune keeps the newest only.
        assertEquals(listOf("snap-20261003-120001.json"), names())
        assertEquals(j("two"), read(names()[0]))
    }

    @Test fun `prune keeps one per day for 7 days, then one per week for 4 weeks`() {
        // 60 consecutive days, two saves a day.
        val cal = Calendar.getInstance().apply { clear(); set(2026, 7, 1, 9, 0, 0) }
        repeat(60) {
            store.save(j("am"), cal.timeInMillis)
            store.save(j("pm"), cal.timeInMillis + 8 * 3600_000L)
            cal.add(Calendar.DAY_OF_MONTH, 1)
        }
        val n = names()
        assertEquals(SnapshotStore.KEEP_DAYS + SnapshotStore.KEEP_WEEKS, n.size)
        // The newest 7 are 7 distinct consecutive days, each its later (pm) save.
        val days = n.take(7).map { it.substring(5, 13) }
        assertEquals(7, days.toSet().size)
        assertTrue(n.take(7).all { read(it) == j("pm") })
        // The 4 weekly ones are all older than the daily ones and in distinct weeks.
        assertTrue(n.drop(7).all { it < n[6] })
    }

    @Test fun `weekly keepers across a year boundary are one per real week`() {
        // Daily saves from Dec 1 to Jan 20: the 4 weekly keepers fall in Dec/Jan
        // and must be 4 distinct Sunday-started weeks (WEEK_OF_YEAR split Dec 27-31).
        val cal = Calendar.getInstance().apply { clear(); set(2026, 11, 1, 10, 0, 0) }
        while (cal.get(Calendar.YEAR) == 2026 || cal.get(Calendar.DAY_OF_YEAR) <= 20) {
            store.save(j("d"), cal.timeInMillis); cal.add(Calendar.DAY_OF_MONTH, 1)
        }
        val weekly = names().drop(SnapshotStore.KEEP_DAYS)
        assertEquals(SnapshotStore.KEEP_WEEKS, weekly.size)
        val sundays = weekly.map {
            val c = Calendar.getInstance().apply {
                clear(); set(it.substring(5, 9).toInt(), it.substring(9, 11).toInt() - 1, it.substring(11, 13).toInt())
            }
            c.add(Calendar.DAY_OF_MONTH, Calendar.SUNDAY - c.get(Calendar.DAY_OF_WEEK)); c.timeInMillis
        }
        assertEquals(weekly.size, sundays.toSet().size)
    }

    @Test fun `clear removes every snapshot and leaves other files`() {
        store.save(j("a"), at(2026, 10, 1)); store.save(j("b"), at(2026, 10, 2))
        File(File(dir, "snapshots"), "keep.txt").writeText("x")
        assertTrue(store.clear())
        assertEquals(emptyList(), names())
        assertTrue(File(File(dir, "snapshots"), "keep.txt").exists())
    }

    @Test fun `a leftover tmp from a killed save is swept`() {
        File(dir, "snapshots").mkdirs()
        val tmp = File(File(dir, "snapshots"), "snap-20261001-120000.json.tmp").apply { writeText("half") }
        store.save(j("whole"), at(2026, 10, 2))
        assertFalse(tmp.exists())
    }

    // W9 (sweep 2026-10-13): a snapshot renamed before its bytes reached the disk could come
    // back from a power cut empty or cut short, and as the newest of its day it made prune
    // delete the good copy before it.
    @Test fun `a snapshot a power cut left broken is never listed and never keeps its day (W9)`() {
        assertTrue(store.save(j("good"), at(2026, 10, 1, 9)))
        val snaps = File(dir, "snapshots")
        File(snaps, "snap-20261001-180000.json").writeText("""{"app":"VOTReader","stores":{"vot-no""")
        File(snaps, "snap-20261001-190000.json").writeText("")
        assertEquals(listOf("snap-20261001-090000.json"), names())
        assertTrue(store.save(j("next"), at(2026, 10, 2)))
        assertEquals(listOf("snap-20261002-120000.json", "snap-20261001-090000.json"), names())
        assertEquals(j("good"), read("snap-20261001-090000.json"))
        assertFalse(File(snaps, "snap-20261001-180000.json").exists())   // swept like a leftover .tmp
        assertFalse(File(snaps, "snap-20261001-190000.json").exists())
    }

    @Test fun `a snapshot broken in the middle is caught too, not only at its ends (W9 refuter)`() {
        assertTrue(store.save(j("good"), at(2026, 10, 1, 9)))
        val snaps = File(dir, "snapshots")
        File(snaps, "snap-20261001-180000.json").writeText("""{"stores":}""")
        assertEquals(listOf("snap-20261001-090000.json"), names())
        assertTrue(store.save(j("next"), at(2026, 10, 2)))
        assertEquals(j("good"), read("snap-20261001-090000.json"))
        assertEquals(listOf("snap-20261002-120000.json", "snap-20261001-090000.json"), names())
    }

    @Test fun `a snapshot the page could not read never keeps its day (lenient JSON, or no stores) (W9 refuter round 2)`() {
        assertTrue(store.save(j("good"), at(2026, 10, 1, 9)))
        val snaps = File(dir, "snapshots")
        File(snaps, "snap-20261001-180000.json").writeText("""{"stores":foo}""")
        File(snaps, "snap-20261001-190000.json").writeText("""{'stores':{}}""")
        File(snaps, "snap-20261001-200000.json").writeText("""{"app":"VOTReader"}""")
        File(snaps, "snap-20261001-210000.json").writeText("""{"stores":{}} {}""")
        File(snaps, "snap-20261001-220000.json").writeText("""{"stores":{},"stores":null}""")   // JSON.parse keeps the last
        assertEquals(listOf("snap-20261001-090000.json"), names())
        assertTrue(store.save(j("next"), at(2026, 10, 2)))
        assertEquals(j("good"), read("snap-20261001-090000.json"))
        assertEquals(listOf("snap-20261002-120000.json", "snap-20261001-090000.json"), names())
    }

    @Test fun `a real snapshot's JSON reads (numbers, escapes, nesting, unicode)`() {
        val json = """{"app":"VOTReader","exportVersion":3,"summary":{"highlights":2,"x":-1.5e-3,"y":0,"z":10E+2},""" +
            """"stores":{"vot-notes":{"a1":{"body":"line\n\"quoted\" \u00e9 \\ é ✝","keys":["bible:john:3:16",[]],"n":null,"t":true,"f":false}},"vot-links":[]}}"""
        assertTrue(store.save(json, at(2026, 10, 1)))
        assertEquals(listOf("snap-20261001-120000.json"), names())
        // A key the page reads as "stores" through an escape, and a later duplicate that fixes an earlier bad one.
        File(File(dir, "snapshots"), "snap-20261001-130000.json").writeText("""{"\u0073tores":{}}""")
        File(File(dir, "snapshots"), "snap-20261002-130000.json").writeText("""{"stores":null,"stores":{"v":1}}""")
        // (The saved one first: it has a number, the two written here have none.)
        assertEquals(listOf("snap-20261001-120000.json", "snap-20261002-130000.json", "snap-20261001-130000.json"), names())
    }

    @Test fun `a snapshot's bytes are forced to the disk before it takes its name (W9)`() {
        val named = File(File(dir, "snapshots"), "snap-20261001-120000.json")
        val cloudCopy = File(File(dir, "snapshot-cloud"), "snap-20261001-120000.json")
        val seen = mutableListOf<Pair<Boolean, Boolean>>()
        store.sync = { out -> seen.add(named.exists() to cloudCopy.exists()); out.fd.sync() }
        assertTrue(store.save(j("a"), at(2026, 10, 1)))
        // The snapshot, then its cloud copy (ds-backup): each synced before it has its name.
        assertEquals(listOf(false to false, true to false), seen)
        assertEquals(j("a"), read(named.name))
    }

    // A full disk: the write (or its fsync) fails partway. The half-written temp file used to
    // stay behind, up to 24 MB of the phone's last free space, until some later save succeeded,
    // while the WebView needed that space for the reader's own notes and highlights.
    private fun leftoverTmps(): List<String> =
        listOf(File(dir, "snapshots"), File(dir, "snapshot-cloud"))
            .flatMap { d -> d.list()?.filter { it.endsWith(".tmp") } ?: emptyList() }

    @Test fun `a save the disk cannot hold leaves no half-written temp file and keeps the snapshots before it`() {
        assertTrue(store.save(j("good"), at(2026, 10, 1)))
        store.sync = { throw IOException("No space left on device") }
        assertFalse(store.save(j("next"), at(2026, 10, 2)))
        assertEquals(emptyList(), leftoverTmps())
        assertEquals(listOf("snap-20261001-120000.json"), names())
        assertEquals(j("good"), read("snap-20261001-120000.json"))
    }

    @Test fun `a cloud copy the disk cannot hold leaves no half-written temp file`() {
        var syncs = 0
        // The snapshot itself syncs first and is whole; its cloud copy is the second sync, and fails.
        store.sync = { out -> if (++syncs == 2) throw IOException("No space left on device"); out.fd.sync() }
        assertTrue(store.save(j("a"), at(2026, 10, 1)))
        assertEquals(2, syncs)
        assertEquals(emptyList(), leftoverTmps())
        assertEquals(listOf("snap-20261001-120000.json"), names())
    }

    // ds-backup: Google's cloud backup takes only snapshot-cloud/ (one copy of the newest
    // snapshot), so the 25 MB per-app cap holds however many snapshots the phone keeps.
    private fun cloud() = File(dir, "snapshot-cloud").listFiles()?.map { it.name }?.sorted() ?: emptyList()

    @Test fun `the cloud copy is the newest snapshot, and only it`() {
        assertTrue(store.save(j("1"), at(2026, 10, 1)))
        assertTrue(store.save(j("2"), at(2026, 10, 2)))
        assertEquals(listOf("snap-20261002-120000.json"), cloud())
        assertEquals(j("2"), plain(File(dir, "snapshot-cloud/snap-20261002-120000.json").readText()))
    }

    @Test fun `a restored phone with only the cloud copy lists and reads it`() {
        File(dir, "snapshot-cloud").mkdirs()
        File(dir, "snapshot-cloud/snap-20261001-120000.json").writeText(j("c"))
        assertEquals(listOf("snap-20261001-120000.json"), names())
        assertEquals(j("c"), read("snap-20261001-120000.json"))
    }

    @Test fun `snapshots from before the cloud copy seed it with the newest`() {
        assertTrue(store.save(j("1"), at(2026, 10, 1)))
        assertTrue(store.save(j("2"), at(2026, 10, 2)))
        File(dir, "snapshot-cloud").deleteRecursively()
        names()
        assertEquals(listOf("snap-20261002-120000.json"), SnapshotStore(File(dir, "snapshots")).let { it.listJson(); cloud() })
    }

    @Test fun `a save before any listing on a restored phone keeps the restored snapshot`() {
        File(dir, "snapshot-cloud").mkdirs()
        File(dir, "snapshot-cloud/snap-20261001-120000.json").writeText(j("c"))
        assertTrue(store.save(j("n"), at(2026, 10, 2)))
        assertEquals(listOf("snap-20261002-120000.json", "snap-20261001-120000.json"), names())
        assertEquals(listOf("snap-20261002-120000.json"), cloud())
    }

    @Test fun `an older cloud copy beside the phone's own snapshots joins them and the copy moves to the newest`() {
        assertTrue(store.save(j("1"), at(2026, 10, 5)))
        File(dir, "snapshot-cloud/snap-20261001-120000.json").writeText(j("old"))
        val fresh = SnapshotStore(File(dir, "snapshots"))
        assertEquals(2, JSONArray(fresh.listJson()).length())   // harmless: prune keeps it by its own day
        assertEquals(listOf("snap-20261005-120000.json"), cloud())
    }

    @Test fun `clear removes the cloud copy too`() {
        assertTrue(store.save(j("1"), at(2026, 10, 1)))
        assertTrue(store.clear())
        assertEquals(emptyList(), cloud())
        assertEquals(emptyList(), names())
    }

    // keep (2026-12-23): the date in a name is what the phone's clock said, and a clock can be wrong.
    private fun name(y: Int, m: Int, d: Int) = "snap-%04d%02d%02d-120000.json".format(y, m, d)
    private fun namesAt(now: Long): List<String> {
        val arr = JSONArray(store.listJson(now))
        return (0 until arr.length()).map { arr.getJSONObject(it).getString("name") }
    }

    @Test fun `a copy saved while the clock said 2030 is not the newest once it is right, nor the cloud copy`() {
        assertTrue(store.save(j("old"), at(2030, 3, 1)))
        assertTrue(store.save(j("now"), at(2026, 12, 27)))
        assertEquals(listOf(name(2026, 12, 27), name(2030, 3, 1)), namesAt(at(2026, 12, 27)))
        assertEquals(listOf(name(2026, 12, 27)), cloud())
        assertEquals("""{"seq":2,"app":"VOTReader","stores":{"v":"now"}}""", store.read(name(2026, 12, 27)))
    }

    @Test fun `a copy saved while the clock said 2015 holds the newest work and is the newest until the next save`() {
        assertTrue(store.save(j("before"), at(2026, 12, 20)))
        assertTrue(store.save(j("newest"), at(2015, 1, 1)))
        assertEquals(listOf(name(2015, 1, 1)), cloud())
        assertEquals(listOf(name(2015, 1, 1), name(2026, 12, 20)), namesAt(at(2026, 12, 21)))
        assertTrue(store.save(j("after"), at(2026, 12, 21)))
        assertEquals(listOf(name(2026, 12, 21), name(2015, 1, 1), name(2026, 12, 20)), namesAt(at(2026, 12, 21)))
    }

    @Test fun `a phone hit before the numbers - its copy from 2030 ranks last at the first look, in the cloud too`() {
        val snaps = File(dir, "snapshots").apply { mkdirs() }
        for (n in listOf(name(2030, 3, 1), name(2026, 12, 26), name(2026, 12, 25))) File(snaps, n).writeText(j(n))
        File(dir, "snapshot-cloud").mkdirs()
        File(dir, "snapshot-cloud/" + name(2030, 3, 1)).writeText(j(name(2030, 3, 1)))
        assertEquals(listOf(name(2026, 12, 26), name(2026, 12, 25), name(2030, 3, 1)), namesAt(at(2026, 12, 27)))
        assertEquals(listOf(name(2026, 12, 26)), cloud())
    }

    @Test fun `a copy with a wrong date takes no place from a good one, and goes when newer ones fill all the places`() {
        val cal = Calendar.getInstance().apply { clear(); set(2026, 9, 1, 12, 0, 0) }
        repeat(60) { store.save(j("d"), cal.timeInMillis); cal.add(Calendar.DAY_OF_MONTH, 1) }
        val good = namesAt(cal.timeInMillis)
        assertEquals(SnapshotStore.KEEP_DAYS + SnapshotStore.KEEP_WEEKS, good.size)
        for (y in 2000..2019) store.save(j("behind"), at(y, 1, 1))
        assertEquals(good, namesAt(cal.timeInMillis).filter { it > "snap-2026" })
        assertEquals(good.size + SnapshotStore.KEEP_DAYS, namesAt(cal.timeInMillis).size)
        store.save(j("ahead"), at(2030, 3, 1))
        repeat(80) { store.save(j("d"), cal.timeInMillis); cal.add(Calendar.DAY_OF_MONTH, 1) }
        val after = namesAt(cal.timeInMillis)
        assertEquals(emptyList(), after.filter { it > "snap-2028" || it < "snap-2026" })
        assertEquals(SnapshotStore.KEEP_DAYS + SnapshotStore.KEEP_WEEKS, after.size)
    }

    @Test fun `the day's largest copy stays beside its newest, for a week`() {
        assertTrue(store.save(j("x".repeat(200)), at(2026, 11, 2, 9)))
        assertTrue(store.save(j("small"), at(2026, 11, 2, 10)))
        assertTrue(store.save(j("small"), at(2026, 11, 2, 11)))
        assertEquals(listOf("snap-20261102-110000.json", "snap-20261102-090000.json"), names())
        for (d in 3..9) store.save(j("d"), at(2026, 11, d))
        assertFalse("snap-20261102-090000.json" in names())
    }
}
