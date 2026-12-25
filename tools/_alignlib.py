"""_alignlib — shared core of the VOTReader read-along forced-alignment pipeline.

Importable (underscore name keeps it out of the CLI namespace):

    import _alignlib as al

WHAT LIVES HERE
  normalizers   norm_token / ascii_fold / spoken_words / is_digit_token
  matcher       tok_match + nw_align (global Needleman-Wunsch, bytearray backpointers)
  leg B         WhisperLeg  — faster-whisper large-v3 word timestamps (+ JSON cache)
  leg A         MMSLeg      — torchaudio MMS_FA (wav2vec2 CTC) forced alignment over
                              UNITS (a verse, a sentence, a paragraph) with star tokens
  adjudication  probe() + belt()  — CONFIRMED / PROBED_A / PROBED_B / REVIEW
  registry      SETTINGS_BASE + FAMILIES + settings_for/settings_hash/emit_settings_sheet

TWO DOMAINS, ON PURPOSE
  whisper domain (norm_token): lowercase, curly quotes folded, everything but
    [a-z0-9'] stripped. Apostrophes are KEPT — "lord's" and "lords" are different
    words to the matcher and the transcript spells the apostrophe out.
  MMS domain (spoken_words): the CTC dictionary is a-z + apostrophe only. Hyphens,
    dashes and slashes SPLIT first ("YAHUSHUA-YAHUWAH" is two spoken words, not one
    30-character token the aligner would smear across a breath). Digit-bearing
    tokens survive tokenisation (is_digit_token flags them) but the CTC stream
    renders them as a bare star: the dictionary has no digits, and dropping the word
    outright would slide every following wordTs index off its token.

DETERMINISM CONTRACT
  Transcripts are cached by asset id; MMS forced alignment is a deterministic
  argmax path. settings_hash() stamps outputs so a settings change is visible and
  (in the batch shipper) invalidates belts without invalidating transcripts.
"""
import difflib
import hashlib
import json
import os
import re
import subprocess
import sys
import unicodedata

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
WORK = os.path.join(BASE, "_align-work")

# ------------------------------------------------------------- normalizers --

_CURLY = {"’": "'", "‘": "'", "‛": "'", "ʼ": "'", "´": "'"}
# hyphen-minus, the U+2010..U+2015 dash block, slashes and the soft hyphen: all
# WORD BOUNDARIES for the spoken domain.
_WORD_SPLIT = re.compile(r"[-‐‑‒–—―/\\­]+")


def norm_token(w):
    """Whisper-domain token: lowercase, curly quotes folded, [^a-z0-9'] stripped."""
    w = str(w).lower()
    for a, b in _CURLY.items():
        w = w.replace(a, b)
    return re.sub(r"[^a-z0-9']", "", w)


def _norm_token_legacy(w):
    """Pre-_alignlib letters normalizer — apostrophes stripped as well.

    Kept for one reason: the archived transcript caches under _align-work/tx-hone/
    were written with it, so the byte-stability gate (hone-align.py --legacy) has to
    normalise fragment tokens the same way it normalised those transcripts."""
    return re.sub(r"[^a-z0-9]", "", str(w).lower())


def normalizer(s):
    """The token normalizer this settings dict asks for."""
    return norm_token if s.get("norm_apostrophes", True) else _norm_token_legacy


def match_normalizer(s, words):
    """The normalizer that puts reference tokens in the SAME domain as `words`.

    Both sides of the matcher have to agree on apostrophes or "lord's" never meets
    "lords". A transcript that contains no apostrophe anywhere was produced in the
    apostrophe-free domain (that is how the archived caches were written), so
    reference tokens are folded the same way."""
    if s.get("norm_apostrophes", True) and any("'" in w[0] for w in words):
        return norm_token
    return _norm_token_legacy


def ascii_fold(s):
    """Curly quotes -> straight, dashes/ellipsis -> space, then NFKD to bare ASCII."""
    s = str(s)
    for a, b in _CURLY.items():
        s = s.replace(a, b)
    s = s.replace("“", '"').replace("”", '"')
    s = s.replace("—", " ").replace("–", " ").replace("…", " ")
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()


def spoken_words(text):
    """MMS-domain spoken tokens: a-z + apostrophe (digit tokens kept, see module doc).

    Punctuation SPLITS, never fuses: Format A fragments join segments without a
    space ("Thus says The Lord:Beloved, ..."), and the old strip-inward rule
    minted phantom tokens ("lordbeloved") that no transcript could ever match —
    both dotted first sentences of 2026-08-10 trace to exactly this."""
    out = []
    for t in re.split(r"[^A-Za-z0-9']+", ascii_fold(str(text)).lower()):
        t = t.strip("'")
        if t:
            out.append(t)
    return out


def is_digit_token(tok):
    """True for a spoken token carrying a digit — no CTC dictionary entry exists."""
    return bool(re.search(r"[0-9]", tok or ""))


# ----------------------------------------------------------------- matcher --

def tok_match(a, b, names=None, iah=True):
    """'exact' | 'prefix' | 'name' | None. Prefix = stem match, guarded against short words.

    `a` is the SPOKEN token (transcript / probe), `b` the REFERENCE token -- every
    caller keeps that order, and the third kind depends on it: 'name' is the
    name-tolerant witness (2026-09-22), granted only when `b` is in `names`, the
    chapter's proper nouns (name_tokens), and the two sound alike (name_alike).
    Ordinary words never get it: "there"/"three" share a consonant skeleton and
    would false-confirm a stamp on scripture's formulaic lines. iah=False is
    tolerance 1's hearing of a name (no -iah rule), kept for probe_ok's first pass."""
    if a == b:
        return "exact"
    if len(a) > 4 and len(b) > 2 and (a.startswith(b) or b.startswith(a)):
        return "prefix"
    if names and b in names and name_alike(a, b, iah):
        return "name"
    return None


# Capitalised words that are not names. A sentence opener ("Then", "There") is
# capitalised too, and the stoplist is what keeps it out of the tolerant set.
NAME_STOP = frozenset("""
the and then now but for lord god he she they thus says said this that these those there
their them when who whom what why how yes no o yea nay behold also all every some none
each which while with unto into from upon after before because therefore wherefore
""".split())


def name_tokens(text, nrm=None):
    """The proper-noun tokens of `text`, in the matcher's domain: words the text
    capitalises, five letters or more, not on NAME_STOP. Derived from the reference
    text only (already covered by the belt's versesHash), so it adds no input the
    cache key does not know."""
    nrm = nrm or norm_token
    out = set()
    for w in re.findall(r"[A-Z][A-Za-z']+", ascii_fold(text)):
        t = nrm(w)
        if len(t) >= 5 and t not in NAME_STOP:
            out.add(t)
    return out


# The name-tolerant witness's version. Stamped in every tolerant belt (witness_stamp) and compared
# by batch-align-bible.is_current: how the tolerant witness matches is an input of its belts, and a
# cache key covers every input. The strict witness never changes with it.
#   1  c61 (2026-09-22; belts carry no stamp): a proper noun may match a near hearing.
#   2  a name heard -ia for -iah or -iah for -ia (name_alike: "binaya" for "Benaiah", Ezra 10:35).
#   3  when no leg passes the probe's question, a second one: the same scan with better ears
#      (the -iah rule, a KJV spelling's modern twin; second_chance).
TOLERANCE = 3


def _name_fold(w):
    """One spelling for the sounds a transcriber renders many ways: ch/ck/c -> k,
    ph -> f, y/j -> i, doubled letters collapsed ("Malchijah" -> "malkiah")."""
    w = w.replace("ch", "k").replace("ck", "k").replace("ph", "f").replace("c", "k")
    w = w.replace("y", "i").replace("j", "i")
    return re.sub(r"(.)\1+", r"\1", w)


def witness_stamp(s):
    """The belt fields that name its witness: strict, or name-tolerant with its version."""
    if s.get("name_tolerant"):
        return {"witness": "name-tolerant", "tolerance": TOLERANCE}
    return {"witness": "strict"}


# KJV / British spellings whisper writes the American way, by list: a rule on every -our would
# also make "scoured" "scored", a different word (Codex refuter, 2026-09-24). Only words whose
# two spellings are one sound: our, your, four, hour, pour, devour and scour are never touched.
_OUR = re.compile(r"^((?:dis|un)?(?:ard|arm|behavi|cand|clam|col|dol|endeav|fav|ferv|flav|harb|hon|hum|lab|"
                  r"neighb|od|parl|ranc|rig|rum|savi|sav|splend|succ|ten|tum|val|vap|vig)o)ur"
                  r"(s|ed|ing|er|ers|able|ably|ite|ites|est|eth|less|bearer|bearers)?$")
_KJV_TWIN = {"fulness": "fullness", "brake": "break", "aught": "ought", "throughly": "thoroughly"}


def spelling_fold(w):
    """One spelling for a KJV word and its modern twin (tolerance 3): labouring -> laboring,
    neighbour -> neighbor, shewed -> showed, fulness -> fullness, brake -> break, aught -> ought.
    Applied to both sides; each pair is one word, or two spellings of one sound."""
    w = _OUR.sub(r"\1r\2", w)
    if w.startswith("shew"):
        w = "show" + w[4:]
    return _KJV_TWIN.get(w, w)


def _skel(f):
    return f[0] + re.sub(r"[aeiou']", "", f[1:])


def name_alike(a, b, iah=True):
    """True when a spoken token is a plausible hearing of the name `b`: same
    consonant skeleton after folding ("pashur"/"pashhur", "malak"/"malluch"), or
    the folded spellings agree on 80 % of their characters ("hattish"/"hattush").
    Both sides five characters or more -- short names have too few consonants
    to be told apart.

    Tolerance 2 (iah): whisper hears "Benaiah" as "binaya" and "Japhia" as "jephiah" --
    one side ends -ia where the other ends -iah. Then the -ia side gets the h and only
    the consonant skeleton may match ("bnh", "ifh"). The h is added, never dropped
    (dropping it makes "zechariah" and "zaccur" one skeleton, "zkr"); a pair with no
    -iah is untouched ("binia" stays a hearing of "Binea"); and the 80 % ratio never
    judges it ("uzzia" + h against "uriah" reaches it: two men, 1 Chr 11:41/44)."""
    if len(a) < 5 or len(b) < 5:
        return False
    fa, fb = _name_fold(a), _name_fold(b)
    if _skel(fa) == _skel(fb):
        return True
    if difflib.SequenceMatcher(None, fa, fb).ratio() >= 0.8:
        return True
    if not iah:
        return False
    if fa.endswith("ia") and fb.endswith("iah"):
        return _skel(fa + "h") == _skel(fb)
    if fb.endswith("ia") and fa.endswith("iah"):
        return _skel(fa) == _skel(fb + "h")
    return False


def nw_align(words, cols, s, names=None):
    """Global Needleman-Wunsch: transcript words (rows) x reference tokens (cols).

    words: [[token, start, end], ...] (WhisperLeg output)
    cols:  [token, ...]              (reference text, same normalizer as `words`)
    names: the chapter's proper nouns (name_tokens) when the run is name-tolerant;
           a 'name' hit earns the prefix reward -- a near hearing, not an identity.
    Returns {col_index: word_index} for the matched columns of the optimal path.
    Monotone by construction — a short unit anchors off the GLOBAL path, not off
    its own two-word luck."""
    n, m = len(words), len(cols)
    NEG = float("-inf")
    prev = [0.0] + [s["gap_fragment"] * (j + 1) for j in range(m)]
    # backpointers packed as bytes: 0=diag(match) 1=up(skip word) 2=left(skip token)
    bp = [bytearray(m + 1) for _ in range(n + 1)]
    for j in range(1, m + 1):
        bp[0][j] = 2
    for i in range(1, n + 1):
        cur = [prev[0] + s["gap_transcript"]]
        wi = words[i - 1][0]
        row = bp[i]
        row[0] = 1
        for j in range(1, m + 1):
            kind = tok_match(wi, cols[j - 1], names)
            diag = prev[j - 1] + (s["match_exact"] if kind == "exact"
                                  else s["match_prefix"] if kind in ("prefix", "name") else NEG)
            up = prev[j] + s["gap_transcript"]
            left = cur[j - 1] + s["gap_fragment"]
            best = max(diag, up, left)
            cur.append(best)
            row[j] = 0 if best == diag else (1 if best == up else 2)
        prev = cur
    col2word = {}
    i, j = n, m
    while i > 0 or j > 0:
        d = bp[i][j]
        if d == 0 and i > 0 and j > 0:
            col2word[j - 1] = i - 1
            i -= 1
            j -= 1
        elif d == 1 and i > 0:
            i -= 1
        else:
            j -= 1
    return col2word


def nw_rows(words, cols, owners, col2word):
    """Fold an nw_align path into per-owner leg-B rows.

    firstSpoken is the unit-local index of the first token the transcript actually
    contains: leading tokens no reader speaks (a printed speech tag, "Then God
    said,") sit before it and must not drag the unit's start backwards."""
    by_owner = {}
    for c, o in enumerate(owners):
        by_owner.setdefault(o, []).append(c)
    out = {}
    for o, idxs in by_owner.items():
        matched = [c for c in idxs if c in col2word]
        if not matched:
            continue
        first_c = min(matched)
        out[o] = {"t": words[col2word[first_c]][1],
                  "tEnd": words[col2word[max(matched)]][2],
                  "hit": len(matched), "tot": len(idxs),
                  "firstSpoken": idxs.index(first_c)}
    return out


# ------------------------------------------------------------------ audio ---

def dump_json(path, data, **kw):
    """Write a cache whole or not at all: a .part beside it, then one rename. A
    cache written in place and cut short by a crash parsed as an error on every
    later run, failing its unit for good (sweep 2026-10-13)."""
    part = path + ".part"
    with open(part, "w", encoding="utf-8") as f:
        json.dump(data, f, **kw)
    os.replace(part, path)


def load_json(path):
    """A cache's contents, or None when it is missing or unreadable (a miss, never a crash)."""
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def err_line(e, n=110):
    """An exception's first message line, or its type when it has none. `str(e).splitlines()[0]` raised IndexError
    on a bare assert inside the very handler meant to log it, and took the batch down (sweep 2026-10-13; al5)."""
    return ((str(e).strip().splitlines() or [type(e).__name__])[0])[:n]


def wav_complete(path):
    """True when `path` is a RIFF/WAVE file whose header ffmpeg finished: the RIFF
    and data sizes are patched in only when it closes the file, so a conversion
    killed part-way leaves them disagreeing with the bytes on disk."""
    import struct
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            head = f.read(12)
            if len(head) < 12 or head[:4] != b"RIFF" or head[8:12] != b"WAVE":
                return False
            if struct.unpack("<I", head[4:8])[0] != size - 8:
                return False
            pos = 12
            while pos + 8 <= size:
                f.seek(pos)
                cid, csz = f.read(4), struct.unpack("<I", f.read(4))[0]
                if cid == b"data":
                    return pos + 8 + csz == size
                pos += 8 + csz + (csz & 1)
    except OSError:
        return False
    return False


def to_wav16k(src, dest, rebuild=False):
    """ffmpeg -> 16 kHz mono s16le wav (the one shape both legs read).

    A finished wav at `dest` is reused unless `rebuild`. ffmpeg writes a .part
    beside it, renamed only on success (W22, sweep 2026-10-13): it used to write
    `dest` itself, and any file over 44 bytes counted as done, so a conversion
    killed part-way aligned that letter against cut-off audio on every run."""
    os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
    if not rebuild and wav_complete(dest):
        return dest
    part = dest + ".part.wav"            # ffmpeg picks the muxer from the extension
    try:
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src,
                        "-ar", "16000", "-ac", "1", part], check=True)
        os.replace(part, dest)
    finally:
        if os.path.exists(part):
            os.remove(part)
    return dest


def load_wav_16k(path):
    """Stdlib PCM wav reader. torchaudio 2.11's load() needs torchcodec; every wav
    here is ffmpeg-made 16k mono s16le, so read it directly."""
    import wave
    import numpy as np
    import torch
    with wave.open(path, "rb") as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2, \
            f"expected 16k mono s16le, got {w.getframerate()}/{w.getnchannels()}ch/{w.getsampwidth() * 8}bit"
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    return torch.from_numpy(pcm.astype("float32") / 32768.0).unsqueeze(0), 16000


_PCM_CACHE = {"path": None, "pcm": None}


def pcm_16k(path):
    """The whole recording as float32 mono at 16 kHz, cached for one file.

    Probes used to be cut with a separate `ffmpeg -ss ... -t 7` process each.
    On a corpus run that is tens of thousands of process launches -- Volume One
    alone probed 8-80 times per letter -- and Windows does not survive it: the
    2026-08-26 batch died at letter 26 of 172 with 0xC0000142
    (STATUS_DLL_INIT_FAILED), the session's desktop heap exhausted by the spawn
    rate. ffmpeg itself was fine; a fresh shell ran the very same command.

    Slicing an array we already have costs no process at all, and the file is
    already 16 kHz mono s16le because to_wav16k made it that way -- exactly what
    faster-whisper wants, so no resampling either.
    """
    import wave
    import numpy as np
    if _PCM_CACHE["path"] == path:
        return _PCM_CACHE["pcm"]
    with wave.open(path, "rb") as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1 and w.getsampwidth() == 2,             f"expected 16k mono s16le, got {w.getframerate()}/{w.getnchannels()}ch/{w.getsampwidth() * 8}bit"
        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
    arr = pcm.astype("float32") / 32768.0
    # One entry: the legs walk a single recording at a time, and a 35-minute
    # letter is ~134 MB as float32 -- worth holding once, never twice.
    _PCM_CACHE["path"], _PCM_CACHE["pcm"] = path, arr
    return arr


def cuda_dll_dirs():
    """Windows: cuBLAS/cuDNN ship inside the wheels, not on PATH. ctranslate2 loads
    them with LoadLibrary, so the directories have to be registered first."""
    nv = os.path.join(sys.prefix, "Lib", "site-packages", "nvidia")
    for sub in ("cublas", "cudnn"):
        p = os.path.join(nv, sub, "bin")
        if os.path.isdir(p):
            try:
                os.add_dll_directory(p)
            except (AttributeError, OSError):
                pass
            os.environ["PATH"] = p + os.pathsep + os.environ["PATH"]


# ------------------------------------------------------------------ leg B ---

# The transcript fill (2026-09-24 measure, landed c64): 1,065 of the 1,241 >= 25 s
# holes in the Bible transcripts sit in a chapter's FIRST 30 s window -- whisper
# hears the heading ("Job, chapter 28"), ends the window on a single closing
# timestamp, faster-whisper seeks to 30 s and verses 1-3 get no leg B. A clip that
# starts where the hole starts has no heading to end on. Only words wholly inside
# a hole are added, so a transcript without holes is untouched. Outside
# settings_hash on purpose (like TX_ANCHOR): it only ADDS witness words where
# there were none; the transcript records it as `fill` and the belt as txFill.
TX_FILL = 1
TX_FILL_MIN = 20.0


def tx_holes(words, dur, mn):
    """[(a, b), ...]: spans >= mn s with no word - before the first word, between two words, after the last."""
    if not words:
        return [(0.0, float(dur))] if dur and dur >= mn else []
    out = []
    if words[0][1] >= mn:
        out.append((0.0, float(words[0][1])))
    for x, y in zip(words, words[1:]):
        if y[1] - x[2] >= mn:
            out.append((float(x[2]), float(y[1])))
    if dur and dur - words[-1][2] >= mn:
        out.append((float(words[-1][2]), float(dur)))
    return out


def tx_max_gap(words, a, b):
    """The longest stretch of [a, b] with no word."""
    ts = sorted((w[1], w[2]) for w in words if w[2] > a and w[1] < b)
    last, best = a, 0.0
    for s, e in ts:
        best = max(best, s - last)
        last = max(last, e)
    return round(max(best, b - last), 2)


def _tx_fill_span(a, b, clip_fn, mn, pad, rounds, slack, dur):
    """Words for one hole [a, b]: up to `rounds` asks, each on what is still a hole
    inside [a, b] (a span that yielded nothing is never asked twice). -> (words, asks).
    A clip padded past the hole re-hears its boundary words, which the transcript
    already has, so only words wholly inside the hole are kept."""
    got, asked = [], set()
    for _ in range(rounds):
        edges = [[None, a, a]] + sorted(got, key=lambda w: (w[1], w[2])) + [[None, b, b]]
        subs = [(x[2], y[1]) for x, y in zip(edges, edges[1:]) if y[1] - x[2] >= mn]
        subs = [h for h in subs if (round(h[0], 2), round(h[1], 2)) not in asked]
        if not subs:
            break
        for x, y in subs:
            asked.add((round(x, 2), round(y, 2)))
            t0, t1 = max(0.0, x - pad), (min(float(dur), y + pad) if dur else y + pad)
            heard = [[w[0], round(w[1] + t0, 2), round(w[2] + t0, 2)] for w in (clip_fn(t0, t1) or [])]
            got.extend(w for w in heard if w[1] >= x - slack and w[2] <= y + slack)
    return sorted(got, key=lambda w: (w[1], w[2])), len(asked)


def tx_fill(words, dur, ears, mn=TX_FILL_MIN, pad=0.3, rounds=2, slack=0.05):
    """-> (new_words, report). `ears`: [(name, clip_fn), ...], clip_fn(t0, t1) ->
    [[token, start, end], ...] relative to t0, tried in order: the next is asked
    only where the ones before left the hole >= mn, and the hearing leaving the
    smallest gap is kept whole (the first on a tie), never a mix of two."""
    cur, report = [list(w) for w in words], []
    for a, b in tx_holes(words, dur, mn):
        best, tried = None, []
        for name, fn in ears:
            got, asks = _tx_fill_span(a, b, fn, mn, pad, rounds, slack, dur)
            gap = tx_max_gap(got, a, b)
            tried.append([name, len(got), gap, asks])
            if best is None or gap < best[2]:
                best = (name, got, gap, asks)
            if gap < mn:
                break
        name, got, gap, asks = best
        cur.extend(got)
        report.append({"a": round(a, 2), "b": round(b, 2), "variant": name, "added": len(got),
                       "gapAfter": gap, "asks": asks, "tried": tried})
    cur.sort(key=lambda w: (w[1], w[2]))
    return cur, report


def tx_fill_stamp(tx, mn=TX_FILL_MIN):
    """The belt's record of its transcript's fill: the version that filled it (0 = never
    filled) and how many holes >= mn it still has."""
    return {"txFill": (tx.get("fill") or {}).get("v", 0),
            "txHoles": len(tx_holes(tx.get("words") or [], tx.get("dur") or 0, mn))}


# The fill guard (c67, 2026-09-27; code since 2026-10-13). The fill's new witness words moved 2,324 onsets of
# 1,218 chapters; a refuter judged 60 raw moves 36 better / 24 worse. Forward moves (8) anchored a later clause
# where the fill transcript missed or garbled the verse opening ("chapter 18", "New King James Version"); sub-second
# moves back (16) swapped tA for whisper's tB, 0.26-0.6 s early in the pause or music. Every move back >= 1 s, and
# every move back off a 30-s seek point (where faster-whisper re-seeks), came out better: round 2 kept 45 of 45.
# Of the 20 newly lit verses 5 were wrong, all REVIEW guesses: 3 started before the previous verse ended, 2 lay
# more than 1 s after both legs' starts. So a fill-driven re-belt keeps a moved onset only when it moves BACK
# (>= FILL_BACK, or off a seek point) and keeps those 5 kinds of new REVIEW guess dark. The shipped c67 belts are
# exactly this function of the pre-fill and fill belts (lanes/align/tools/test_fill_guard.py replays all of them).
# v2 (al4, 2026-10-14, c69): on a kept move whose onset is whisper's tB with leg A's tA under PREFER_A after it, the
# onset is tA - PREFER_A_BACK (never before tB). 103 c67 rows; a blind refuter (40 stratified, audio envelope +
# silencedetect + a small.en cut test, which leg was which hidden) put the true onset at tA + 0.02 s median and tB
# 0.46 s early (7 of 40 on the previous word's final s/t). tA itself was late > 0.06 s on 5 soft s/th/f/dj starts;
# the 0.04 s back leaves 33 better / 6 same / 1 worse (Job 22:6, tA on the second word) against the live tB.
FILL_GUARD = 2
FILL_BACK = 1.0
FILL_SEEK = 30.0
FILL_SEEK_TOL = 1.0
PREFER_A = 0.7
PREFER_A_BACK = 0.04


def _fill_move_ok(old_t, new_t):
    k = round(old_t / FILL_SEEK)
    return new_t <= old_t - FILL_BACK or (new_t < old_t and k >= 1 and abs(old_t - FILL_SEEK * k) <= FILL_SEEK_TOL)


def fill_guard(old_rows, new_rows, prefer_a=PREFER_A):
    """-> (rows, report): `new_rows` (a fill-driven re-belt) checked against `old_rows` (the chapter's previous
    belt, same text, audio and settings). A moved onset that fails _fill_move_ok gets its old row back whole; a
    verse the old belt left dark stays dark when the new one is a REVIEW guess that starts before the previous
    verse's end or more than 1 s after both legs. A newly dark row is left as the belt says (counted). When a row
    was restored, every tEnd is clamped to the next onset, last, so an overlap is judged before the clamp hides it.
    `prefer_a` (seconds; None turns it off): on a kept move whose onset is tB with tA within prefer_a after it and
    still before the old onset, the onset becomes tA - PREFER_A_BACK, never before tB (whisper's start sits early in
    the pause, leg A's on the voice; see FILL_GUARD v2 above)."""
    old = {r["n"]: r for r in old_rows}
    out, rep = [], {"v": FILL_GUARD, "kept": 0, "reverted": 0, "darkKept": [], "tA": [], "newlyDark": 0}
    for r in new_rows:
        o, r = old.get(r["n"]), dict(r)
        if o is not None:
            ot, nt = o.get("t"), r.get("t")
            if ot is not None and nt is not None and ot != nt:
                if _fill_move_ok(ot, nt):
                    rep["kept"] += 1
                    ta, tb = r.get("tA"), r.get("tB")
                    if (prefer_a and ta is not None and tb is not None and abs(nt - tb) < 0.005
                            and 0 < ta - tb < prefer_a and ta < ot and round(max(tb, ta - PREFER_A_BACK), 2) != nt):
                        r["t"] = round(max(tb, ta - PREFER_A_BACK), 2)
                        rep["tA"].append(r["n"])
                else:
                    r = dict(o)
                    rep["reverted"] += 1
            elif ot is None and nt is not None and r.get("status") == "REVIEW":
                prev_end = out[-1].get("tEnd") if out else None
                legs = [x for x in (r.get("tA"), r.get("tB")) if x is not None]
                if (prev_end is not None and nt < prev_end - 0.01) or (legs and nt > max(legs) + 1.0):
                    r = dict(o)
                    rep["darkKept"].append(r["n"])
            elif ot is not None and nt is None:
                rep["newlyDark"] += 1
        out.append(r)
    if rep["reverted"]:                     # a restored row may start before its neighbour's new tEnd
        for a, b in zip(out, out[1:]):
            if a.get("tEnd") is not None and b.get("t") is not None and a["tEnd"] > b["t"]:
                a["tEnd"] = b["t"]
    return out, rep


class WhisperLeg:
    """faster-whisper word timestamps — the WITNESS leg.

    Hears what was actually said (so unspoken printed text and ad-libbed
    front-matter are detectable), drifts under music, and is cached per asset."""

    def __init__(self, settings):
        self.s = settings
        self._model = None

    def model(self):
        if self._model is None:
            cuda_dll_dirs()
            from faster_whisper import WhisperModel
            self._model = WhisperModel(self.s["whisper_model"], device="cuda",
                                       compute_type=self.s["compute_type"])
        return self._model

    def _words(self, clip, hs=True):
        """Word stamps for one clip under the leg's own settings; hs=False turns the
        silence-skip off (it drops a run of low-confidence names as 'hallucination':
        the name-list holes, Joshua 15, 1 Chronicles 6)."""
        s = self.s
        segs, _ = self.model().transcribe(
            clip, language="en", word_timestamps=True,
            beam_size=s["beam_size"], temperature=s["temperature"],
            condition_on_previous_text=s["condition_on_previous_text"],
            initial_prompt=s["initial_prompt"], vad_filter=s["vad_filter"],
            hallucination_silence_threshold=s["hallucination_silence_threshold"] if hs else None)
        nrm = normalizer(s)
        return [[n, round(w.start, 2), round(w.end, 2)]
                for seg in segs for w in (seg.words or []) for n in [nrm(w.word)] if n]

    def fill(self, data, wav_path, mn=TX_FILL_MIN):
        """Fill a fresh transcript's holes (tx_fill), one clip per hole: the leg's own
        settings first, then the silence-skip off where they leave the hole."""
        if not tx_holes(data["words"], data.get("dur"), mn):
            data["fill"] = {"v": TX_FILL, "min": mn, "holes": []}
            return data
        audio = pcm_16k(wav_path)

        def ear(hs):
            return lambda t0, t1: self._words(audio[int(t0 * 16000):int(t1 * 16000)], hs)
        words, report = tx_fill(data["words"], data.get("dur"), [("family", ear(True)), ("nohs", ear(False))], mn)
        data["words"] = words
        data["fill"] = {"v": TX_FILL, "min": mn, "holes": report}
        added = sum(r["added"] for r in report)
        print(f"    leg B fill: {len(report)} hole(s) >= {mn:g} s, +{added} words")
        return data

    def transcribe_words(self, wav_path, cache_path=None, stamp=None, fill_min=None):
        """-> {'words': [[token, start, end], ...], 'dur': float}. Cached verbatim.

        `fill_min`: fill a FRESH transcript's holes >= fill_min s (WhisperLeg.fill;
        the Bible belt passes TX_FILL_MIN). A cached transcript is read back as it
        is, filled or not -- a cache never changes under a re-belt (the belt's
        txFill/txHoles say which it heard).

        `stamp` identifies the AUDIO the cache was made from (the Bible belt
        passes the chapter mp3's byte size). A cache carrying a different stamp
        is ignored and rewritten. Without it a re-cut chapter -- same tag, new
        bytes -- was re-belted (audioSize is in the resume key) but leg B read
        the old transcript back and every stamp it produced described audio
        that no longer existed. The letters pass the release asset's sha256
        (hone-align.release_asset): an asset can be REPLACED under its own name.

        A TRUNCATED transcript (below) is returned with `truncated` and `cut`, the
        end of the last word heard, and is never cached; the belt built on it says
        so (txTruncated) and calls what lies past the cut REVIEW, not UNSPOKEN."""
        if cache_path:
            cached = load_json(cache_path)
            if isinstance(cached, dict) and (stamp is None or cached.get("stamp") == stamp):
                return cached
        s = self.s
        segs, info = self.model().transcribe(
            wav_path, language="en", word_timestamps=True,
            beam_size=s["beam_size"], temperature=s["temperature"],
            condition_on_previous_text=s["condition_on_previous_text"],
            initial_prompt=s["initial_prompt"], vad_filter=s["vad_filter"],
            hallucination_silence_threshold=s["hallucination_silence_threshold"])
        nrm = normalizer(s)
        words = []
        truncated = False
        # transcribe() returns a GENERATOR: decoding happens as it is consumed,
        # so an upstream fault surfaces here rather than at the call. Faster-
        # whisper's find_alignment can raise IndexError ("size of axis is 0")
        # when a segment yields no alignment frames -- a library edge case, not
        # our audio. Keep what was decoded and mark it: leg B is a WITNESS
        # matched by Needleman-Wunsch against the known text, so a transcript
        # missing its tail still places most units, and the belt's probes
        # adjudicate the rest. Losing the whole letter to one bad segment is
        # the worse outcome, and with thousands of items queued it would happen
        # again. NOT cached, so a fixed library gets a clean run next time.
        try:
            for seg in segs:
                for w in (seg.words or []):
                    n = nrm(w.word)
                    if n:
                        words.append([n, round(w.start, 2), round(w.end, 2)])
        except (IndexError, ValueError) as e:
            truncated = True
            print(f"    leg B truncated after {len(words)} words: {type(e).__name__}: {str(e)[:90]}")
        data = {"words": words, "dur": round(info.duration, 1)}
        if stamp is not None:
            data["stamp"] = stamp
        if truncated:
            data["truncated"] = True
            data["cut"] = words[-1][2] if words else 0.0
        elif fill_min:
            self.fill(data, wav_path, fill_min)
        if cache_path and not truncated:
            os.makedirs(os.path.dirname(cache_path), exist_ok=True)
            dump_json(cache_path, data)
        return data

    def transcribe_probe(self, clip):
        """Bare transcription of a probe clip — no prompt, no VAD, no word stamps.

        `clip` is a float32 numpy array at 16 kHz (faster-whisper accepts one
        directly), or a path for callers that still hand over a file."""
        segs, _ = self.model().transcribe(clip, language="en",
                                          beam_size=self.s["probe_beam"],
                                          temperature=0.0,
                                          condition_on_previous_text=False)
        return segs


# ------------------------------------------------------------------ leg A ---

class MMSLeg:
    """torchaudio MMS_FA forced alignment — the PRECISION anchor.

    The known text is forced onto the audio at 20 ms frames, so it stays stable
    under music beds and dramatised delivery where whisper drifts. It cannot tell
    you a line was never spoken (it will place it anyway) — that is leg B's job.

    align(wav_path, units) where units = [{'tokens': [...], 'owner': int}, ...]
    Optional per-unit key `star_before: True` inserts a star ahead of that unit
    (the letters lab uses it for block boundaries).
    Returns {owner: {'t', 'tEnd', 'score', 'wordTs': [start, ...]}} — wordTs is
    index-aligned with that unit's token list, digit tokens included."""

    def __init__(self, settings):
        self.s = settings
        self._bundle = None
        self._model = None
        self._dict = None
        self._device = None

    def _load(self):
        if self._model is None:
            import torch
            from torchaudio.pipelines import MMS_FA as bundle
            self._device = "cuda" if torch.cuda.is_available() else "cpu"
            self._bundle = bundle
            # The star token is ALWAYS compiled in: star_edges/star_gap decide whether
            # stars are inserted, and long-audio windowing needs one regardless.
            self._model = bundle.get_model(with_star=True).to(self._device)
            self._dict = bundle.get_dict(star="*")
        return self._model

    # -- emission -----------------------------------------------------------
    def _emission(self, wav_path):
        """(1, T, C) log-probs on CPU. Long audio is forwarded in overlapping
        chunks (a 34-minute letter will not fit one wav2vec2 forward pass); the
        overlap halves are trimmed so the frame grid stays global."""
        import torch
        self._load()
        s = self.s
        waveform, sr = load_wav_16k(wav_path)
        n = waveform.shape[1]
        chunk = int(s["mms_chunk_sec"] * sr)
        ov = int(s["mms_chunk_overlap_sec"] * sr) // 320 * 320
        with torch.inference_mode():
            if n <= chunk:
                em, _ = self._model(waveform.to(self._device))
                em = em.cpu()
                if em.dim() == 2:
                    em = em.unsqueeze(0)
                return em, n, sr
            hop = max(320, chunk - ov)
            ov_frames = ov // 320
            pieces = []
            start = 0
            while start < n:
                seg = waveform[:, start:start + chunk]
                if seg.shape[1] < 400:
                    break
                e, _ = self._model(seg.to(self._device))
                e = e.cpu()
                if e.dim() == 2:
                    e = e.unsqueeze(0)
                lo = 0 if start == 0 else ov_frames // 2
                hi = e.shape[1] if start + chunk >= n else e.shape[1] - (ov_frames - ov_frames // 2)
                pieces.append(e[:, lo:hi, :])
                if start + chunk >= n:
                    break
                start += hop
            return torch.cat(pieces, dim=1), n, sr

    # -- forced alignment ---------------------------------------------------
    def _tokenize(self, words):
        """word list -> (ctc token ids, per-word (tokStart, tokEnd) spans).
        A word with no dictionary characters (digits, symbols) becomes one star:
        it keeps its slot so wordTs stays index-aligned with the unit's tokens."""
        d = self._dict
        star = d.get("*", 0)
        tokens, spans = [], []
        for w in words:
            ts = [star] if w == "*" else [d[c] for c in w if c in d]
            if not ts:
                ts = [star]
            spans.append((len(tokens), len(tokens) + len(ts)))
            tokens.extend(ts)
        return tokens, spans

    def _forced(self, emission, tokens):
        import torch
        import torchaudio
        targets = torch.tensor([tokens], dtype=torch.int32)
        alignment, scores = torchaudio.functional.forced_align(emission, targets, blank=0)
        spans = torchaudio.functional.merge_tokens(alignment[0], scores[0])
        return [(int(sp.start), int(sp.end), float(sp.score)) for sp in spans]

    def align(self, wav_path, units):
        s = self.s
        emission, n_samples, sr = self._emission(wav_path)
        n_frames = emission.shape[1]
        frame_dur = (n_samples / sr) / max(1, n_frames)

        words, owner = [], []
        if s["mms_star_edges"]:
            words.append("*")
            owner.append(None)
        for ui, u in enumerate(units):
            if u.get("star_before") and ui:
                words.append("*")
                owner.append(None)
            for w in (u.get("tokens") or []):
                words.append(w)
                owner.append(u["owner"])
            if s["mms_star_gap"] and ui < len(units) - 1:
                words.append("*")
                owner.append(None)
        if s["mms_star_edges"]:
            words.append("*")
            owner.append(None)

        tokens, spans = self._tokenize(words)
        budget = s["mms_trellis_budget"]
        if len(tokens) and n_frames * (2 * len(tokens) + 1) <= budget:
            token_spans = self._forced(emission, tokens)
            word_spans = [token_spans[a:b] for (a, b) in spans]
        else:
            word_spans = self._align_windowed(emission, words, owner, n_frames)
        return self._fold(word_spans, owner, frame_dur)

    def _align_windowed(self, emission, words, owner, n_frames):
        """Sequential windows for audio/text too big for one trellis.

        Each window aligns a bounded slice of the word stream against the audio
        that starts where the previous window's last word ended, with a trailing
        star to swallow whatever of the window the slice does not cover. The
        window is widened and retried if the last word lands against its edge."""
        s = self.s
        total_chars = max(1, sum(len(w) for w in words))
        rate = n_frames / total_chars                     # frames per character
        groups, cur, cur_chars = [], [], 0
        for wi, w in enumerate(words):
            cur.append(wi)
            cur_chars += len(w)
            if cur_chars >= s["mms_window_chars"]:
                groups.append(cur)
                cur, cur_chars = [], 0
        if cur:
            groups.append(cur)

        out = [[] for _ in words]
        cursor = 0
        for g in groups:
            gw = [words[wi] for wi in g]
            chars = sum(len(w) for w in gw)
            want = int(chars * rate * s["mms_window_slack"]) + 200
            real = []
            for _attempt in range(4):
                end = min(n_frames, cursor + max(want, 400))
                if end - cursor < 2:
                    break
                # `words` already carries the stars the settings asked for; every
                # window gets ONE more at the tail to swallow the audio its slice
                # of text does not cover.
                tokens, spans = self._tokenize(gw + ["*"])
                token_spans = self._forced(emission[:, cursor:end, :], tokens)
                real = [token_spans[a:b] for (a, b) in spans[:len(gw)]]
                last_end = max((sp[1] for seg in real for sp in seg), default=0)
                if end >= n_frames or last_end < (end - cursor) - 3:
                    break
                want = int(want * 1.7)                    # window clipped the tail — widen
            for k, wi in enumerate(g):
                out[wi] = [(a + cursor, b + cursor, sc) for (a, b, sc) in (real[k] if k < len(real) else [])]
            spoken = [sp for seg in real for sp in seg]
            if spoken:
                cursor = min(n_frames, cursor + spoken[-1][1])
        return out

    @staticmethod
    def _fold(word_spans, owner, frame_dur):
        acc = {}
        for wi, seg in enumerate(word_spans):
            vi = owner[wi]
            if vi is None or not seg:
                continue
            t0 = seg[0][0] * frame_dur
            t1 = seg[-1][1] * frame_dur
            sc = sum(sp[2] for sp in seg) / len(seg)
            if vi not in acc:
                acc[vi] = [t0, t1, [sc], []]
            else:
                acc[vi][1] = t1
                acc[vi][2].append(sc)
            acc[vi][3].append(round(t0, 2))
        return {vi: {"t": round(v[0], 2), "tEnd": round(v[1], 2),
                     "score": round(sum(v[2]) / len(v[2]), 3), "wordTs": v[3]}
                for vi, v in acc.items()}


# ------------------------------------------------------------------- belt ---

def probe(wav_path, t, expect_text, s, whisper_leg, names=None):
    """Transcribe probe_len seconds at t; True if it OPENS with expect_text's words.

    The window is deliberately long: a dramatised reading pauses mid-verse
    ("Then God said," [beat, actor change] "Let there be...") and a short window
    hears only the first half and fails a perfectly good stamp.

    Returns (ok, heard[:12], second): `second` is the name-tolerant witness's
    second question (second_chance), False on a strict run or when ok. belt() takes
    it only when no candidate is ok."""
    pcm = pcm_16k(wav_path)
    a = int(max(0.0, t - 0.2) * 16000)
    b = min(len(pcm), a + int(s["probe_len"] * 16000))
    nrm = normalizer(s)
    if b <= a:
        return False, []
    segs = whisper_leg.transcribe_probe(pcm[a:b])
    heard = [nrm(w) for seg in segs for w in seg.text.split() if nrm(w)]
    # Deut-15 lesson (BRM prior art): scripture is formulaic — an anchor made
    # only of function words matches almost anywhere and false-confirms bad
    # stamps. Extend past probe_tokens until the anchor holds >= 2 CONTENT
    # tokens (len >= 4), and require the content tokens to actually match.
    all_want = [nrm(w) for w in spoken_words(expect_text)]
    take = s["probe_tokens"]
    while take < min(len(all_want), s["probe_tokens"] + 6) and \
            sum(1 for w in all_want[:take] if len(w) >= 4) < 2:
        take += 1
    want = all_want[:take]
    if not want:
        return False, heard[:8]
    ok = probe_ok(want, heard, names)
    return ok, heard[:12], not ok and bool(s.get("name_tolerant")) and second_chance(want, heard, names)


def probe_ok(want, heard, names=None, tolerant=False):
    """The probe's verdict on words already heard: `want` (the verse's opening) found IN ORDER in
    `heard`, all but two of them, with at least two of its content words (len >= 4) among the hits
    -- one when it has one (the Deut-15 guard above).

    A greedy scan, NON-CONSUMING on a miss: one misheard word ("yet"->"get") costs one token, not the
    scan for all that follow. It is the whole strict probe, and the tolerant witness's first question
    with tolerance 1's hearing (iah=False). tolerant=True adds the second chance (either passes)."""
    if _scan(want, heard, lambda h, w: tok_match(h, w, names, iah=False) is not None):
        return True
    return bool(tolerant) and second_chance(want, heard, names)


def _scan(want, heard, hears):
    need, need_c = max(2, len(want) - 2), min(2, sum(1 for w in want if len(w) >= 4))
    hi = matched = content_matched = 0
    for w in want:                   # in-order fuzzy match, NON-CONSUMING on a miss:
        j = hi                       # one misheard word ("yet"->"get") must cost one
        while j < len(heard) and not hears(heard[j], w):
            j += 1                   # token, not exhaust the scan for all that follow
        if j < len(heard):
            matched += 1
            if len(w) >= 4:
                content_matched += 1
            hi = j + 1
    return matched >= need and content_matched >= need_c


def second_chance(want, heard, names=None):
    """The name-tolerant witness's second question (tolerance 3): the same scan with better ears --
    a name heard -ia for -iah or the other way (name_alike's iah rule: "binaya" for "Benaiah") and a
    KJV spelling heard the modern way (spelling_fold: "showed" for "shewed") count as hits. belt()
    asks it only when no candidate passes probe_ok, so a stamp the first question proves stays put.

    Not a looser scan, on purpose. A most-words in-order matching (the first tolerance 3) lit more
    dark verses ("and a word of the lord" for "And the word of the LORD"), and the refuters showed it
    passing the WRONG window in exactly the chapters this witness serves: a king list's neighbour
    ("and when bela was dead jobab" for "And when Jobab was dead, Husham"), "the sons of simeon were"
    for "the sons of Shimon were", and 43 windows one or two verses off in the 128 chapters' own
    transcripts (Codex and Opus, 2026-09-24). The scan's order is what kept those out."""
    return _scan(want, heard, lambda h, w: tok_match(h, w, names) is not None
                 or tok_match(spelling_fold(h), spelling_fold(w), names) is not None)


def _interpolate_runs(rows, end_t=None, weights=None):
    """Give every unproven-but-spoken unit its own onset, spread across the gap.

    A RUN, not a row at a time. The previous form asked each missing row for the
    midpoint of its bracketing anchors, so k consecutive misses all received the
    SAME timestamp — and since the app takes the last row with t <= now, k-1 of
    them were unreachable and the wash still skipped the whole passage. Spreading
    the run proportionally by spoken length is what actually makes an unproven
    clause paint (agent design, serving Corbin's 2026-08-26 ask that the
    highlight follow what is playing: no part of a letter should fail to highlight).

    Weighted by token count, because a nine-word clause takes about three times
    as long to speak as a three-word one and an even split would drift audibly
    across a long gap. UNSPOKEN units are excluded and consume NO time: the
    recording verifiably does not contain their words, so budgeting a slice of
    the gap to them would push every following clause late.

    A trailing run needs an end. end_t (the transcript duration) supplies it;
    without one the run is left unproven rather than guessed, since the only
    other anchor would be the start of the gap and that collapses the run again.
    """
    n = len(rows)
    i = 0
    while i < n:
        r = rows[i]
        if r.get("t") is not None or r.get("status") == "UNSPOKEN":
            i += 1
            continue
        j = i
        while j < n and rows[j].get("t") is None and rows[j].get("status") != "UNSPOKEN":
            j += 1
        prev_t = next((rows[k]["t"] for k in range(i - 1, -1, -1)
                       if rows[k].get("t") is not None), None)
        nxt_t = next((rows[k]["t"] for k in range(j, n)
                      if rows[k].get("t") is not None), None)
        if nxt_t is None:
            nxt_t = end_t
        if prev_t is None or nxt_t is None or nxt_t <= prev_t:
            i = j
            continue
        run = rows[i:j]
        w = [max(1, (weights[k] if weights else 1)) for k in range(i, j)]
        # The gap also has to hold the last PROVEN clause, whose own duration we
        # do not know; giving the run the whole span would start it too early.
        # One extra weight-slot for that clause is the cheapest honest guess.
        total = sum(w) + w[0]
        span = nxt_t - prev_t
        acc = w[0]
        for x, wi in zip(run, w):
            x["t"] = round(prev_t + span * (acc / total), 2)
            x["interpolated"] = True
            acc += wi
        i = j


def _keep_leg_a(rows):
    """A REVIEW unit keeps leg A's own onset where it lies between its proven neighbours; the rest are left to
    _interpolate_runs.

    The probe asks whisper for the opening words, and a line of one or two ("DESECRATION!", "Living...") gives it
    nothing to match, so such lines were spread evenly over the pause they stand in and lit up to eight seconds
    before or after they were said (r11, 2026-12-25). Over the 104 lines that shipped that way, leg A stood on the
    voice in all but one; the spread was off by more than 0.4 s in 69 of the 83 heard again by two models."""
    n = len(rows)
    for i, r in enumerate(rows):
        a = r.get("tA")
        if r.get("t") is not None or r.get("status") != "REVIEW" or a is None:
            continue
        prev_t = next((rows[k]["t"] for k in range(i - 1, -1, -1) if rows[k].get("t") is not None), None)
        nxt_t = next((rows[k]["t"] for k in range(i + 1, n) if rows[k].get("t") is not None), None)
        if (prev_t is None or a > prev_t) and (nxt_t is None or a < nxt_t):
            r["t"] = round(a, 2)
            r["legA"] = True


# The transcript anchor's version, stamped in a belt it has run on (txAnchor). 1 = 2026-09-26 (refuted,
# never written); 2 = 2026-09-26 night: snapped to the pause's end, scan after the previous row,
# opening words adjacent, the name test on long words only, leg A's onset kept inside the opening,
# an unsnapped whisper start only for a move of a second or more.
TX_ANCHOR = 2


def _sounds_like_start(heard, pre):
    """True when a heard word could be the skipped words' opening: same first letter and the
    folded spellings 60 % alike, against the first skipped word, the second, or the two run together
    ("eltika" for "Eltekeh", "mijakan" for "Me Jarkon", "amen" for "Amam"). A section heading the
    WEB reader speaks before the verse ("firstborn animals" before "You shall dedicate") is not.
    Both sides at least 4 letters: 'have' is not 'he', 'o' is not 'O Lord' (the refuter, 02:2x)."""
    if not heard or not pre:
        return False
    h = _name_fold(heard)
    if len(h) < 4:
        return False
    for cand in (pre[0], "".join(pre[:2])) + tuple(pre[1:2]):
        c = _name_fold(cand)
        if len(c) >= 4 and h[:1] == c[:1] and difflib.SequenceMatcher(None, h, c).ratio() >= 0.6:
            return True
    return False


def _voice_onset(t, sil, back_off=0.05, max_snap=2.5):
    """A whisper word start inside a pause (whisper stretches a word back over the silence before
    it, 0.4-2 s) moves to the pause's end, where the voice starts. The belt's own make_snap stops
    at 1.5 s; a transcript start has been seen 2.1 s early (BRM 1 Chronicles 25:14)."""
    for s0, e0 in sil or ():
        if s0 - 0.03 <= t < e0 - back_off:
            return e0 - back_off if e0 - back_off - t <= max_snap else t
    return t


def tx_anchor(rows, units, words, names=None, nrm=None, sil=None):
    """Re-place two kinds of onset the belt's legs got wrong, from the transcript it already has
    (the refuter of the c64 ship, 2026-09-25: 6 name-list onsets 0.5-2.5 s late, 6 of 12 guessed
    onsets in filled holes 1.3-5 s off). Runs after belt(); a proven row that is neither is never
    touched, and a moved row stays strictly between its neighbours.

    (A) prefixFrom. Leg B marked the verse's first words unspoken (skippedPrefix) and leg A's
        onset moved to the first word B heard -- in a name list the SECOND name, because the
        first was misheard ("Kiriath Baal" -> onset on the later "Kiriath" of Kiriath Jearim).
        When the transcript has words in the gap between the previous verse's end and that
        onset (at most prefix + 2 of them, the first not an echo of the previous verse's close,
        ending before the kept word begins) and the first of them sounds like the skipped
        opening (_sounds_like_start), the onset moves to it. A speech tag no reader speaks
        leaves no such word, and a section heading the WEB reader speaks there does not sound
        like the verse, so both keep their trim.
    (B) txAnchor. A REVIEW row was spread between its proven neighbours (_interpolate_runs).
        When the transcript after the previous row's onset and before the next proven one says
        the verse's opening -- its first word one of the opening two, the word after it the
        next opening word, and probe_ok's in-order scan on the next 12 words heard -- the onset
        moves to the earliest such word and the row is no longer `interpolated`. Status stays
        REVIEW: the proven counts and the ship gate do not move.
    Then the voice onset (the refuter of v1, 2026-09-26 02:2x: 17 of 22 worse rows were whisper
    starts inside the pause before the word): a start in a silence (`sil`, WEB/BRM) moves to the
    silence's end; with no silence map (WOP's music bed) leg A's own onset stands when it falls
    inside the first two words matched.
    Returns the list of (n, old t, new t, kind) it changed."""
    nrm = nrm or norm_token
    hw = [nrm(w[0]) for w in words]
    changed = []

    def proven(j):
        r = rows[j]
        return r.get("t") is not None and not r.get("interpolated")

    def opens(k, want):
        """Word k is the verse's first or second word and the word heard after it the next one. On
        the second, the word before it is not the first: that opening was the previous row's."""
        for j in (0, 1):
            if j == 1 and k > 0 and tok_match(hw[k - 1], want[0], names):
                continue
            if j < len(want) and tok_match(hw[k], want[j], names):
                if j + 1 >= len(want) or (k + 1 < len(hw) and tok_match(hw[k + 1], want[j + 1], names)):
                    return True
        return False

    for i, r in enumerate(rows):
        if r.get("t") is None:
            continue
        u = units[i]
        toks = [nrm(t) for t in (u.get("tokens") or [])]
        pj = next((j for j in range(i - 1, -1, -1) if proven(j)), None)
        nj = next((j for j in range(i + 1, len(rows)) if proven(j)), None)
        prev_t = rows[pj]["t"] if pj is not None else 0.0
        lo = (rows[pj].get("tEnd") or prev_t) if pj is not None else 0.0
        # Never at or before the previous row's onset, a guess included: a REVIEW run's scan from
        # the last proven verse found an earlier verse's "the sixteenth" (WOP 1 Chronicles 24:15).
        lit_prev = next((rows[j]["t"] for j in range(i - 1, -1, -1) if rows[j].get("t") is not None), 0.0)
        hi = rows[nj]["t"] if nj is not None else float("inf")
        kind = k_hit = None
        if r.get("skippedPrefix") and not r.get("interpolated"):
            pre = [nrm(t) for t in spoken_words(r["skippedPrefix"])]
            gap = [k for k, w in enumerate(words) if lo - 0.05 <= w[1] < r["t"] - 0.05 and w[1] > lit_prev]
            tail = [nrm(t) for t in (units[pj].get("tokens") or [])[-3:]] if pj is not None else []
            if gap and len(gap) <= len(pre) + 2 and hw[gap[0]] not in tail \
                    and words[gap[0]][2] <= r["t"] + 0.02 and _sounds_like_start(hw[gap[0]], pre):
                k_hit, kind = gap[0], "prefixFrom"
        elif r.get("interpolated") and toks:
            want = toks[:8]
            for k, w in enumerate(words):
                # From 0.6 s before the previous verse's end: leg A's tEnd runs late into the pause
                # and whisper starts the next word early in it (BRM Luke 3:24 "which" @ 221.2, the
                # previous end 221.49). A start that ends up before that end is refused below.
                if w[1] < lo - 0.6 or w[1] <= lit_prev:
                    continue
                if w[1] >= hi:
                    break
                if opens(k, want) and probe_ok(want, hw[k:k + 12], names, tolerant=bool(names)):
                    k_hit, kind = k, "txAnchor"
                    break
            # The recording may read other words than the text (WEB 1 Corinthians 5:2 reads "you
            # are arrogant" for "you are puffed up"): the scan then fails, but leg B's own placement
            # still stands when it sits past the previous verse's end, before the next proven onset,
            # on the verse's opening: a content word, or the first two words heard in a row ("you
            # are" @ 18.18; Job 26:2 "how" @ 7.72). A bare "the" is any verse's (1 Samuel 13:21).
            tB = r.get("tB")
            if k_hit is None and tB is not None and lo - 0.05 <= tB < hi and tB > lit_prev:
                at = [k for k, w in enumerate(words) if abs(w[1] - tB) < 0.005]
                if at and tok_match(hw[at[0]], want[0], names) and (len(want[0]) >= 4 or opens(at[0], want[:2])):
                    k_hit, kind = at[0], "txAnchor"
        if k_hit is None:
            continue
        # A list verse's opening is the previous verse's too ("the king of ..., one", WEB Joshua
        # 12:21 matched v20's Achshaph; the v4 refuter, 22:1x): the verse's first name after its
        # opening word must be heard at its place, give or take a word.
        if kind == "txAnchor":
            nm = name_tokens(u.get("text") or "", nrm)
            p = next((q for q, t in enumerate(want) if q > 0 and t in nm), None)
            if p is not None and not any(k_hit + q < len(hw) and tok_match(hw[k_hit + q], want[p], nm)
                                         for q in (p - 1, p, p + 1)):
                continue
        ws, we = words[k_hit][1], words[k_hit][2]
        tA = r.get("tA")
        # Leg A just before the pause the whisper start sits in was the voice, and the pause's end
        # is the word after (BRM Nehemiah 11:34: "Hadid" 290.91-291.3, whisper 291.52 in the
        # silence to 292.02, which is "Zeboim"): the row keeps its place.
        s0 = next((iv[0] for iv in sil or () if iv[0] - 0.03 <= ws < iv[1]), None)
        if kind == "txAnchor" and s0 is not None and tA is not None and lo - 0.05 < tA < s0 <= tA + 0.8:
            continue
        # WOP's whisper stamps run up to 0.6 s ahead of the voice through the music bed ("the"
        # 201.64-202.30, voice 202.85, Nehemiah 7:32): leg A's onset stands inside the first two
        # words matched. The refuter of v2 (21:5x): a whisper start with no silence to snap to is
        # 0.2-0.7 s early in the pause (BRM Exodus 20:12, 1 Timothy 5:3) -- it moves a quarter
        # second on and only when that still moves the onset a full second.
        upto = words[k_hit + 2][1] if k_hit + 2 < len(words) else we + 0.6
        new_t = _voice_onset(ws, sil)
        if new_t == ws:
            if kind == "txAnchor" and tA is not None and ws - 0.05 <= tA < upto:
                new_t = tA
            else:
                if abs(ws - r["t"]) < 1.0:
                    continue
                new_t = max(ws, min(ws + 0.25, we - 0.05))
        if new_t < lo - 0.05:
            continue
        new_t = round(new_t, 2)
        # Strictly between the nearest LIT rows either side, guesses included: ship() leaves a
        # row at or before the onset above it dark (v14-corpus-03).
        lit_next = next((rows[j]["t"] for j in range(i + 1, len(rows)) if rows[j].get("t") is not None),
                        float("inf"))
        if not (max(prev_t, lit_prev) < new_t < min(hi, lit_next)) or abs(new_t - r["t"]) < 0.005:
            continue
        changed.append((r.get("n"), r["t"], new_t, kind))
        r[kind] = r["t"]
        r["t"] = new_t
        r.pop("interpolated", None)
    return changed


def release_caches():
    """Drop the per-recording PCM cache and hand torch's allocator back its
    blocks. The models are deliberately kept -- reloading them per item is the
    fault this exists to avoid -- but the arrays around them accumulate, and a
    352-item run finished at 9.7 GB resident where a 172-item one finished at
    1.5. Called periodically by the batch runners; harmless if torch is absent.
    """
    _PCM_CACHE["path"], _PCM_CACHE["pcm"] = None, None
    import gc
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:                                               # noqa: BLE001
        pass


def belt(A, B, units, s, probe_fn, snap_fn=None, end_t=None, tx_cut=None, keep_a=False):
    """Adjudicate leg A against leg B, unit by unit.

    keep_a: an unproven unit keeps leg A's own onset when it stands between its proven neighbours (_keep_leg_a),
    and only the rest are spread. The letters ask for it (hone-align.py); a Bible verse is long enough to prove.

    tx_cut: where a TRUNCATED transcript stopped (transcribe_words' `cut`), else
    None. Leg B cannot have heard a unit whose leg-A onset lies past it (or that
    leg A did not place), so such a unit is REVIEW -- spread across its gap like
    any unproven clause -- not UNSPOKEN, which is never painted and never flagged
    (W23, sweep 2026-10-13: the unheard tail went dark for good).

    A: MMSLeg.align output, B: nw_rows output, both keyed by unit['owner'].
    probe_fn(t, expect_text) -> (ok, heard).
    snap_fn(t) -> t', optional: silence-snap — a start landing inside a detected
    silence interval moves to that interval's end (see silence_intervals /
    make_snap). Counters the CTC first-token smear: forced alignment stretches a
    unit's first word back into a preceding pause, an early bias the 2026-08-10
    verify pass measured at ~0.3 s on pause-heavy poetry and ~0.4 s under WOP
    music beds (where gaps are music, not silence — hence onset_bias_s below).

    CONFIRMED  legs agree within agree_sec. The LATER stamp wins: both legs err
               early (CTC smear; whisper stamps early under music), so within the
               window the later estimate sits closer to the true onset — the
               verify pass's signed probe deltas proved min() early-biased.
    PROBED_A/B legs disagree; an independent transcription at that start heard
               the unit's opening words. A is asked first — it is the precision leg.
    REVIEW     neither candidate survived its probe. The row carries leg A's own
               onset (`legA`, with keep_a) or a t spread
               across the gap between its proven neighbours (see
               _interpolate_runs) and flagged `interpolated`. Since 2026-08-26
               these DO ship: the owner would rather a clause paint a little
               loose than not paint at all, and a whole passage going dark is
               the more visible defect. UNSPOKEN still never ships.
    Ordering: snap_fn, then settings onset_bias_s (per-family empirical shift for
    music-bed editions), then monotonic clamp, then lead_in (defaults 0.0 — data
    ships true onsets; the perceptual lead lives in the app/sample constant)."""
    rows = []
    for u in units:
        o = u["owner"]
        la, lb = A.get(o), B.get(o)
        # Trust the spoken-prefix trim only when leg B's placement is sane — a
        # junk B match (e.g. attracted into a chapter announcement) produces a
        # junk firstSpoken, which then corrupts the probe's expected text and
        # can false-confirm a bad stamp (BRM Psalm 3 v2, 2026-08-10).
        b_ratio = (lb["hit"] / max(1, lb["tot"])) if lb and "hit" in lb else 0.0
        k = (lb or {}).get("firstSpoken", 0) if b_ratio >= 0.5 else 0
        wts = (la or {}).get("wordTs") or []
        tA = wts[k] if (la and k < len(wts)) else (la or {}).get("t")
        tB = (lb or {}).get("t")
        toks = u.get("tokens") or []
        row = dict(u.get("ident") or {})
        row["tA"] = tA
        row["tB"] = tB
        if k:
            row["skippedPrefix"] = " ".join(toks[:k])
        expect = " ".join(toks[k:]) or str(u.get("text") or "")
        if tA is not None and tB is not None and abs(tA - tB) <= s["agree_sec"] + 1e-6:
            # +1e-6: float epsilon. Two openers (roaring-lions, a-rare-bundle)
            # had legs exactly 0.60 apart and 0.6000000000000014 > 0.6 sent a
            # perfect stamp to probe-then-REVIEW — a dotted first sentence.
            # min(): wide-window ground truth (2026-08-10) showed max() adopts
            # whisper's LATE stamps on clean speech; MMS-side min stays on the
            # syllable, and silence-snap already corrects pause smear.
            row.update(t=round(min(tA, tB), 2), status="CONFIRMED",
                       delta=round(abs(tA - tB), 2), tEnd=la["tEnd"])
        else:
            picked = second = None
            misses = []
            for cand, tag in ((tA, "PROBED_A"), (tB, "PROBED_B")):
                if cand is None:
                    continue
                ok, heard, *more = probe_fn(cand, expect)
                if ok:
                    picked = (cand, tag, heard)
                    break
                if second is None and more and more[0] and not k:
                    second = (cand, tag, heard)
                misses.append({"t": cand, "heard": " ".join(heard)})
            # The tolerant witness's second question (probe's third value) only when neither
            # candidate passed the first: a stamp the first question proves never moves. Never
            # on a trimmed opening (k): leg B's firstSpoken can be junk (see above), and a verse
            # whose spoken first words were trimmed would light late (WEB Ezekiel 36:3, 2.1 s).
            if picked is None and second is not None:
                picked = second
                row["secondChance"] = True
            if picked:
                row.update(t=round(picked[0], 2), status=picked[1],
                           probe=" ".join(picked[2]), tEnd=(la or lb)["tEnd"])
            else:
                prev_t = next((rows[j]["t"] for j in range(len(rows) - 1, -1, -1)
                               if rows[j].get("t") is not None), None)
                # probeMisses: what each rejected candidate actually heard —
                # REVIEW rows must be diagnosable at corpus scale without reruns.
                # UNSPOKEN vs REVIEW: when whisper found essentially none of the
                # unit's words anywhere in the recording (a rendition skipping
                # "Thus says The Lord:", a production dropping a line), the text
                # is not misaligned — it is not in the audio. Terminal, never
                # painted, never interpolated, and not a QA flag.
                unspoken = b_ratio < 0.3
                if unspoken and tx_cut is not None and (tA is None or tA >= tx_cut):
                    unspoken = False                 # past the transcript's end: unheard, not absent
                    row["pastTxCut"] = True
                row.update(t=None, status="UNSPOKEN" if unspoken else "REVIEW",
                           prevAnchor=prev_t, probeMisses=misses)
        rows.append(row)

    if keep_a:
        _keep_leg_a(rows)
    if s.get("interpolate_missing", True):
        _interpolate_runs(rows, end_t, [len(u.get("tokens") or []) for u in units])

    bias = float(s.get("onset_bias_s", 0.0))
    last = -1.0
    for r in rows:
        if r.get("t") is None:
            continue
        if snap_fn is not None and not r.get("interpolated"):
            snapped = snap_fn(r["t"])
            if snapped != r["t"]:
                r["snapped_from"] = r["t"]
                r["t"] = round(snapped, 2)
        if bias:
            r["t"] = round(r["t"] + bias, 2)
        if r["t"] < last:
            r["t"] = last
            r["clamped"] = True
        last = r["t"]
        r["t"] = max(0.0, round(r["t"] - s["lead_in"], 2))
    return rows


def silence_intervals(wav, noise_db=-32, min_d=0.25, stamp=None):
    """[(start, end), ...] from ffmpeg silencedetect, cached beside the wav.
    Calibration note: WOP's continuous music bed yields NO intervals — by design
    (its gaps are music; onset_bias_s handles that family instead).

    `stamp`: same contract as WhisperLeg.transcribe_words -- the cache is keyed
    by the wav PATH, and the Bible belt deletes the wav after every chapter and
    rebuilds it from the mp3 next time, so a re-cut chapter would have snapped
    to the old file's silences. Stamped caches are a dict; the legacy bare-list
    shape is still honoured when no stamp is asked for."""
    import subprocess
    cache = wav + ".sil.json"
    cached = load_json(cache)
    if cached is not None:
        if isinstance(cached, dict):
            if stamp is None or cached.get("stamp") == stamp:
                return cached.get("ivals", [])
        elif stamp is None:
            return cached
    # encoding= + errors=, never text=True. text=True decodes with the LOCALE
    # codec (cp1252 here), and ffmpeg echoes the source file's metadata: one
    # smart quote in an ID3 tag emits a byte cp1252 cannot map, the decode
    # raises inside subprocess's reader THREAD, Python swallows it, and stderr
    # comes back None while returncode stays 0. Three volume-seven letters
    # failed exactly this way on 2026-08-26 -- silently, and only the ones
    # whose tags happened to contain such a byte.
    r = subprocess.run(["ffmpeg", "-i", wav, "-af",
                        f"silencedetect=noise={noise_db}dB:d={min_d}", "-f", "null", "-"],
                       capture_output=True, encoding="utf-8", errors="replace")
    err = r.stderr or ""
    if r.returncode != 0:
        # An empty map from a failed run used to be cached as "no silences" for good.
        raise RuntimeError(f"silencedetect failed (rc {r.returncode}) on {wav}: {err.strip()[-200:]}")
    starts = [float(m) for m in re.findall(r"silence_start: ([0-9.]+)", err)]
    ends = [float(m) for m in re.findall(r"silence_end: ([0-9.]+)", err)]
    ivals = [[s0, e0] for s0, e0 in zip(starts, ends) if e0 > s0]
    dump_json(cache, {"stamp": stamp, "ivals": ivals} if stamp is not None else ivals)
    return ivals


def _self_mem(field):
    """One PROCESS_MEMORY_COUNTERS field for THIS process, in GB, or 0.0 where
    the platform will not say.

    GetCurrentProcess returns a POINTER-sized pseudo-handle (-1); leaving
    ctypes to default its restype to 32-bit int truncates it and the call fails
    silently, returning 0 forever -- a metric that always reads zero is worse
    than no metric, because it looks like good news."""
    try:
        import ctypes
        import ctypes.wintypes as wt

        # The _EX struct: the base PROCESS_MEMORY_COUNTERS plus PrivateUsage.
        # PrivateUsage is the COMMIT CHARGE -- what Task Manager calls "Commit
        # size" and what counts against the system limit. PagefileUsage in the
        # base struct is NOT it and reads far lower: measured 2026-09-05 on the
        # live aligner, PagefileUsage 10.02 GB against a true 17.29 GB that
        # Get-Process PagedMemorySize64, Win32_Process PageFileUsage and
        # Win32_Process PrivatePageCount all agree on. Reading the near-miss
        # field is worse than reading none, because the number looks plausible.
        class PMC(ctypes.Structure):
            _fields_ = [("cb", wt.DWORD), ("PageFaultCount", wt.DWORD),
                        ("PeakWorkingSetSize", ctypes.c_size_t),
                        ("WorkingSetSize", ctypes.c_size_t),
                        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                        ("PagefileUsage", ctypes.c_size_t),
                        ("PeakPagefileUsage", ctypes.c_size_t),
                        ("PrivateUsage", ctypes.c_size_t)]
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = ctypes.c_void_p
        c = PMC()
        c.cb = ctypes.sizeof(c)
        if not k.K32GetProcessMemoryInfo(ctypes.c_void_p(k.GetCurrentProcess()),
                                         ctypes.byref(c), c.cb):
            return 0.0
        return getattr(c, field) / (1024 ** 3)
    except Exception:                                               # noqa: BLE001
        return 0.0


def rss_gb():
    """Resident set in GB. Shared by both batch runners so the Bible progress
    line reads the same as the letters'."""
    return _self_mem("WorkingSetSize")


def commit_gb():
    """Pagefile-backed COMMIT of this process, in GB. Same read as rss_gb, one
    field over, so the progress line costs nothing extra to carry both.

    Worth carrying because the two numbers disagree by an order of magnitude and
    only one of them predicts harm to anyone else. Measured 2026-09-05 by
    Machine Ops on the letters aligner: 18.7 GB of commit against a 2.38 GB
    working set, while machine-wide commit headroom oscillated between 2.0 and
    7.7 GB of a ~70 GB limit. A watcher reading resident set sees a small,
    healthy process; the machine running out of commit sees the largest tenant
    on the box. Nothing here pins host memory -- there is no DataLoader, no
    pin_memory, no non_blocking copy -- so this is the CUDA/WDDM backing reserve
    plus CTranslate2's arena, and the only thing that hands it back is releasing
    the allocator, which both runners now do per unit."""
    return _self_mem("PrivateUsage")


def vram_free_gb():
    """Free GPU memory in GB, or None without CUDA. A run started on top of a
    game or a resident LLM server does not fail cleanly: it crawls, then OOMs
    hours in. The batch runners refuse to start below a floor instead."""
    try:
        import torch
        if not torch.cuda.is_available():
            return None
        free, _total = torch.cuda.mem_get_info()
        return free / (1024 ** 3)
    except Exception:                                               # noqa: BLE001
        return None


def make_snap(intervals, back_off=0.05, max_snap=1.5):
    """snap_fn for belt(): a start inside a silence interval moves to the
    interval's end minus back_off (the voice onset), never more than max_snap."""
    def snap(t):
        for s0, e0 in intervals:
            if s0 <= t < e0:
                target = max(t, e0 - back_off)
                if target - t <= max_snap:
                    return target
                return t
        return t
    return snap


# --------------------------------------------------------------- registry ---

LETTERS_PROMPT = (
    "A reading from The Volumes of Truth. Thus says The Lord: YahuShua HaMashiach, "
    "YAHUWAH, Immanu El, the God of Abraham, Isaac and Jacob, spoken to Timothy. "
    "Selah. Amen."
)

SETTINGS_BASE = {
    # -- leg B: transcription (faster-whisper) --
    "whisper_model": "large-v3",
    "compute_type": "float16",
    "beam_size": 10,
    "temperature": 0.0,
    "condition_on_previous_text": False,
    "initial_prompt": None,
    "vad_filter": False,
    "hallucination_silence_threshold": 2.0,
    "norm_apostrophes": True,
    # -- matcher (Needleman-Wunsch) --
    "match_exact": 2.0,
    "match_prefix": 1.4,
    "gap_transcript": -0.35,
    "gap_fragment": -0.55,
    "min_frag_hit": 0.5,
    "interpolate_missing": True,
    # -- leg A: MMS_FA forced alignment --
    "mms_star_edges": True,
    "mms_star_gap": False,
    "star_between_blocks": False,
    "mms_chunk_sec": 480.0,
    "mms_chunk_overlap_sec": 2.0,
    "mms_trellis_budget": 600000000,
    "mms_window_chars": 4000,
    "mms_window_slack": 2.2,
    # -- belt --
    "agree_sec": 0.6,
    "probe_len": 7.0,
    "probe_tokens": 6,
    "probe_beam": 5,
    "lead_in": 0.0,
    # -- editorial policy carried for downstream consumers (no behaviour here) --
    "psalm_superscription": None,
    "unit": None,
}

FAMILIES = {
    "letters-A": {
        "initial_prompt": LETTERS_PROMPT,
        "unit": "sentence",
    },
    "letters-B": {
        "initial_prompt": LETTERS_PROMPT,
        "unit": "paragraph",
        "min_frag_hit": 0.4,
    },
    "bible-brm-kjv": {
        "initial_prompt": ("The Holy Bible, King James Version, read aloud. "
                           "Thus saith the LORD God of Israel. Selah."),
        "unit": "verse",
        "psalm_superscription": "unprinted",
    },
    "bible-wop-nkjv": {
        "initial_prompt": ("The Word of Promise, a dramatized reading of the Holy Bible, "
                           "New King James Version."),
        "unit": "verse",
        "psalm_superscription": "folded-v1",
        # Continuous music bed: gaps between verses are music, so silence-snap
        # never fires here. onset_bias_s stays 0.0 — a +0.35 "correction" was
        # briefly dialed against hone-verify's clip-boundary deltas, then wide-
        # window ground truth proved the original stamps right and the ruler
        # bent (whisper clip stamps carry a ~±0.3 s floor). The knob remains
        # for any edition where ground truth ever shows a real constant bias.
        "onset_bias_s": 0.0,
    },
    "bible-web": {
        "initial_prompt": ("The World English Bible, a public domain reading of the Holy "
                           "Scriptures. Yahweh, the God of Israel. Selah."),
        "unit": "verse",
        "psalm_superscription": "folded-v1",
    },
    # The TSOT reading of Matthew (edition tsot-matthew, one book, one reader): the
    # reference is matthew.js, the text the Matthew SCREEN renders, whose register is
    # "YahuShua The Messiah" (173 times), "The Kingdom of Heaven", "Assuredly, I say to
    # you" -- the names the model otherwise mangles, so they lead the prompt. No music bed,
    # no superscriptions (carried key kept for the family shape).
    "bible-tsot-matthew": {
        "initial_prompt": ("The Gospel of Matthew, The Scriptures of Truth, read aloud. "
                           "YahuShua The Messiah, The Son of David. The Kingdom of Heaven. "
                           "Assuredly, I say to you."),
        "unit": "verse",
        "psalm_superscription": "unprinted",
    },
}

RATIONALE = {
    "whisper_model": "large-v3 is the quality ceiling this GPU runs in real time; medium drops short lines.",
    "compute_type": "float16 — the accuracy/VRAM point large-v3 fits at on a 16 GB card.",
    "beam_size": "10 (batch shipper used 5): the extra beams recover mangled sacred names.",
    "temperature": "0.0 with no fallback ladder — reruns must be reproducible.",
    "condition_on_previous_text": "False kills repetition-loop hallucinations on refrain-heavy letters.",
    "initial_prompt": "Vocabulary bias for the names/register this corpus uses and the model otherwise mangles.",
    "vad_filter": "False — continuous readings; VAD eats quiet openings and whole soft verses.",
    "hallucination_silence_threshold": "2.0 s — words 'heard' inside long silences are dropped.",
    "norm_apostrophes": "Apostrophes kept in the whisper domain; only --legacy strips them (archived caches).",
    "match_exact": "NW reward for an identical token.",
    "match_prefix": "NW reward for a stem match (len>4 / len>2, one a prefix of the other).",
    "gap_transcript": "Cheap: unmatched spoken words are normal (front matter, ad-libs, cites).",
    "gap_fragment": "Costlier: an unmatched printed token usually means a real miss, not a skip.",
    "min_frag_hit": "Share of a unit's tokens leg B must match for the unit to count as cleared.",
    "interpolate_missing": "A unit neither leg can prove still gets a neighbour-interpolated t, flagged.",
    "mms_star_edges": "Star before the first and after the last unit absorbs announcements, music, outros.",
    "mms_star_gap": "Star between every unit — only for editions with heavy inter-unit ad-lib.",
    "star_between_blocks": "Letters: star at block boundaries (headings/spoken asides). Per-key opt-in.",
    "mms_chunk_sec": "wav2vec2 forward-pass window; below it a chapter is one pass (byte-stable).",
    "mms_chunk_overlap_sec": "Overlap trimmed in half at each seam so the frame grid stays global.",
    "mms_trellis_budget": "Frames x tokens ceiling before forced alignment switches to sequential windows.",
    "mms_window_chars": "Characters per windowed forced-alignment group.",
    "mms_window_slack": "Audio widening factor per group; the window retries wider if the tail is clipped.",
    "agree_sec": "Leg gap at or under this = the legs confirm each other, no probe spent.",
    "probe_len": "7 s: dramatized readings pause mid-unit; a short probe fails good stamps.",
    "probe_tokens": "Opening tokens the probe must hit in order (threshold max(2, want-2)).",
    "probe_beam": "Probes are short clips — beam 5 is enough and keeps arbitration cheap.",
    "lead_in": "0.0 — shipped data carries TRUE onsets; the perceptual lead lives in the app constant.",
    "psalm_superscription": "Edition convention for Psalm superscriptions (carried; no behaviour yet).",
    "unit": "What one alignment row means in this family.",
}


def settings_for(family, **overrides):
    """Effective settings for a family: SETTINGS_BASE + family overrides + kwargs."""
    if family not in FAMILIES:
        raise KeyError(f"unknown family {family!r}; known: {', '.join(sorted(FAMILIES))}")
    s = dict(SETTINGS_BASE)
    s.update(FAMILIES[family])
    s["family"] = family
    s.update({k: v for k, v in overrides.items() if v is not None})
    return s


def sha10(blob):
    """Ten hex chars of sha1 — the project's standard short fingerprint."""
    return hashlib.sha1(blob.encode("utf-8")).hexdigest()[:10]


def settings_hash(sdict):
    """10-char sha1 of the effective settings — stamped into every output.

    `name_tolerant` is left OUT on purpose: it is a per-chapter witness mode, not
    a family setting, and the shipper keys on the family hash. The belt records
    it as `witness` instead, and batch-align-bible.is_current compares that, so
    the input is still covered by the resume key -- just not by this one."""
    blob = json.dumps({k: v for k, v in sdict.items() if k != "name_tolerant"},
                      sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha1(blob.encode("utf-8")).hexdigest()[:10]


def emit_settings_sheet(path=None):
    """Write the human-readable registry: every family's effective settings + why."""
    path = path or os.path.join(WORK, "SETTINGS-SHEET.md")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fams = sorted(FAMILIES)
    L = ["# Alignment settings sheet",
         "",
         "Generated by `_alignlib.emit_settings_sheet()`. One row per knob, one column "
         "per family; the hash under each family name is what outputs are stamped with.",
         ""]
    eff = {f: settings_for(f) for f in fams}
    L.append("| setting | " + " | ".join(fams) + " | why |")
    L.append("|---|" + "---|" * (len(fams) + 1))

    def cell(v):
        if v is None:
            return "—"
        if isinstance(v, bool):
            return "yes" if v else "no"
        if isinstance(v, str) and len(v) > 60:
            return "`" + v[:57].replace("|", "\\|") + "…`"
        if isinstance(v, str):
            return "`" + v.replace("|", "\\|") + "`"
        return f"`{v}`"

    for k in list(SETTINGS_BASE):
        L.append("| `" + k + "` | " + " | ".join(cell(eff[f][k]) for f in fams)
                 + " | " + RATIONALE.get(k, "") + " |")
    L.append("| **settings_hash** | " + " | ".join("`" + settings_hash(eff[f]) + "`" for f in fams)
             + " | Identity of the whole dict; a change here invalidates belts, not transcripts. |")
    L += ["", "## Full initial prompts", ""]
    for f in fams:
        L.append(f"- **{f}** — `{eff[f]['initial_prompt']}`")
    L += ["", "## Notes", "",
          "- `lead_in` is 0.0 for every family: alignment ships TRUE onsets and the single "
          "perceptual lead is applied once, at paint time, by the app (and mirrored in the "
          "sample pages). Passing `--lead-in 0.15` reproduces the pre-campaign archives.",
          "- `psalm_superscription` records the edition's convention — KJV prints no "
          "superscription the reader speaks (`unprinted`, the star absorbs it), WOP/WEB fold "
          "it into verse 1 (`folded-v1`). Carried in settings for downstream use; no "
          "behaviour is attached to it here.",
          ""]
    open(path, "w", encoding="utf-8").write("\n".join(L))
    return path


if __name__ == "__main__":
    print("wrote " + emit_settings_sheet())
