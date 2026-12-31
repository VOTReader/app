"""batch-align-bible — verse-level read-along alignment for a Bible edition.

  py -3.13 tools/batch-align-bible.py --edition brm-kjv --chapters john:1,matthew:6
  py -3.13 tools/batch-align-bible.py --edition brm-kjv --books matthew,mark,luke,john,acts
  py -3.13 tools/batch-align-bible.py --edition brm-kjv --all [--force] [--no-ship]

A sibling of batch-align.py, not an extension of it. They share _alignlib and
the ship discipline and nothing else: batch-align is built around AUDIO_MANIFEST
keys, letter fragments, multi-part consumption boundaries and AUDIO_SYNC_ALT,
none of which a Bible chapter has — and this has three things it does not
(verse extraction, LOCAL audio paths, and the per-edition superscription policy).

AUDIO IS LOCAL. All 3,567 chapter MP3s are already on disk under D:\\BibleAudio,
so unlike the letters there is no download leg. The local path -> asset id
mapping is NOT re-derived here: each mirror script already owns it, and its
collect() is imported so the two can never disagree about which file is
"brm1_matthew_006".

RESUME KEY = settings_hash + versesHash + audioSize. Settings alone was the
2026-08-12 lesson from the letters: the reference domain changed without the
settings moving, every belt still looked current, and a resumed run replayed
timings addressed to the old text. A cache key must cover every INPUT.

SHIP GATE (owner policy, same as the letters): a chapter whose CONFIRMED+PROBED
share is below MIN_PROVEN ships nothing at all rather than a doubtful timeline.
Verses the belt could not prove carry an onset spread across the gap by
_alignlib._interpolate_runs and DO ship (agent design, 2026-08-26 — a clause
that does not paint reads as the feature being broken). UNSPOKEN verses never
ship: those words are provably absent from the recording.

Output: src/data/bible-sync-<edition>.js
  BIBLE_SYNC_<EDITION>[bookId][chapter] = [cs, cs, ...]   one slot per verse
  NUMBER, 1-based, sized to max(n): integer CENTISECONDS, 0 where the verse was
  not proven OR the edition does not have it. ~184 KB for all 31,102 verses; the
  app fetches it only while a Bible recording is actually playing.

  NOT "one slot per verse in verse order" -- that wording is what produced a
  phantom off-by-one defect on 2026-09-05, and a fix for it that would have
  broken this. Editions may number SPARSELY: the WEB omits acts 8:37, acts
  15:34, acts 24:7 and luke 17:36 and keeps the verses after each gap at their
  own numbers, so verse 38 of acts 8 belongs at index 37 and index 36 stays 0.
  ReadAlongHighlight._bibleRowsFor reads position i back as verse NUMBER i + 1
  and resolves it through bibleHlKey(book, chapter, n) against the on-screen
  verse's own n, so the two ends meet by verse identity and a verse either side
  lacks paints nothing. Guarded by test_batch_align_bible_ship.py.
"""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import time

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
WORK = os.path.join(BASE, "_align-work")
DATA = os.path.join(ROOT, "app", "src", "main", "assets", "src", "data")

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, BASE)
import _alignlib as al                                              # noqa: E402


def _load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


hb = _load(os.path.join(BASE, "hone-bible.py"), "hone_bible")

# Per edition: the reference translation (it MUST match the recording — that is
# the alignment invariant), the settings family, and the mirror script whose
# collect() maps local files to asset ids.
EDITIONS = {
    "brm-kjv": {
        "translation": "kjv",
        "family": "bible-brm-kjv",
        "mirror": r"D:\BibleAudio\mirror-brm-chapters-release.py",
        "prefix": "brm",
    },
    "wop-nkjv": {
        "translation": "nkjv",
        "family": "bible-wop-nkjv",
        "mirror": os.path.join(BASE, "mirror-wop-release.py"),
        "prefix": "wop",
    },
    "web-ebible": {
        "translation": "web",
        "family": "bible-web",
        "mirror": r"D:\BibleAudio\mirror-web-release.py",
        "prefix": "web",
    },
    # The TSOT reading of Matthew: ONE book, 28 chapters, and the only edition
    # whose assets are the archive's Drive ids rather than a naming rule -- so
    # its audio index comes from the Drive listing, not from a mirror script's
    # collect(). Its reference is `vot-matthew` (matthew.js, the text the
    # Matthew SCREEN renders); `nkjv` must keep resolving to matthew-plain.js
    # because that is the Word of Promise's reference, and moving it would
    # silently change what a future WOP Matthew belt was aligned against.
    "tsot-matthew": {
        "translation": "vot-matthew",
        "family": "bible-tsot-matthew",
        "mirror": None,
        "prefix": None,
        "driveFolder": "18. TSOT New Testament",
        "book": "matthew",          # declared twice on purpose: here and at the extractor
    },
}
LISTING = os.path.join(BASE, "_audio-drive-listing.json")   # present on the generating machine, not in CI
ARCHIVE = r"D:\VOT-Archive"

MIN_PROVEN = 0.60          # below this the chapter ships nothing (owner policy)

# Chapters PINNED to ship below the gate, by ruling, each with its reason -- a
# hand-reviewed residue, never a knob. A pinned chapter ships its proven rows
# only; the rest stay 0 (dark), never interpolated. validate-bible-sync.py FAILS
# a pin whose chapter clears the gate on its own -- the register only shrinks.
# History: the strict whisper witness is deaf to a Hebrew name list, and
# Nehemiah 10's seal-list read 20 of 39 verses UNSPOKEN with the other 19 proven
# (7 CONFIRMED, 12 PROBED); the ruling (hub for Corbin, 2026-09-20 02:1x) pinned
# it as twelve full chapters plus an honest gap. The name-tolerant witness
# (--name-tolerant, 2026-09-22) re-aligned it to 38/39 proven (7 CONFIRMED,
# 31 PROBED, every earlier stamp unchanged; verse 12 stays UNSPOKEN under a
# whisper loop), so the pin retired. The register is empty.
GATE_PINS = {
}


def gate_pin(ed, d):
    """The pin's reason when this belt's chapter is pinned, else None."""
    return GATE_PINS.get((ed, d.get("bookId"), d.get("chapter")))


def clears_gate(ed, d):
    """The chapter gate ship() and the validator share: proven share >= MIN_PROVEN,
    or a pinned exception (which ships its proven rows and names itself)."""
    return proven_share(d) >= MIN_PROVEN or gate_pin(ed, d) is not None


def _unnumbered(folder):
    """A Drive folder name without its leading list number ("18. TSOT New Testament" ->
    "TSOT New Testament"). The number is Drive's sort order, not identity: Tim renamed the
    folder to "TSOT New Testament - Matthew (read by ...)" in 2026-10 and a plain prefix
    match indexed 0 chapters. audio-renditions-lib.mjs reads it as optional the same way."""
    return re.sub(r"^\d+\. ", "", folder)


def drive_index(cfg, listing_path=LISTING, archive_root=ARCHIVE):
    """(book, chapter) -> (local mp3 path, driveId) for a driveFolder edition (tsot-matthew).
    Ids come from the Drive listing -- the SAME rows gen-bible-audio-manifest.mjs ships, so a
    belt names the asset the app plays -- and bytes from the release cache
    tools/_align-work/audio/<id>.mp3 when present, else the archive folder matched by
    BASENAME (on disk the folder name carries full-width quotes U+FF02, the listing ASCII
    ones; a basename match is immune). Case-insensitive on the extension: chapter 1 is the
    one .MP3 in 5,151 files. A chapter with an id but no local bytes, or two files claiming
    one chapter, is refused out loud rather than indexed short."""
    import glob
    book = cfg["book"]
    pat = re.compile(r"Chapter-(\d{3})\.mp3$", re.I)
    with open(listing_path, encoding="utf-8") as f:
        listing = json.load(f)
    folder = _unnumbered(cfg["driveFolder"])
    idx, missing = {}, []
    for row in listing:
        if not _unnumbered(row["path"]).startswith(folder):
            continue
        base = row["path"].split("/")[-1]
        m = pat.search(base)
        if not m:
            continue                                    # a non-chapter file in the folder
        ch = int(m.group(1))
        if (book, ch) in idx:
            raise RuntimeError(f"{cfg['driveFolder']}: two files claim {book} chapter {ch}")
        cached = os.path.join(BASE, "_align-work", "audio", row["id"] + ".mp3")
        local = [cached] if os.path.exists(cached) else sorted(
            glob.glob(os.path.join(archive_root, glob.escape(folder) + "*", base))
            + glob.glob(os.path.join(archive_root, "[0-9]*. " + glob.escape(folder) + "*", base)))
        if not local:
            missing.append(f"{book} {ch} ({base}, id {row['id']})")
            continue
        idx[(book, ch)] = (local[0], row["id"])
    if missing:
        raise RuntimeError(f"{cfg['driveFolder']}: no local audio for {len(missing)} chapter(s): " + "; ".join(missing[:5]))
    return idx


def audio_index(ed):
    """assetId -> local mp3 path, via the mirror script's own collect() -- or, for an
    edition with a driveFolder and no mirror script, the Drive listing (drive_index)."""
    cfg = EDITIONS[ed]
    if cfg.get("driveFolder"):
        return drive_index(cfg)
    mod = _load(cfg["mirror"], "mirror_" + ed.replace("-", "_"))
    idx = {}
    pat = re.compile(re.escape(cfg["prefix"]) + r"[12]_([a-z0-9]+)_(\d{3})\.mp3$")
    for _tag, path, name in mod.collect():
        m = pat.match(name)
        if m:
            idx[(m.group(1), int(m.group(2)))] = (path, name[:-4])
    return idx


def verses_sources(translation):
    """What one translation's reference text is made of: the extractor itself plus the corpus
    file(s) its branch for that translation reads (extract-bible-verses.mjs: vot-matthew ->
    matthew.js, nkjv -> books.js + matthew-plain.js, else bible-<translation>.js)."""
    data = os.path.join(ROOT, "app", "src", "main", "assets", "src", "data")
    files = (["matthew.js"] if translation == "vot-matthew"
             else ["books.js", "matthew-plain.js"] if translation == "nkjv"
             else [f"bible-{translation}.js"])
    return [os.path.join(BASE, "extract-bible-verses.mjs")] + [os.path.join(data, f) for f in files]


_SOURCES_MTIME = {}


def sources_mtime(translation):
    """The newest mtime among verses_sources(), once per run; +inf when none exists (never trust
    a cache nothing can vouch for)."""
    if translation not in _SOURCES_MTIME:
        _SOURCES_MTIME[translation] = max((os.path.getmtime(p) for p in verses_sources(translation)
                                           if os.path.exists(p)), default=float("inf"))
    return _SOURCES_MTIME[translation]


def verses_json(ed, book_id, chapter, out_dir):
    """One chapter's reference verses, cached. Shells out to the existing
    extractor rather than re-reading the corpus here — it already owns the
    two corpus shapes and the matthew/matthew-plain book-id alias.

    The cache is refreshed when the corpus moves: a cached chapter older than
    the extractor or the corpus file its translation reads is extracted again.
    It used to be trusted forever, so after a text fix is_current() compared a
    belt's versesHash with the OLD text, called the belt current, and the
    chapter kept timings aligned against words the app no longer shows."""
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f"{book_id}_{chapter:03d}.json")
    if os.path.exists(path) and os.path.getmtime(path) >= sources_mtime(EDITIONS[ed]["translation"]):
        return path
    r = subprocess.run(
        ["node", os.path.join(BASE, "extract-bible-verses.mjs"), book_id, str(chapter),
         path, "--translation", EDITIONS[ed]["translation"]],
        capture_output=True, encoding="utf-8", errors="replace", cwd=ROOT)
    if r.returncode != 0 or not os.path.exists(path):
        raise RuntimeError((r.stderr or r.stdout).strip()[:160])
    return path


def is_current(belt_path, want_settings, verses_path, audio_path, witness="strict"):
    """The resume key: settings, the reference text, the recording's bytes, and
    the witness mode (strict or name-tolerant -- outside settings_hash by design,
    see _alignlib.settings_hash; a belt written before the field exists is strict),
    and for a tolerant belt the version of the tolerant witness that made it (no stamp = 1).
    A belt built on a TRUNCATED transcript is never current (W23, sweep 2026-10-13): the
    transcript is not cached, so only a re-run can hear the rest of the chapter."""
    if not os.path.exists(belt_path):
        return False
    try:
        d = json.load(open(belt_path, encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if d.get("txTruncated"):
        return False
    if d.get("settings_hash") != want_settings:
        return False
    if d.get("witness", "strict") != witness:
        return False
    if witness == "name-tolerant" and d.get("tolerance", 1) != al.TOLERANCE:
        return False
    if d.get("audioSize") != os.path.getsize(audio_path):
        return False
    return d.get("versesHash") == verses_hash(verses_path)


def verses_hash(verses_path):
    """The belt's versesHash for a chapter's reference text file, as run_belt stamps it."""
    return rows_hash(json.load(open(verses_path, encoding="utf-8"))["verses"])


def rows_hash(verses):
    return al.sha10(json.dumps([[x["n"], x["text"]] for x in verses], ensure_ascii=False, separators=(",", ":")))


def extract_all(translation, tmp):
    """Every chapter of a translation from ONE extractor run (its --all mode): the
    same readers as the per-chapter call, so nkjv (books.js) and vot-matthew cost one
    node spawn instead of one per chapter (sweep-2 n7-04: 1,217 spawns, 152 s of CI).
    Keyed by audio-manifest id. None when the run fails; the caller then falls back
    to per-chapter extraction, which names the failing chapter."""
    path = os.path.join(tmp, f"all.{translation}.json")
    r = subprocess.run(["node", os.path.join(BASE, "extract-bible-verses.mjs"), "--all", path,
                        "--translation", translation],
                       capture_output=True, encoding="utf-8", errors="replace", cwd=ROOT)
    if r.returncode != 0 or not os.path.exists(path):
        return None
    return json.load(open(path, encoding="utf-8"))


def current_text(ed, verses_dir):
    """(book, chapter) -> the chapter's reference verses as the corpus has them NOW: one extractor --all run for
    the whole edition, the per-chapter cache (verses_json) only for a chapter that run did not return."""
    with tempfile.TemporaryDirectory(prefix="bible-ship-text-") as tmp:
        every = extract_all(EDITIONS[ed]["translation"], tmp)

    def text_of(book_id, chapter):
        if every is not None and str(chapter) in every.get(book_id, {}):
            return every[book_id][str(chapter)]
        return json.load(open(verses_json(ed, book_id, chapter, verses_dir), encoding="utf-8"))["verses"]
    return text_of


def is_proven(row):
    return row.get("status") == "CONFIRMED" or str(row.get("status", "")).startswith("PROBED")


def proven_share(belt):
    rows = belt.get("verses") or []
    if not rows:
        return 0.0
    return sum(1 for r in rows if is_proven(r)) / len(rows)


# Canonical order, app book ids (the audio index's keys). The work order came from sorted(book ids), so a full
# run began with 1 Chronicles (sweep 2026-10-13, low; al5).
BIBLE_BOOKS = (
    "genesis", "exodus", "leviticus", "numbers", "deuteronomy", "joshua", "judges", "ruth", "1samuel", "2samuel",
    "1kings", "2kings", "1chronicles", "2chronicles", "ezra", "nehemiah", "esther", "job", "psalms", "proverbs",
    "ecclesiastes", "songofsolomon", "isaiah", "jeremiah", "lamentations", "ezekiel", "daniel", "hosea", "joel",
    "amos", "obadiah", "jonah", "micah", "nahum", "habakkuk", "zephaniah", "haggai", "zechariah", "malachi",
    "matthew", "mark", "luke", "john", "acts", "romans", "1corinthians", "2corinthians", "galatians", "ephesians",
    "philippians", "colossians", "1thessalonians", "2thessalonians", "1timothy", "2timothy", "titus", "philemon",
    "hebrews", "james", "1peter", "2peter", "1john", "2john", "3john", "jude", "revelation")


def chapters_for(args, idx):
    """The (bookId, chapter) work list, in canonical Bible order (an unknown id sorts last)."""
    order = {b: i for i, b in enumerate(BIBLE_BOOKS)}
    if args.chapters:
        want = []
        for spec in args.chapters.split(","):
            b, _, c = spec.partition(":")
            want.append((b.strip(), int(c)))
    elif args.books:
        names = [b.strip() for b in args.books.split(",")]
        want = [(b, c) for (b, c) in idx if b in names]
    else:
        want = list(idx)
    return sorted(set(want), key=lambda bc: (order.get(bc[0], 999), bc[0], bc[1]))


def partial_books(shipped, idx):
    """{book: (have, want)} for every book whose chapter set is not the whole book
    the audio index knows. A partial book SHIPS ITS FINISHED CHAPTERS (Corbin
    2026-10-23 15:4x; until then a book shipped whole or not at all, which held
    Joshua 10 of 24 back on 2026-09-13), and the app labels it "N of M chapters"
    from gen-bible-audio-manifest.mjs's BIBLE_SYNC_PARTIAL. Shared by ship()
    (names each partial book on its ship line) and validate-bible-sync.py
    (checks the manifest's BIBLE_SYNC_PARTIAL against the shipped table)."""
    if idx is None:
        return {}
    want = {}
    for book, ch in idx:
        want.setdefault(book, set()).add(ch)
    return {b: (len(chs), len(want.get(b, ()))) for b, chs in shipped.items()
            if set(chs) != want.get(b, set())}


def shipped(path):
    """{book: {chapter: [centiseconds]}} as the app has it now; {} before an edition's first ship."""
    if not os.path.exists(path):
        return {}
    src = open(path, encoding="utf-8").read()
    return json.loads(src[src.index("= {") + 2:src.rindex(";")])


def ship(ed, belts_dir, want_settings=None, idx=None, text_of=None):
    """Rebuild src/data/bible-sync-<edition>.js from the CURRENT belts on disk.

    A belt ships only when it was made with today's settings AND describes the
    audio that is on disk right now (its audioSize equals the local mp3's).
    Before 2026-09-01 the shipper took every belt it found, so a settings
    change followed by a partial run, or a re-cut chapter that had not been
    re-belted yet, would have shipped timings for audio nobody would hear.
    Dropped belts are counted by reason so a short ship is never silent.

    `text_of` (main passes current_text()) also holds back a belt aligned to
    older text than the corpus has now: ship() used to check settings
    and audio but never the text, and only the validator caught it, after the
    timings were written (sweep 2026-10-13, low; al5). Such a chapter keeps the
    timings the app has until it is aligned anew: the recording is the same, and
    where a verse got other words its start was set by hand (WOP Psalms 96:13)."""
    path = os.path.join(DATA, "bible-sync-" + ed + ".js")
    stands = shipped(path)
    table = {}
    stood = 0
    kept = dropped = verses_timed = verses_total = 0
    stale_settings = stale_audio = no_audio = stale_text = 0
    pinned = []                 # chapters shipped below the gate by GATE_PINS, named on their own line
    for name in sorted(os.listdir(belts_dir)):
        # Belts only. The same directory holds each chapter's cached whisper
        # transcript (<tag>.tx.json) and its silence map (<tag>.16k.wav.sil.json),
        # and the latter may be a bare LIST — a shipper that reads every .json in
        # the folder crashes on it.
        if not name.endswith(".json") or name.endswith(".tx.json") or ".wav." in name:
            continue
        d = json.load(open(os.path.join(belts_dir, name), encoding="utf-8"))
        if not isinstance(d, dict) or "verses" not in d:
            continue
        rows = d.get("verses") or []
        book_id, chapter = d.get("bookId"), d.get("chapter")
        if not book_id or not chapter or not rows:
            continue
        if want_settings and d.get("settings_hash") != want_settings:
            stale_settings += 1
            continue
        if idx is not None:
            entry = idx.get((book_id, chapter))
            if not entry:
                no_audio += 1
                continue
            if d.get("audioSize") != os.path.getsize(entry[0]):
                stale_audio += 1
                continue
        if text_of is not None:
            try:
                fresh = rows_hash(text_of(book_id, chapter))
            except (RuntimeError, OSError, ValueError, KeyError, TypeError):
                fresh = None
            if d.get("versesHash") != fresh:
                stale_text += 1
                now = stands.get(book_id, {}).get(str(chapter))
                if fresh and now:
                    table.setdefault(book_id, {})[str(chapter)] = now
                    stood += 1
                continue
        if not clears_gate(ed, d):
            dropped += 1
            continue
        below = proven_share(d) < MIN_PROVEN
        if below:
            pinned.append(f"{book_id} {chapter} ({proven_share(d):.3f}: {gate_pin(ed, d)})")
        n_max = max(r["n"] for r in rows)
        arr = [0] * n_max
        for r in rows:
            t = r.get("t")
            if below and not is_proven(r):
                continue                # a pin ships its proven rows only, the rest dark (al5)
            if t is not None and r.get("status") != "UNSPOKEN":
                # 1, never 0, for a proven row: the renderer reads 0 as "unproven"
                # (`if (cs[i] > 0)`), so a verse the recording opens on (2 Samuel
                # 20:1, CONFIRMED at t = 0.00 -- the only such row in four editions,
                # 2026-09-13) would never paint. One centisecond is the start.
                arr[r["n"] - 1] = max(1, int(round(t * 100)))
        # Strictly increasing within the chapter: the app binary-searches these,
        # so a backwards step would make a verse unreachable, and a TIE paints
        # only the later verse. A row at or before the onset above it is a
        # wrong-window probe (WOP 1 Samuel 30:15 and Isaiah 52:4 both heard the
        # verse before them, 'clamped' in the belt) and ships dark, 0 = unproven;
        # the old clamp to the previous onset shipped two verses that never
        # painted (sweep-2 v14-corpus-03, 2026-09-26).
        last = 0
        for i, v in enumerate(arr):
            if v and v <= last:
                arr[i] = 0
            elif v:
                last = v
        table.setdefault(book_id, {})[str(chapter)] = arr

    # A half-aligned book ships its finished chapters (see partial_books) and is
    # NAMED on the ship line, so a short ship is never silent about it.
    partial = partial_books({b: {int(c) for c in chs} for b, chs in table.items()}, idx)
    for chs in table.values():
        for arr in chs.values():
            verses_timed += sum(1 for v in arr if v)
            verses_total += len(arr)
            kept += 1

    var = "BIBLE_SYNC_" + ed.upper().replace("-", "_")
    lines = []
    for book in sorted(table):
        chs = table[book]
        inner = ",".join(json.dumps(c) + ":" + json.dumps(chs[c], separators=(",", ":"))
                         for c in sorted(chs, key=int))
        lines.append(" " + json.dumps(book) + ":{" + inner + "}")
    body = "{\n" + ",\n".join(lines) + "\n}"
    out = (
        "/* BIBLE READ-ALONG timings — generated by tools/batch-align-bible.py.\n"
        "   DO NOT EDIT. " + var + "[bookId][chapter] = [cs, cs, ...], one slot\n"
        "   per verse NUMBER (1-based, sized to the edition's highest verse number,\n"
        "   NOT one slot per verse in row order), integer CENTISECONDS from the\n"
        "   start of the chapter recording. 0 means the belt could not prove that\n"
        "   verse, or this edition does not have it at all — some number sparsely,\n"
        "   e.g. the WEB has no acts 8:37 but still calls the next verse 38. The\n"
        "   app paints nothing for a 0 rather than guessing. Loaded lazily by\n"
        "   window.__loadBibleSync('bible-" + ed + "') the first time a recording\n"
        "   from this edition plays with read-along on. */\n"
        "var " + var + " = " + body + ";\n"
    )
    open(path, "w", encoding="utf-8", newline="\n").write(out)
    size = os.path.getsize(path)
    print(f"\nship: {kept} chapters ({dropped} below the {MIN_PROVEN:.0%} proven gate; "
          f"not shipped: {stale_settings} other settings, {stale_audio} audio changed since the belt, "
          f"{stale_text} text changed since the belt ({stood} of them keep the timings the app has), "
          f"{no_audio} no local audio; partial books: "
          + (", ".join(f"{b} {h} of {w}" for b, (h, w) in sorted(partial.items())) or "none") + "), "
          f"{verses_timed}/{verses_total} verses timed -> {path} ({size // 1024} KB)")
    if pinned:
        print("  shipped BELOW the gate by GATE_PINS (proven rows only, the rest dark): " + "; ".join(pinned))
    return path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--edition", required=True, choices=sorted(EDITIONS))
    ap.add_argument("--chapters", help="comma list of book:chapter (e.g. john:1,psalms:23)")
    ap.add_argument("--books", help="comma list of book ids — every chapter of each")
    ap.add_argument("--all", action="store_true", help="every chapter of the edition")
    ap.add_argument("--force", action="store_true", help="re-align even when the belt is current")
    ap.add_argument("--no-fill-guard", action="store_true",
                    help="a deliberate re-belt: fill-driven onsets replace the previous belt's unchecked (hone-bible)")
    ap.add_argument("--name-tolerant", action="store_true",
                    help="witness may match a near hearing of the chapter's proper nouns "
                         "(name lists the strict witness reads UNSPOKEN); stamped in the belt as witness")
    ap.add_argument("--no-ship", action="store_true", help="align only; do not write the data file")
    ap.add_argument("--limit", type=int, help="stop after N chapters (calibration runs)")
    ap.add_argument("--write-audio-index", action="store_true",
                    help="write assetId -> local path and exit (the e2e harness reads it)")
    ap.add_argument("--min-free-vram-gb", type=float, default=5.0,
                    help="refuse to start alignment with less free GPU memory than this (0 disables)")
    a = ap.parse_args()
    if not (a.chapters or a.books or a.all):
        ap.error("one of --chapters / --books / --all is required")

    ed = a.edition
    cfg = EDITIONS[ed]
    s = al.settings_for(cfg["family"], name_tolerant=True if a.name_tolerant else None)
    want_settings = al.settings_hash(s)
    witness = "name-tolerant" if a.name_tolerant else "strict"
    belts = os.path.join(WORK, "bible", ed)
    verses_dir = os.path.join(belts, "verses")
    os.makedirs(belts, exist_ok=True)

    idx = audio_index(ed)
    if a.write_audio_index:
        # The browser harness serves these bytes under the real release URL.
        # It reads this file rather than re-deriving the mapping in JS: the
        # mirror script is the one place that knows which local file is
        # "brm2_john_001", and a second implementation is a second thing to drift.
        os.makedirs(belts, exist_ok=True)
        out = {asset: path for (path, asset) in idx.values()}
        path = os.path.join(belts, "audio-index.json")
        json.dump(out, open(path, "w", encoding="utf-8"), indent=0)
        print(f"wrote {len(out)} entries -> {path}")
        return 0
    work = chapters_for(a, idx)
    if a.limit:
        work = work[:a.limit]
    print(f"batch-align-bible {ed}: {len(work)} chapters  family {cfg['family']}  settings {want_settings}  "
          f"witness {witness}  started {time.strftime('%Y-%m-%d %H:%M:%S')}", flush=True)
    if a.min_free_vram_gb > 0:
        free = al.vram_free_gb()
        if free is not None and free < a.min_free_vram_gb:
            print(f"PREFLIGHT: only {free:.1f} GB of GPU memory free (< {a.min_free_vram_gb} GB); "
                  f"something else holds the card. Not starting.", flush=True)
            return 3

    # Chapters tools/align-supervisor.py killed for memory. Without this the
    # supervisor's relaunch walks straight back into the chapter that just blew
    # the ceiling and the two spin against each other until max-restarts.
    # batch-align.py carries the same hook; both aligners resume by belt, so the
    # only work a kill costs is the offending unit.
    skip_units = {u for u in os.environ.get("ALIGN_SKIP_UNITS", "").split(",") if u}
    if skip_units:
        print(f"batch-align-bible: skipping {len(skip_units)} chapter(s) the supervisor "
              f"killed for memory: {', '.join(sorted(skip_units))}", flush=True)

    done = skipped = failed = 0
    review = []
    per_book = {}
    t_run = time.time()
    progress_path = os.path.join(belts, "progress.json")

    def note(book_id, key):
        b = per_book.setdefault(book_id, {"done": 0, "skipped": 0, "failed": 0, "review": []})
        if key in b:
            b[key] += 1

    def book_summary(book_id):
        b = per_book.get(book_id)
        if b and (b["done"] or b["failed"]):
            rv = f"  review {b['review']}" if b["review"] else ""
            print(f"  book {book_id}: {b['done']} aligned, {b['skipped']} current, "
                  f"{b['failed']} failed{rv}   elapsed {(time.time() - t_run) / 60:.1f} min", flush=True)

    def checkpoint(last_tag):
        # A machine-readable heartbeat for whoever is watching a 19-hour run.
        try:
            json.dump({"edition": ed, "started": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(t_run)),
                       "updated": time.strftime('%Y-%m-%d %H:%M:%S'), "work": len(work),
                       "done": done, "skipped": skipped, "failed": failed, "last": last_tag,
                       "review": review, "rss_gb": round(al.rss_gb(), 2)},
                      open(progress_path, "w", encoding="utf-8"), indent=1)
        except OSError:
            pass

    last_book = None
    for n, (book_id, chapter) in enumerate(work, 1):
        if last_book is not None and book_id != last_book:
            book_summary(last_book)
        last_book = book_id
        entry = idx.get((book_id, chapter))
        audio = entry[0] if entry else None
        tag = f"{book_id}_{chapter:03d}"
        # Printed BEFORE the work, not with the result: tools/align-supervisor.py
        # names the unit in flight off the log, and a tag that only appears on
        # completion tells it nothing about the chapter that is eating the box.
        print(f"  [{n}/{len(work)}] {tag}  start", flush=True)
        if tag in skip_units:
            print(f"  [{n}/{len(work)}] {tag}  SKIPPED (memory ceiling)", flush=True)
            failed += 1
            note(book_id, "failed")
            continue
        if not audio:
            print(f"  [{n}/{len(work)}] {tag}  NO AUDIO", flush=True)
            failed += 1
            note(book_id, "failed")
            continue
        belt_path = os.path.join(belts, tag + ".json")
        try:
            vpath = verses_json(ed, book_id, chapter, verses_dir)
        except RuntimeError as e:
            print(f"  [{n}/{len(work)}] {tag}  NO VERSES  {e}", flush=True)
            failed += 1
            note(book_id, "failed")
            continue
        if not a.force and is_current(belt_path, want_settings, vpath, audio, witness):
            skipped += 1
            note(book_id, "skipped")
            continue
        t0 = time.time()
        try:
            d = hb.run_chapter(vpath, audio, tag, dict(s), out_dir=belts, quiet=True,
                               fill_guard=not a.no_fill_guard)
        except Exception as e:                                      # noqa: BLE001
            print(f"  [{n}/{len(work)}] {tag}  ERROR {al.err_line(e)}", flush=True)
            failed += 1
            note(book_id, "failed")
            checkpoint(tag)
            continue
        share = proven_share(d)
        done += 1
        note(book_id, "done")
        # After EVERY chapter, not every 25. The 2026-09-02 campaign ran at
        # 0.17x realtime for 27 chapters, then Deuteronomy 28 (737 s, the first
        # chunked emission of the night) filled torch's allocator cache to the
        # card's 16 GB and every chapter after it ran 7x slower (1.3x realtime):
        # Windows WDDM spills allocations past the ceiling into system memory
        # over PCIe and torch never gives the cache back on its own. Returning
        # it costs milliseconds; the models stay resident either way.
        # Sample BOTH memory readers BEFORE the release and again after, and print
        # both pairs on the one line with their own labels. Sampled only after
        # release_caches() every row was a post-release TROUGH: a chapter that
        # spiked to 30 GB and gave it back logged the same as one that never grew,
        # which is exactly the chapter the column exists to find (2026-09-11).
        # The two fields after `rss`/`commit` keep their old position and meaning
        # (the trough) so nothing that parses this line moves; the pre-release pair
        # is appended under its own label. `\s([\d.]+)s\s+rss` still matches.
        rss_pre, commit_pre = al.rss_gb(), al.commit_gb()
        al.release_caches()
        flag = "" if share >= 0.90 else ("  REVIEW" if share >= MIN_PROVEN else "  EXCLUDED")
        if flag:
            review.append((tag, share))
            per_book[book_id]["review"].append(tag)
        print(f"  [{n}/{len(work)}] {tag}  {len(d['verses'])}v  "
              f"C{d['confirmed']} P{d['probed']} R{d['review']}  proven {share:.3f}{flag}"
              f"   {time.time() - t0:5.1f}s  rss {al.rss_gb():.2f} GB "
              f"commit {al.commit_gb():.2f} GB  pre-release rss {rss_pre:.2f} GB commit {commit_pre:.2f} GB", flush=True)
        checkpoint(tag)
    if last_book is not None:
        book_summary(last_book)

    print(f"\ndone {done}  skipped(current) {skipped}  failed {failed}  "
          f"elapsed {(time.time() - t_run) / 60:.1f} min", flush=True)
    checkpoint("END")
    if review:
        print("below the silent-ship bar:")
        for tag, share in sorted(review, key=lambda r: r[1]):
            print(f"  {share:.3f}  {tag}")
    if not a.no_ship:
        ship(ed, belts, want_settings, idx, current_text(ed, verses_dir))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
