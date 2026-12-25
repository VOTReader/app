"""validate-bible-sync — the Bible read-along data file, checked the way a gate would.

  py -3.13 tools/validate-bible-sync.py [--edition brm-kjv] [--data <path>] [--structural]

Read-only. For every chapter in src/data/bible-sync-<edition>.js:
  - the array has one slot per verse NUMBER, 1..max(n), of the CURRENT reference
    corpus (a fresh extract through tools/extract-bible-verses.mjs, never the
    cache) -- NOT one per verse: an edition may number sparsely, and a slot it
    has no verse for is excluded by versification, reported by name
  - no slot carries a timing for a verse number the edition does not have
  - slots are non-negative integers; the non-zero onsets never step backwards
  - the last onset lies inside the chapter's local audio (ffprobe)
  - the belt on disk is current: today's settings hash, the fresh verses hash,
    the local mp3's byte size; its proven share clears the 60% ship gate
  - the shipped array is byte-equal to what ship() rebuilds from that belt
and every belt that clears the gate has a chapter in the file (nothing silently
dropped). Exit 1 on any problem; the summary names each one.

--structural (CI, any clone without the belts or the audio): only the checks that
need nothing but the repo -- one slot per verse of the current corpus, integer
non-negative slots, onsets never stepping backwards. The belt / audio / rebuild
checks are the pre-commit hook's job on the machine that aligned. The summary
line says which mode ran so a log can never be mistaken for the full gate.

This is the gate the pipeline lacked when c40 shipped: check-audio-sync covers
the letters, validate-schemas never looks at this file. Wired into pre-commit
(full) and CI (structural) in c43.
"""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
DATA = os.path.join(ROOT, "app", "src", "main", "assets", "src", "data")
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, BASE)
import _alignlib as al                                              # noqa: E402


def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def ffprobe_dur(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                        "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return None


def flat_translation_map(translation):
    """The whole bible-<code>.js map in one read (the flat-map translations only).
    Byte-for-byte the same verses the per-chapter extractor returns for these files
    (it reads the same global and only String()s the text), so hashing them here is
    hashing what the belts were stamped with -- but 1,189 node spawns become one
    json.loads. NKJV (books.js, Format C with sections) still goes through the
    extractor: that shape and the matthew-plain alias live there."""
    if translation == "nkjv":
        return None
    path = os.path.join(DATA, f"bible-{translation}.js")
    if not os.path.exists(path):
        # A MARKER translation has no flat map: tsot-matthew's 'vot-matthew' names the
        # text the Matthew SCREEN renders (matthew.js), which only the extractor can
        # read. Route it there like nkjv rather than crash CI's --all-editions leg on
        # the first partial edition (2026-09-13).
        return None
    prefix = "var BIBLE_" + translation.upper() + " = "
    src = open(path, encoding="utf-8").read()
    if not src.startswith(prefix):
        return None
    # The text is the file's first value; what stood in its mended verses (BIBLE_X_WAS) follows it.
    verses, end = json.JSONDecoder().raw_decode(src, len(prefix))
    return verses if src[end:end + 1] == ";" else None


def fresh_verses(bab, ed, book, ch, tmp, flat=None, every=None):
    if flat is not None:
        rows = flat.get("matthew-plain" if book == "matthew" else book, {}).get(str(ch))
        if rows is None:
            return None
        return sorted(({"n": r["n"], "text": str(r["text"])} for r in rows), key=lambda r: r["n"])
    if every is not None and str(ch) in every.get(book, {}):
        return every[book][str(ch)]
    path = os.path.join(tmp, f"{book}_{ch:03d}.json")
    r = subprocess.run(["node", os.path.join(BASE, "extract-bible-verses.mjs"), book, str(ch), path,
                        "--translation", bab.EDITIONS[ed]["translation"]],
                       capture_output=True, encoding="utf-8", errors="replace", cwd=ROOT)
    if r.returncode != 0 or not os.path.exists(path):
        return None
    return json.load(open(path, encoding="utf-8"))["verses"]


def rebuild(belt, pinned=False):
    """ship()'s per-chapter array, re-derived independently. A chapter shipped below the gate by a pin keeps only
    its proven rows (CONFIRMED / PROBED*), the rest dark. An empty belt is an empty array, never a crash (al5)."""
    rows = belt.get("verses") or []
    if not rows:
        return []
    arr = [0] * max(r["n"] for r in rows)
    for r in rows:
        t = r.get("t")
        status = str(r.get("status", ""))
        if pinned and not (status == "CONFIRMED" or status.startswith("PROBED")):
            continue
        if t is not None and status != "UNSPOKEN":
            arr[r["n"] - 1] = max(1, int(round(t * 100)))   # 1, never 0: 0 reads as unproven (ship())
    last = 0
    for i, v in enumerate(arr):
        if v and v <= last:
            arr[i] = 0                  # at or before the onset above: dark (ship(), v14-corpus-03)
        elif v:
            last = v
    return arr


def audio_end_problem(last_s, dur):
    """The past-the-end check's verdict. ffprobe failing used to SKIP the check silently (al5)."""
    if dur is None:
        return "could not read the audio's length (ffprobe), so the last onset is unchecked"
    if last_s >= dur:
        return f"last onset {last_s:.2f}s is past the audio end {dur:.2f}s"
    return None


def belts_on_disk(belts_dir):
    """Every belt dict in an edition's folder; none (not a crash) when the folder is missing (al5)."""
    if not os.path.isdir(belts_dir):
        return
    for name in sorted(os.listdir(belts_dir)):
        if not name.endswith(".json") or name.endswith(".tx.json") or ".wav." in name or name.startswith(("CAMPAIGN", "progress", "audio-index")):
            continue
        d = json.load(open(os.path.join(belts_dir, name), encoding="utf-8"))
        if isinstance(d, dict) and "verses" in d:
            yield d


def edition_vol_key(ed):
    """The edition's player volKey ('web-ebible' -> 'bible-web'), read from the registry in audio-track.js."""
    src = open(os.path.join(ROOT, "app", "src", "main", "assets", "src", "utils", "audio-track.js"), encoding="utf-8").read()
    m = re.search(r"'" + re.escape(ed) + r"': Object\.freeze\(\{.*?volKey: '([^']+)'", src, re.S)
    return m.group(1) if m else None


def load_partial_map():
    """bible-audio-manifest.js's BIBLE_SYNC_PARTIAL ("volKey:bookId" -> timed chapters); absent = none partial."""
    src = open(os.path.join(DATA, "bible-audio-manifest.js"), encoding="utf-8").read()
    m = re.search(r"^var BIBLE_SYNC_PARTIAL = (\{.*?\});$", src, re.M)
    return json.loads(m.group(1)) if m else {}


def check(ed, a):
    """Validate ONE edition's data file. Returns 0 when it is clean. The extractor's temp folder is removed after
    every run (it was left behind each time; al5)."""
    with tempfile.TemporaryDirectory(prefix="bible-sync-validate-") as tmp:
        return _check(ed, a, tmp)


def _check(ed, a, tmp):
    bab = load(os.path.join(BASE, "batch-align-bible.py"), "batch_align_bible")
    if ed not in bab.EDITIONS:
        print(f"FAIL: src/data/bible-sync-{ed}.js exists but {ed!r} is not a known edition "
              f"in batch-align-bible.py (known: {', '.join(sorted(bab.EDITIONS))})")
        return 1
    want = al.settings_hash(al.settings_for(bab.EDITIONS[ed]["family"]))
    structural = a.structural
    idx = {} if structural else bab.audio_index(ed)
    belts_dir = os.path.join(BASE, "_align-work", "bible", ed)
    flat = flat_translation_map(bab.EDITIONS[ed]["translation"])
    every = bab.extract_all(bab.EDITIONS[ed]["translation"], tmp) if flat is None else None
    data_path = a.data or os.path.join(DATA, f"bible-sync-{ed}.js")
    src = open(data_path, encoding="utf-8").read()
    var = "BIBLE_SYNC_" + ed.upper().replace("-", "_")
    m = re.search(r"var " + var + r" = (\{.*\});", src, re.S)
    if not m:
        print(f"FAIL: {var} not found in {data_path}")
        return 1
    table = json.loads(m.group(1))
    problems = []
    pinned = []                 # chapters in the file below the gate by bab.GATE_PINS (printed, never silent)
    chapters = slots = zeros = 0
    shipped = set()
    absent = []                 # slots this edition has no verse for
    for book in table:
        for ch_s, arr in table[book].items():
            ch = int(ch_s)
            tag = f"{book}_{ch:03d}"
            chapters += 1
            shipped.add((book, ch))
            verses = fresh_verses(bab, ed, book, ch, tmp, flat, every)
            if verses is None:
                problems.append((tag, "reference verses could not be extracted"))
                continue
            slots += len(arr)
            zeros += sum(1 for v in arr if not v)
            # ONE SLOT PER VERSE NUMBER, not one per verse. The array is
            # addressed by the edition's own verse numbers (ship() writes
            # arr[n - 1] and sizes to max(n)), and some editions number
            # SPARSELY: the WEB omits acts 8:37, acts 15:34, acts 24:7 and
            # luke 17:36 while keeping the verses after each gap at their own
            # numbers. Comparing against len(verses) failed all four of those
            # chapters on a correctly shipped file -- measured 2026-09-05
            # against a fixture built by ship()'s own formula, and it would
            # have blocked the WEB ship. rebuild() below already used max(n);
            # the two legs of this gate disagreed and only one of them fired.
            nums = {v["n"] for v in verses}
            if not nums:
                # The old len() comparison degraded into a plain problem line
                # here; max() would raise and take the whole gate down with it,
                # and a gate that crashes is a gate someone bypasses.
                problems.append((tag, "reference corpus has no verses for this chapter"))
                continue
            want_len = max(nums)
            if len(arr) != want_len:
                problems.append((tag, f"{len(arr)} slots for verse numbers 1..{want_len}"))
            # The other half, and the one that catches a DENSE shipper: a
            # timing may only sit at a slot this edition actually numbers.
            # Packing rows densely puts acts 8's verse 38 at index 36, i.e. at
            # verse 37, which the WEB does not have -- the array stays a
            # plausible length and every other check here passes.
            stray = [i + 1 for i, v in enumerate(arr) if v and (i + 1) not in nums]
            if stray:
                problems.append((tag, f"timed at verse {', '.join(map(str, stray[:5]))}"
                                      f"{' …' if len(stray) > 5 else ''}, which this edition does not have"))
            # A ZERO slot the edition has no verse for is EXCLUDED BY
            # VERSIFICATION, not untimed. Reported apart from the unproven zeros
            # so no later session chases it as an alignment gap (Orchestrator,
            # 2026-09-05). It must stay a subset of the zeros: a NON-zero slot at
            # a verse number the edition lacks is the `stray` defect above, and
            # counting it here made the summary print "-2 unproven" on a dense
            # file -- a nonsense number that still reads like a count.
            for n in range(1, len(arr) + 1):
                if n not in nums and not arr[n - 1]:
                    absent.append(f"{book} {ch}:{n}")
            if any((not isinstance(v, int)) or isinstance(v, bool) or v < 0 for v in arr):
                problems.append((tag, "non-integer or negative slot"))
            last = 0
            for i, v in enumerate(arr):
                if v and v <= last:
                    problems.append((tag, f"onset does not step forward at verse {i + 1} "
                                          "(a tie paints only the later verse)"))
                if v:
                    last = v
            if structural:
                continue
            entry = idx.get((book, ch))
            if not entry:
                problems.append((tag, "no local audio for this chapter"))
                continue
            end_problem = audio_end_problem(last / 100.0, ffprobe_dur(entry[0]))
            if end_problem:
                problems.append((tag, end_problem))
            bp = os.path.join(belts_dir, tag + ".json")
            if not os.path.exists(bp):
                problems.append((tag, "no belt on disk"))
                continue
            belt = json.load(open(bp, encoding="utf-8"))
            fresh_hash = al.sha10(json.dumps([[x["n"], x["text"]] for x in verses],
                                             ensure_ascii=False, separators=(",", ":")))
            if belt.get("settings_hash") != want:
                problems.append((tag, f"belt settings {belt.get('settings_hash')} != {want}"))
            if belt.get("versesHash") != fresh_hash:
                problems.append((tag, "belt versesHash != current corpus text"))
            if belt.get("audioSize") != os.path.getsize(entry[0]):
                problems.append((tag, "belt audioSize != local mp3 (audio changed since alignment)"))
            pin = bab.gate_pin(ed, belt)
            if bab.proven_share(belt) < bab.MIN_PROVEN and pin is None:
                problems.append((tag, f"proven share {bab.proven_share(belt):.3f} below the gate"))
            elif pin is not None and bab.proven_share(belt) >= bab.MIN_PROVEN:
                # the register only shrinks: a pin the chapter no longer needs is a lie about it
                problems.append((tag, f"GATE_PINS lists this chapter but it clears the gate on its own ({bab.proven_share(belt):.3f}); retire the pin"))
            elif pin is not None:
                pinned.append(f"{tag} ({bab.proven_share(belt):.3f}: {pin})")
            if rebuild(belt, pinned=pin is not None and bab.proven_share(belt) < bab.MIN_PROVEN) != arr:
                problems.append((tag, "shipped array != rebuilt from belt"))
    # every gate-clearing current belt must be in the file. A partly aligned book
    # ships its finished chapters (Corbin 2026-10-23 15:4x; before that a partial
    # book was held back whole), so no clearing belt is ever expected absent.
    missing = []
    if not structural and not os.path.isdir(belts_dir):
        problems.append((ed, f"no belt folder {belts_dir}"))
    for d in ([] if structural else belts_on_disk(belts_dir)):
        key = (d.get("bookId"), d.get("chapter"))
        entry = idx.get(key)
        if (d.get("settings_hash") == want and entry and d.get("audioSize") == os.path.getsize(entry[0])
                and bab.clears_gate(ed, d) and key not in shipped):
            missing.append(f"{key[0]}_{key[1]:03d}")
    for tag in sorted(missing):
        problems.append((tag, "current belt clears the gate but is not in the data file"))
    if pinned:
        print("  shipped BELOW the gate by GATE_PINS (proven rows only, the rest dark): " + "; ".join(sorted(pinned)))
    # The library labels a partly timed book "N of M chapters" from the audio
    # manifest's BIBLE_SYNC_PARTIAL (gen-bible-audio-manifest.mjs). A stale map
    # labels a book wrong, or not at all, so it must agree with this file: each
    # entry of this edition lists exactly the shipped chapters, and (full mode,
    # where the audio index says what is recorded) every partly timed book has one.
    vol = edition_vol_key(ed)
    if not vol:
        problems.append((ed, "no volKey for this edition in audio-track.js: the BIBLE_SYNC_PARTIAL check cannot run"))
    partial_map = load_partial_map()
    shipped_by_book = {}
    for book, ch in shipped:
        shipped_by_book.setdefault(book, set()).add(ch)
    mine = {k.split(":", 1)[1]: v for k, v in partial_map.items() if vol and k.startswith(vol + ":")}
    for book, chs in sorted(mine.items()):
        if sorted(chs) != sorted(shipped_by_book.get(book, ())):
            problems.append((book, f"bible-audio-manifest.js BIBLE_SYNC_PARTIAL lists {len(chs)} timed chapter(s), "
                                   f"the data file ships {len(shipped_by_book.get(book, ()))}: re-run gen-bible-audio-manifest.mjs"))
    if not structural:
        recorded = {}
        for book, ch in idx:
            recorded.setdefault(book, set()).add(ch)
        partial = {b: (len(shipped_by_book.get(b, ())), len(chs)) for b, chs in recorded.items()
                   if shipped_by_book.get(b, set()) != chs}
        for book in sorted(set(partial) - set(mine)):
            problems.append((book, f"partly timed ({partial[book][0]} of {partial[book][1]}) but not in "
                                   f"bible-audio-manifest.js BIBLE_SYNC_PARTIAL: re-run gen-bible-audio-manifest.mjs"))
        if partial:
            print("  partial books (finished chapters ship, labelled N of M): "
                  + ", ".join(f"{b} {h} of {w}" for b, (h, w) in sorted(partial.items())))

    mode = "STRUCTURAL (corpus shape only; belts + audio not checked)" if structural else "FULL"
    print(f"{data_path}: {chapters} chapters, {slots} verse slots, {slots - zeros} timed, "
          f"{zeros - len(absent)} unproven, {len(absent)} excluded by versification  "
          f"(settings {want}, audio index {len(idx)} chapters, mode {mode})")
    if absent:
        # Named, because an unnamed count is what a later session mistakes for
        # an alignment gap and spends card time chasing.
        print(f"  excluded by versification ({len(absent)}): {', '.join(absent[:20])}"
              f"{' …' if len(absent) > 20 else ''}")
    if problems:
        print(f"FAIL: {len(problems)} problem(s)")
        for tag, why in problems[:200]:
            print(f"  {tag:22s} {why}")
        return 1
    if structural:
        print("OK (structural): every chapter has one integer slot per corpus verse and onsets never step back")
        return 0
    print("OK: every chapter matches its corpus, its audio and its belt; every current belt is shipped")
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--edition", default="brm-kjv")
    ap.add_argument("--data", help="data file to check (default src/data/bible-sync-<edition>.js)")
    ap.add_argument("--structural", action="store_true",
                    help="corpus-shape checks only: no belts, no local audio, no ffprobe (CI)")
    # Both callers -- ci.yml and .githooks/pre-commit -- used to invoke this with
    # no --edition at all, so they checked brm-kjv and nothing else while their
    # own comments claimed "every chapter in src/data/bible-sync-*.js". The
    # hook's trigger already matches any bible-sync-<edition>.js, so the WEB
    # edition now being aligned would have STAGED a new timings file, FIRED the
    # gate, and had the gate validate a different file and pass. A gate that runs
    # on the wrong input is worse than none: it reads as coverage.
    ap.add_argument("--all-editions", action="store_true",
                    help="check every src/data/bible-sync-<edition>.js on disk")
    a = ap.parse_args()
    if not a.all_editions:
        return check(a.edition, a)
    if a.data:
        ap.error("--data names one file and cannot be combined with --all-editions")
    pat = re.compile(r"^bible-sync-(.+)\.js$")
    eds = sorted(m.group(1) for m in map(pat.match, os.listdir(DATA)) if m)
    if not eds:
        print("FAIL: --all-editions found no src/data/bible-sync-*.js to check")
        return 1
    # Every edition is checked even after one fails: a short report hides the
    # rest, and the point of the flag is that nothing goes unlooked-at.
    return max(check(ed, a) for ed in eds)


if __name__ == "__main__":
    sys.exit(main())
