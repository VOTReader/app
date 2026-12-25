"""batch-align — volume-scale read-along alignment + audio-sync.js shipper.

  python tools/batch-align.py --volkeys one [--force] [--no-ship]
  python tools/batch-align.py --volkeys study --only study:purity-ch1   # one chapter, the rest carried
  python tools/batch-align.py --measured          # no belt: only the hand-measured lines (audio-sync-measured.json)

Per manifest key in the volume: the dual-leg belt via hone-align.py's run_belt
(resumable — a key whose belt JSON already carries the current settings_hash is
skipped unless --force). Alternate renditions align per-asset into their own
timelines. Then the shipper rebuilds src/data/audio-sync.js:

  AUDIO_SYNC[volKey:letterId] = [[t, bi, cs, ce, part], ...]   (5-tuples, asserted)
  AUDIO_SYNC_ALT[assetId]     = [[t, bi, cs, ce, 0], ...]      (one timeline per asset;
                                a multi-asset rendition's parts split per asset, part 0)

Ship gates (owner policy, unchanged): coverage >= 0.90 ships silent, 0.60-0.90
ships + REVIEW list, < 0.60 EXCLUDED (no read-along — never a wrong highlight).
UNSPOKEN rows and interpolated REVIEW guesses are never in tuples (engine-side).
Other volumes' existing sync rows are preserved verbatim. CORPUS_VERSION is NOT
bumped here — the committer bumps once per ship (see flock-audio-sync.bump_corpus).

Volume keys are whatever prefix AUDIO_MANIFEST carries -- `study` (the Bible/Letter
Studies, study:<chapterId>, 2026-09-11) needed nothing here: the extractor emits the
chapters as Format A, so fragments_for resolves and the study surface reads the rows
under volKey 'study' exactly as LetterView reads a letter's.

Report: tools/_align-work/reports/batch-<volkeys>.txt
"""
import argparse
import importlib.util
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
WORK = os.path.join(BASE, "_align-work")
HONE = os.path.join(WORK, "hone")
REPORTS = os.path.join(WORK, "reports")
SYNC_JS = os.path.join(ROOT, "app", "src", "main", "assets", "src", "data", "audio-sync.js")
# Per AUDIO_SYNC key, the asset ids its rows were aligned against (the belt's
# `parts`). Committed, because the belts are not: check-audio-sync.js compares
# it to AUDIO_MANIFEST so a manifest run that changes a letter's PRIMARY
# recording goes red instead of playing the new voice under the old timings.
PROVENANCE = os.path.join(BASE, "audio-sync-provenance.json")
# Lines whose time was measured in the sound by hand, put over the belt's own at
# every write (r11, 2026-12-25); its "note" says how a row is found and when it lapses.
MEASURED = os.path.join(BASE, "audio-sync-measured.json")

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.path.insert(0, BASE)
import _alignlib as al                                              # noqa: E402

_spec = importlib.util.spec_from_file_location("hone_align", os.path.join(BASE, "hone-align.py"))
ha = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ha)


def _rss_gb():
    """Resident set in GB; the implementation moved to _alignlib.rss_gb so the
    Bible runner's progress line reads the same as this one's."""
    return al.rss_gb()


def belt_path(key, asset=None):
    safe = key.replace(":", "__")
    if asset:
        return os.path.join(HONE, f"{safe}@{asset}.json")
    return os.path.join(HONE, f"{safe}.large-v3.json")


def is_current(path, want_hash, want_frag_hash, want_tracks=None):
    """A belt is reusable only when EVERY input still matches: the settings AND
    the fragment domain it was aligned against. Settings alone was not enough —
    the 2026-08-12 DOM-offset fix changed offsets without touching settings, so
    a 'resume' silently replayed timings addressed to the old character
    positions and shipped them. Belts without the field predate it: recompute.

    want_tracks: the asset ids, in part order, the manifest plays for this belt
    now (AUDIO_MANIFEST for a primary, the rendition's own list for an
    alternate). The belt's file name carries only the FIRST asset, so a part
    added, removed or replaced behind it reused the old belt: no read-along for
    the new part, an orphan row for the old one (W21, 2026-10-13). A belt says
    what it was aligned against in `tracks` (every track it resolved); older
    belts only in `parts` (the tracks it consumed), so those compare exactly.

    A belt built on a TRUNCATED transcript is never current (W23): the
    transcript is not cached, so the next run hears the whole recording."""
    if not os.path.exists(path):
        return False
    try:
        d = json.load(open(path, encoding="utf-8"))
    except ValueError:
        return False
    if d.get("txTruncated"):
        return False
    if want_tracks is not None:
        had = d.get("tracks") or [p.get("asset") for p in d.get("parts") or []]
        if list(had) != list(want_tracks):
            return False
    return (d.get("settings_hash") == want_hash
            and d.get("fragmentsHash") == want_frag_hash)


def metrics(d):
    """(coverage, unspokenShare) — recomputed from the stored rows so belts
    written before the metric fix report on the same footing as fresh ones.
    Coverage excludes UNSPOKEN units (text proven absent from the recording)."""
    rows = d.get("results") or []
    if not rows:
        return d.get("coverage", 0.0), d.get("unspokenShare", 0.0)
    tok_all = sum(r.get("tokens", 0) for r in rows)
    tok_uns = sum(r.get("tokens", 0) for r in rows if r.get("status") == "UNSPOKEN")
    hit = sum(r.get("hit", 0) for r in rows)
    return hit / max(1, tok_all - tok_uns), tok_uns / max(1, tok_all)


def tag_of(cov, unspoken, shipped, total):
    # A large unspoken share means the transcript, not the page, is suspect —
    # never let it flatter the coverage into a silent ship.
    if unspoken > 0.25:
        return "REVIEW"
    if cov >= 0.90:
        return "OK" if shipped == total else "OK-"
    return "REVIEW" if cov >= 0.60 else "EXCLUDED"


def put_measured(rows, part, frags, lines):
    """(rows with the measured `lines` in their places, how many were placed, the lines whose words are gone).

    A line's own row takes the measured time, a line the belt left out gets a row, and one with t null (it is not
    read) loses its row. Rows stand in reading order, which is time order inside one recording."""
    at, gone = {}, []
    for m in lines:
        same = [f for f in frags if f["text"] == m["text"]]
        if not same:
            gone.append(m)
            continue
        f = min(same, key=lambda f: (abs(f.get("bi", f.get("pi")) - m["bi"]), abs(f["cs"] - m["cs"])))
        at[(part, f.get("bi", f.get("pi")), f["cs"])] = (m, f)
    place = lambda r: (r[4], r[1], r[2])                                       # noqa: E731
    end = {place(r): r[3] for r in rows}
    out = [r for r in rows if place(r) not in at]
    out += [[m["t"], p[1], p[2], end.get(p, f["ce"]), part] for p, (m, f) in at.items() if m["t"] is not None]
    out.sort(key=place)
    for a, b in zip(out, out[1:]):
        if a[4] == b[4] == part and a[0] > b[0] and (place(a) in at or place(b) in at):
            raise AssertionError(f"{lines[0]['key']}: a measured line does not stand between its neighbours: {a} {b}")
    return out, len(at), gone


def apply_measured(find, kind):
    """Put the measured lines over the timelines. `find(m)` -> (table, name, part) of the timeline a line belongs to
    now, or None when the app no longer plays that recording there. kind: 'asset' (a letter's own recording, first or
    second voice) or 'section' (a compilation)."""
    if not os.path.exists(MEASURED):
        return
    todo = [m for m in json.load(open(MEASURED, encoding="utf-8"))["rows"] if kind in m]
    groups, placed = {}, 0
    for m in todo:
        at = find(m)
        if at is None:
            print(f"  MEASURED LINE LAPSED  {m['key']} {m['text'][:40]!r}: {m[kind]} is not played there")
        elif at[1] in at[0]:
            groups.setdefault((id(at[0]), at[1], at[2]), (at[0], []))[1].append(m)
    for (_, name, part), (table, lines) in groups.items():
        table[name], n, gone = put_measured(table[name], part, ha.fragments_for(lines[0]["key"])[0], lines)
        placed += n
        for m in gone:
            print(f"  MEASURED LINE LAPSED  {m['key']} {m['text'][:40]!r}: no line of the letter any more")
    print(f"audio-sync-measured.json: {placed} of {len(todo)} lines placed")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--volkeys", default="", help="comma-separated volume keys (e.g. one,two)")
    ap.add_argument("--measured", action="store_true", help="align nothing; put the hand-measured lines in and write")
    ap.add_argument("--force", action="store_true", help="re-run even when settings_hash matches")
    ap.add_argument("--no-ship", action="store_true", help="align only; do not touch audio-sync.js")
    ap.add_argument("--only", default="",
                    help="comma-separated manifest keys to align THIS run; the volume's other keys "
                         "are not failures -- ship() carries their shipped timings forward -- so a "
                         "volume can land one unit per commit")
    a = ap.parse_args()
    if not a.volkeys and not a.measured:
        ap.error("--volkeys or --measured is required")
    vols = set(a.volkeys.split(",")) - {""}
    s = al.settings_for("letters-A")
    want_hash = al.settings_hash(s)
    if a.measured:
        ship(vols, [], want_hash, [k for k in ha.js_object("AUDIO_MANIFEST") if k.split(":", 1)[0] in vols])
        return 0
    os.makedirs(REPORTS, exist_ok=True)

    manifest = ha.js_object("AUDIO_MANIFEST")
    alternates = ha.js_object("AUDIO_ALTERNATES")
    keys = sorted(k for k in manifest if k.split(":", 1)[0] in vols)
    print(f"batch-align: {len(keys)} letters in volumes {sorted(vols)}  settings {want_hash}")
    only = {u for u in a.only.split(",") if u}
    if only - set(keys):
        # A typo here would align nothing and exit 0 with every key "carried forward".
        raise SystemExit(f"--only names keys not in volumes {sorted(vols)}: {sorted(only - set(keys))}")
    if only:
        print(f"batch-align: --only {len(only)} of {len(keys)} key(s); the rest keep their shipped timings")

    # Units tools/align-supervisor.py killed for memory. A relaunch must not
    # walk straight back into the letter that just took 13.4 GB, or the
    # supervisor and this loop spin against each other until max-restarts.
    # Set by the supervisor, empty in a normal run.
    skip_units = {u for u in os.environ.get("ALIGN_SKIP_UNITS", "").split(",") if u}
    if skip_units:
        print(f"batch-align: skipping {len(skip_units)} unit(s) the supervisor killed for memory: "
              + ", ".join(sorted(skip_units)))

    report, failures = [], []
    for n, key in enumerate(keys, 1):
        if only and key not in only:
            continue   # deliberately deferred: no report row, so ship() carries it forward
        if key in skip_units:
            failures.append((key, "SKIPPED — exceeded the supervisor's RSS ceiling"))
            print(f"  [{n}/{len(keys)}] {key}  SKIPPED (memory ceiling)")
            continue
        jobs = [(None, belt_path(key), [r[0] for r in manifest[key]])]
        for reader, assets, *_note in alternates.get(key, []):
            jobs.append((assets[0][0], belt_path(key, assets[0][0]), [x[0] for x in assets]))
        for asset, path, tracks in jobs:
            label = key + (f"@{asset}" if asset else "")
            frag_hash = ha.fragments_hash(ha.fragments_for(key)[0])
            if not a.force and is_current(path, want_hash, frag_hash, tracks):
                d = json.load(open(path, encoding="utf-8"))
            else:
                try:
                    d = ha.run_belt(key, dict(s), asset)
                except Exception as e:
                    failures.append((label, al.err_line(e)))
                    print(f"  [{n}/{len(keys)}] {label}  ERROR {e}")
                    continue
            cov, unspoken = metrics(d)
            shipped = d.get("shipped", len(d.get("tuples", [])))
            total = d.get("fragments", 0)
            tag = tag_of(cov, unspoken, shipped, total)
            report.append((label, cov, shipped, total,
                           d.get("confirmed", 0), d.get("probed", 0), d.get("review", 0),
                           tag, unspoken))
        # After EVERY letter, drop the per-recording arrays and let torch return
        # its blocks. The MODELS stay -- reloading those per item is the fault
        # the singletons exist to avoid -- but everything around them grows.
        #
        # This was every 25 until 2026-09-04, and Machine Ops measured what that
        # costs on a shared card: 37 minutes with 119-209 MiB free of 16,303,
        # one child, its host RSS a comfortable 4.14 GB. Resident memory and VRAM
        # are not correlated here -- the tensors are on the card -- so the RSS
        # ceiling could not see it, and torch never hands the allocator cache
        # back on its own. batch-align-bible.py has released per chapter since
        # the night one chapter filled the cache and every chapter after it ran
        # 7x slower (WDDM spills past the ceiling into system memory over PCIe).
        # The letters pay the same tax for the same reason; the release costs
        # milliseconds against a ~25 s letter.
        al.release_caches()
        if n % 5 == 0 or n == len(keys):
            # Resident memory rides the progress line. The 2026-08-26 run grew
            # from 7.8 GB to 15.3 GB and then stopped completing anything --
            # one core pinned, no belt for 45 minutes -- because run_belt built
            # a fresh whisper + MMS leg per letter. That is fixed, but a creep
            # that is invisible is a creep nobody catches twice.
            print(f"  [{n}/{len(keys)}] {key} done   rss {_rss_gb():.2f} GB "
                  f"commit {al.commit_gb():.2f} GB", flush=True)

    rep_path = os.path.join(REPORTS, f"batch-{'-'.join(sorted(vols))}.txt")
    with open(rep_path, "w", encoding="utf-8") as f:
        ok = sum(1 for r in report if r[7].startswith("OK"))
        f.write(f"batch-align {sorted(vols)}  settings {want_hash}\n")
        f.write(f"{ok} OK / {sum(1 for r in report if r[7]=='REVIEW')} REVIEW / "
                f"{sum(1 for r in report if r[7]=='EXCLUDED')} EXCLUDED of {len(report)} "
                f"({len(failures)} errors)\n\n")
        for label, cov, shp, tot, c, p, rv, tag, uns in sorted(report, key=lambda r: r[1]):
            u = f" U{uns:.2f}" if uns else ""
            f.write(f"  {cov:.3f}  {tag:8s} {shp:>3}/{tot:<3} C{c} P{p} R{rv}{u}  {label}\n")
        for label, err in failures:
            f.write(f"  ERROR  {label}  {err}\n")
    print(f"report -> {rep_path}")

    if a.no_ship:
        return 0
    ship(vols, report, want_hash, keys, alternates)
    return 0 if not failures else 1


def provenance_for(sync):
    """key -> the asset ids the shipped primary rows were aligned against.

    Read from each key's belt (`parts[].asset`, one per part index the tuples
    carry). A key whose belt is gone -- carried forward after a crash or a
    memory kill -- keeps what the previous sidecar said; a key nothing can vouch
    for is None, and check-audio-sync.js fails on it rather than guessing.
    one:and-he-shall-be-called-i-am shipped a month of Benjamin's voice under
    text-to-speech timings because nothing recorded which recording a
    letter-keyed timeline belonged to; this is that record.
    """
    prev = {}
    if os.path.exists(PROVENANCE):
        try:
            prev = json.load(open(PROVENANCE, encoding="utf-8")).get("primary", {})
        except ValueError:
            prev = {}
    out = {}
    for key in sorted(sync):
        assets = None
        path = belt_path(key)
        if os.path.exists(path):
            try:
                parts = json.load(open(path, encoding="utf-8")).get("parts") or []
                assets = [p.get("asset") for p in parts if p.get("asset")] or None
            except ValueError:
                assets = None
        out[key] = assets if assets else prev.get(key)
    return out


def _sidecar():
    """The committed sidecar as written last time, or {} (first run, or unreadable)."""
    if os.path.exists(PROVENANCE):
        try:
            return json.load(open(PROVENANCE, encoding="utf-8"))
        except ValueError:
            pass
    return {}


def write_provenance(sync, excluded=None):
    prov = provenance_for(sync)
    body = {
        "note": ("Auto-generated by tools/batch-align.py ship(). DO NOT EDIT. primary[key] = the "
                 "asset ids (one per part) the AUDIO_SYNC rows for that key were aligned against, "
                 "read from the belt; null = no belt vouches for the rows. check-audio-sync.js "
                 "fails a key whose entry is null or differs from AUDIO_MANIFEST[key]. "
                 "excluded[key | 'alt:'+assetId] = why the shipper deliberately ships no timeline "
                 "there while its recording is on offer (EXCLUDED below the ship gate, or no rows); "
                 "check-audio-sync.js's coverage floor lets exactly these leave."),
        "primary": prov,
        "excluded": dict(sorted((excluded or {}).items())),
    }
    with open(PROVENANCE, "w", encoding="utf-8", newline="\n") as f:
        json.dump(body, f, indent=0, sort_keys=True)
        f.write("\n")
    unknown = sum(1 for v in prov.values() if not v)
    print(f"audio-sync-provenance.json: {len(prov)} keys, {unknown} with no belt to vouch for them, "
          f"{len(body['excluded'])} deliberately without a timeline")
    return prov


def rendition_assets(alternates, key, first):
    """The asset ids, in part order, of the alternate rendition of `key` whose
    first part is `first` (its belt is named after that asset); [] if none is."""
    for _reader, assets, *_note in alternates.get(key, []):
        if assets and assets[0][0] == first:
            return [x[0] for x in assets]
    return []


def ship(vols, report, want_hash, keys=(), alternates=None):
    """Rebuild audio-sync.js: replace this volume's keys, keep everything else."""
    if alternates is None:
        alternates = ha.js_object("AUDIO_ALTERNATES")
    sync, alt = {}, {}
    if os.path.exists(SYNC_JS):
        prev = open(SYNC_JS, encoding="utf-8").read()
        m = re.search(r"var AUDIO_SYNC = (\{.*?\n\});", prev, re.S)
        if m:
            sync = json.loads(m.group(1))
        m = re.search(r"var AUDIO_SYNC_ALT = (\{.*?\n\});", prev, re.S)
        if m:
            alt = json.loads(m.group(1))
    # A key this run produced NO report row for -- it raised, or the
    # supervisor's RSS ceiling skipped it -- keeps the timings it already
    # ships. Rebuilding from `report` alone DELETED them, so one CTC failure
    # or one memory spike silently became a coverage regression in a file no
    # gate compares against its previous self. A deliberate drop still works
    # and is tested: an EXCLUDED unit HAS a report row, and a key no longer in
    # the manifest is not in `keys`.
    # Only a PRIMARY's own row counts (W19, 2026-10-13): an alternate's label is
    # key@asset, and stripping the '@' let a rendition that aligned stand in for
    # a primary that raised -- which was then neither carried nor rebuilt.
    reported = {label for label, *_rest in report if "@" not in label}
    keys = set(keys)
    carried = {k: v for k, v in sync.items()
               if k.split(":", 1)[0] in vols and k in keys and k not in reported}
    sync = {k: v for k, v in sync.items() if k.split(":", 1)[0] not in vols}
    sync.update(carried)
    for k in sorted(carried):
        print(f"  CARRIED FORWARD  {k}  (no result this run -- its shipped timings are kept)")

    # AUDIO_SYNC_ALT starts from the assets AUDIO_ALTERNATES still owns (W20). Its
    # entries were only ever written, so a retired rendition's rows outlived it and
    # failed check-audio-sync's NO-ALTERNATE-OWNER for good. An owned rendition
    # this run did not reach keeps its rows, exactly as a primary is carried.
    owned = {x[0] for rends in alternates.values() for _reader, assets, *_note in rends for x in assets}
    for a in sorted(set(alt) - owned):
        print(f"  RETIRED ALTERNATE  {a}  (no longer in AUDIO_ALTERNATES -- its timeline leaves)")
    alt = {a: rows for a, rows in alt.items() if a in owned}

    # What this run deliberately leaves without a timeline while its recording is
    # on offer: an EXCLUDED unit (owner policy: never a wrong highlight), a belt
    # with no rows, an alternate part the re-run placed nothing in. The old rows
    # leave with it -- a re-cut that now aligns badly must not keep painting the
    # previous cut's timing -- and the sidecar says so, because the coverage floor
    # otherwise reads every such drop as a lost timeline and refuses the commit.
    dropped = {}
    shipped_n = alt_n = 0
    for label, cov, shp, tot, c, p, rv, tag, uns in report:
        key, _, asset = label.partition("@")
        d, tuples = None, []
        if tag != "EXCLUDED":
            d = json.load(open(belt_path(key, asset or None), encoding="utf-8"))
            tuples = d.get("tuples", [])
        why = f"{tag} {cov:.3f}" if tag == "EXCLUDED" else f"{tag} {cov:.3f}, no rows"
        assert all(len(t) == 5 for t in tuples), f"non-5-tuple in {label}"
        if not asset:
            if tuples:
                sync[key] = tuples
                shipped_n += 1
            else:
                dropped[key] = why
            continue
        # split a rendition's parts into per-asset timelines, part 0 each; every
        # asset of the rendition is rebuilt from this belt or leaves
        part_assets = {pr["part"]: pr["asset"] for pr in (d or {}).get("parts", [])}
        rend = rendition_assets(alternates, key, asset) or [asset]
        for aid in set(rend) | set(part_assets.values()):
            alt.pop(aid, None)
        for part_idx, aid in part_assets.items():
            rows = [[t, bi, cs, ce, 0] for t, bi, cs, ce, pt in tuples if pt == part_idx]
            if rows and aid in owned:
                alt[aid] = rows
                alt_n += 1
        for aid in rend:
            if aid not in alt and aid in owned:
                dropped["alt:" + aid] = why

    manifest = ha.js_object("AUDIO_MANIFEST")

    def timeline_of(m):
        parts = [r[0] for r in manifest.get(m["key"], [])]
        if m["asset"] in parts:
            return sync, m["key"], parts.index(m["asset"])
        return (alt, m["asset"], 0) if m["asset"] in owned else None
    apply_measured(timeline_of, "asset")

    # The register carries over: a record leaves when its timeline ships again or
    # its recording leaves the manifest; another volume's records are not this run's.
    excluded = {}
    for k, why in (_sidecar().get("excluded") or {}).items():
        if k.startswith("alt:"):
            if k[4:] in owned and k[4:] not in alt:
                excluded[k] = why
        elif k not in sync and (k.split(":", 1)[0] not in vols or k in keys):
            excluded[k] = why
    excluded.update(dropped)
    for k in sorted(dropped):
        print(f"  NO TIMELINE  {k}  ({dropped[k]} -- deliberate; recorded for the coverage floor)")

    lines = [json.dumps(k) + ":" + json.dumps(sync[k]) for k in sorted(sync)]
    alt_lines = [json.dumps(k) + ":" + json.dumps(alt[k]) for k in sorted(alt)]
    body = (
        "/* AUDIO SYNC — read-along timings, generated by tools/batch-align.py\n"
        "   (settings " + want_hash + "; supersedes align-audio.py output volume by volume).\n"
        "   DO NOT EDIT. AUDIO_SYNC[\"volKey:letterId\"] = [[startSec, blockIndex,\n"
        "   charStart, charEnd, partIndex], ...] — clause/sentence onsets, belt-proven\n"
        "   only (no interpolations, no unspoken text). Format-B rows use charStart =\n"
        "   charEnd = -1 (whole-paragraph paint). Offsets live in the block's DOM\n"
        "   textContent domain. AUDIO_SYNC_ALT[assetId] = same shape, one timeline per\n"
        "   alternate-rendition asset, partIndex always 0. */\n"
        "var AUDIO_SYNC = {\n" + ",\n".join(lines) + "\n};\n"
        "var AUDIO_SYNC_ALT = {\n" + ",\n".join(alt_lines) + "\n};\n")
    open(SYNC_JS, "w", encoding="utf-8", newline="\n").write(body)
    print(f"audio-sync.js: {len(sync)} letters ({shipped_n} from this batch, "
          f"{len(carried)} carried forward), {len(alt)} alternate timelines ({alt_n} new)")
    write_provenance(sync, excluded)


if __name__ == "__main__":
    sys.exit(main())
