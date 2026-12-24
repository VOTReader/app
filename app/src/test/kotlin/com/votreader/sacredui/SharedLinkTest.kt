package com.votreader.sacredui

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * n6-15 (sweep 2): a shared passage link (https://votreader.github.io/app/letter/the-wide-path?3, before 12-23
 * https://votreader.github.io/app/?p=<key>, utils/passage-link.js) opens the
 * installed app. SharedLink reads the key out of the VIEW intent's address with the page's own rules, so a link the
 * page would refuse never reaches it, and builds the two ways in (the boot URL, the running page's hook).
 */
class SharedLinkTest {
    @Test
    fun `reads the key a shared link carries`() {
        assertEquals("bible:john:3:16", SharedLink.keyOf("https://votreader.github.io/app/?p=bible%3Ajohn%3A3%3A16"))
        assertEquals("bible:john:3:16", SharedLink.keyOf("https://votreader.github.io/app/?p=bible:john:3:16"))
        assertEquals("letter:c62-regarding-spiritual-gifts:12",
            SharedLink.keyOf("https://votreader.github.io/app/index.html?utm=x&p=letter%3Ac62-regarding-spiritual-gifts%3A12#top"))
        assertEquals("study:lamb-of-god-1:b3", SharedLink.keyOf("https://VOTReader.github.io/app?p=study:lamb-of-god-1:b3"))
    }

    @Test
    fun `reads the key out of a page's own address, whatever a messenger adds to it`() {
        // passage-link.js linkAsk, case for case (passage-link.test.js).
        for ((url, key) in listOf(
            "bible/john/3?16" to "bible:john:3:16",
            "bible/john/3" to "bible:john:3:1",
            "bible/john/3?fbclid=IwAR0" to "bible:john:3:1",
            "letter/the-wide-path?3" to "letter:the-wide-path:3",
            "letter/the-wide-path?3=&fbclid=IwAR0" to "letter:the-wide-path:3",
            "letter/the-wide-path" to "letter:the-wide-path:0",
            "study/matthew-5.html?12-s0&utm_source=x" to "study:matthew-5:12-s0",
            "wtlb/charity/?0" to "wtlb:charity:0",
        )) assertEquals(key, SharedLink.keyOf("https://votreader.github.io/app/$url"), url)
        for (url in listOf("letter/", "letter/a/b?1", "bible/john?1", "journal/abc?1", "privacy.html?1", "icons/icon-512.png",
            "letter/" + "a".repeat(201) + "?1", "letter/a%27);alert(1)?1"))
            assertNull(SharedLink.keyOf("https://votreader.github.io/app/$url"), "should refuse: $url")
    }

    @Test
    fun `sweep v008 - a long-titled letter's link opens the app, and an id is still capped`() {
        // Volume Seven's 149-character id (the corpus's longest) and the Holy Days letter's 139-character one.
        for (key in listOf(
            "letter:the-prophets-are-sent-out-true-and-false-the-high-minded-abased-the-lowly-uplifted-the-great-and-terrible-day-of-the-lord-is-near-and-who-shall-stand:4",
            "letter:i-shall-remove-my-hand-and-my-spirit-shall-be-withdrawn-and-that-purposed-from-the-beginning-shall-be-done-it-shall-be-accomplished-swiftly:0",
            "letter:" + "a".repeat(200) + ":1",
        )) assertEquals(key, SharedLink.keyOf("https://votreader.github.io/app/?p=" + key.replace(":", "%3A")), key)
        assertNull(SharedLink.keyOf("https://votreader.github.io/app/?p=letter:" + "a".repeat(201) + ":1"))
    }

    @Test
    fun `a selection range on the key is dropped, as the page drops it`() {
        assertEquals("bible:john:3:16", SharedLink.keyOf("https://votreader.github.io/app/?p=bible:john:3:16:4-20"))
    }

    @Test
    fun `anything else is no shared link`() {
        for (url in listOf(
            null, "", "not a url",
            "https://votreader.github.io/app/",                                   // no key: just the app
            "https://votreader.github.io/app/?p=",                                 // empty
            "https://votreader.github.io/app/?p=journal:abc:1",                    // the reader's own writing never travels
            "https://votreader.github.io/app/?p=bible:john:3:16%27);alert(1);//", // not a key
            "http://votreader.github.io/app/?p=bible:john:3:16",                   // not https
            "https://evil.example/app/?p=bible:john:3:16",                         // not our host
            "https://votreader.github.io.evil.example/app/?p=bible:john:3:16",
            "https://votreader.github.io/songs/?p=bible:john:3:16",                // not the app
            "https://votreader.github.io/appx/?p=bible:john:3:16",
        )) assertNull(SharedLink.keyOf(url), "should refuse: $url")
    }

    @Test
    fun `W57 - every address the manifest claims is an app link, shared or not`() {
        for (url in listOf(
            "https://votreader.github.io/app/privacy.html",                       // About's Privacy policy link
            "https://votreader.github.io/app/",
            "https://votreader.github.io/app",
            "https://VOTReader.github.io/app/?p=bible:john:3:16",
        )) assertTrue(SharedLink.isAppLink(url), "claimed by the manifest: $url")
        for (url in listOf(
            null, "", "not a url",
            "http://votreader.github.io/app/privacy.html",
            "https://votreader.github.io/songs/",
            "https://votreader.github.io/appx/",
            "https://votreader.github.io.evil.example/app/",
            "https://www.openbible.info/labs/cross-references/",
        )) assertFalse(SharedLink.isAppLink(url), "not ours to claim: $url")
    }

    @Test
    fun `the boot URL carries the key the way the page reads it`() {
        assertEquals("https://appassets.androidplatform.net/assets/index.html?p=bible%3Ajohn%3A3%3A16",
            SharedLink.bootUrl("bible:john:3:16"))
        assertEquals("https://appassets.androidplatform.net/assets/index.html", SharedLink.bootUrl(null))
    }

    @Test
    fun `the running page is asked through its hook, and says whether it was there`() {
        val js = SharedLink.openInPageJs("letter:c62:12")
        assertTrue(js.contains("window.__votOpenSharedPassage"))
        assertTrue(js.contains("'letter:c62:12'"))
        assertTrue(js.contains("return false"))   // no hook yet (page still booting): the caller reloads with the key
        assertFalse(js.contains("\n"))
    }
}
