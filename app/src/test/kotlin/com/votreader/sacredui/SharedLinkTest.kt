package com.votreader.sacredui

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * n6-15 (sweep 2): a shared passage link (https://votreader.github.io/app/?p=<key>, utils/passage-link.js) opens the
 * installed app. SharedLink reads the key out of the VIEW intent's address with the page's own rules, so a link the
 * page would refuse never reaches it, and builds the two ways in (the boot URL, the running page's hook).
 */
class SharedLinkTest {
    @Test
    fun `reads the key a shared link carries`() {
        assertEquals("bible:john:3:16", SharedLink.keyOf("https://votreader.github.io/app/?p=bible%3Ajohn%3A3%3A16"))
        assertEquals("bible:john:3:16", SharedLink.keyOf("https://votreader.github.io/app/?p=bible:john:3:16"))
        assertEquals("bible:john:3:16", SharedLink.keyOf("https://votreader.github.io/app/john-3?p=bible:john:3:16"))
        assertEquals("letter:c62-regarding-spiritual-gifts:12",
            SharedLink.keyOf("https://votreader.github.io/app/index.html?utm=x&p=letter%3Ac62-regarding-spiritual-gifts%3A12#top"))
        assertEquals("study:lamb-of-god-1:b3", SharedLink.keyOf("https://VOTReader.github.io/app?p=study:lamb-of-god-1:b3"))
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
    fun `songs, a picture of the Garden and a reading plan are loaded as the page reads them`() {
        val app = "https://votreader.github.io/app/"
        fun opens(link: String) = SharedLink.placeUrlOf(app + link)?.removePrefix(SharedLink.PAGE)
        assertEquals("?songs=col:one&song=27009c0316ce", opens("song-come-home?songs=col:one&song=27009c0316ce&fbclid=x"))
        assertEquals("?songs=maker:Sariah%20%26%20Eliana", opens("songs?songs=maker:Sariah%20%26%20Eliana"))
        assertEquals("?garden=9", opens("garden-9?garden=9"))
        assertEquals("?p=bible%3Ajohn%3A3%3A16&web=verse", opens("scripture-web?p=bible:john:3:16&web=verse&fbclid=x"))
        assertEquals(null, opens("scripture-web?web=verse"))
        assertEquals("?plan=psalms:60", opens("plan-psalms?plan=psalms:60"))
        for (none in listOf("john-3?p=bible:john:3:16", "", "?garden=", "?garden=%3Cb'\"", "privacy.html")) assertEquals(null, opens(none), none)
        assertEquals(null, SharedLink.placeUrlOf("https://example.com/app/?garden=9"))
    }

    @Test
    fun `a page's own address opens that page, at the place it names`() {
        fun opens(link: String) = SharedLink.placeUrlOf("https://votreader.github.io/app/" + link)?.removePrefix(SharedLink.PAGE)
        assertEquals("?page=the-wide-path", opens("the-wide-path"))
        assertEquals("?page=john-3#16", opens("john-3#16"))
        assertEquals("?page=more-than-a-man-ch2#2-ot-1", opens("more-than-a-man-ch2?fbclid=x#2-ot-1"))
        assertEquals("?page=The_Wide_Path", opens("The_Wide_Path#top"))
        for (none in listOf("privacy", "offline", "privacy.html", "john-3/", "a%27b", "john-3?p=bible:john:3:16")) assertEquals(null, opens(none), none)
    }

    @Test
    fun `a card of a prophecy shares its passages`() {
        assertEquals("letter:more-than-a-man-ch2:2:ot:1",
            SharedLink.keyOf("https://votreader.github.io/app/more-than-a-man-ch2?p=letter:more-than-a-man-ch2:2:ot:1&r=5-abc-k3f"))
        assertNull(SharedLink.keyOf("https://votreader.github.io/app/?p=letter:more-than-a-man-ch2:2:xx:1"))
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
