"""louder-audio-release - the King James recording as loud as the others, without encoding it again.

It was the quiet one: Corbin, 12-25, "yes, raise the KJV recording". Every MP3 frame says how loud it is in a number of
its own (global_gain, steps of 1.5 dB). This adds STEPS to each and touches nothing else, so no sound is encoded a second
time, the length and the size stay, and taking the same steps off gives the old file back bit for bit. In 32 of the
1,189 chapters one to 28 samples would go over full scale; the few frames (26 ms each) around them get one step less.

Before, the middle chapter had -24.4 LUFS, now -21.4; the Letters have about -21.3, the Word of Promise -18 to -21.

  python tools/louder-audio-release.py fetch           every recording whole into ORIGINALS, by GitHub's own sha256
  python tools/louder-audio-release.py measure FILE    loudness and peak of all of them -> FILE (json), as they are
  python tools/louder-audio-release.py prove [N]       decode N of them before and after: the same sound, only louder
  python tools/louder-audio-release.py run [--limit N] the release, one recording after the other; again after a stop
  python tools/louder-audio-release.py --put-back      every recording as it was, from the originals kept

The swap itself, its pace (GitHub lets about 500 writes an hour through, a recording is four) and what happens to a run
that dies are slim-audio-release.py's; read its head. A copy saved on a phone is not called out of date by this: the
app goes by the size, and the size is the same.
"""
import importlib.util
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
_spec = importlib.util.spec_from_file_location("slim_audio_release", os.path.join(HERE, "slim-audio-release.py"))
slim = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(slim)

TAGS = ("audio-brm-v1", "audio-brm-v2")     # Old Testament, New Testament
STEPS = 2                                   # of 1.5 dB: 3.0 dB
KEPT = os.path.join(slim.ORIGINALS, "kjv")
PACE_S = slim.PACE_S

RATE = {3: (44100, 48000, 32000), 2: (22050, 24000, 16000), 0: (11025, 12000, 8000)}
KBPS = {3: (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320),
        2: (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)}


def _crc(data):
    """CRC-16 of a frame's header and side information, as Layer III writes it."""
    c = 0xFFFF
    for b in data:
        c ^= b << 8
        for _ in range(8):
            c = ((c << 1) ^ 0x8005) & 0xFFFF if c & 0x8000 else (c << 1) & 0xFFFF
    return c


def frames(data):
    """(offset, length, version, mono, has a checksum) of every Layer III frame, in order. Refuses a file that has
    anything else between them."""
    at = 0
    if data[:3] == b"ID3":
        at = 10 + ((data[6] & 127) << 21 | (data[7] & 127) << 14 | (data[8] & 127) << 7 | data[9] & 127) + (10 if data[5] & 16 else 0)
    end = len(data) - (128 if data[-128:-125] == b"TAG" else 0)
    while at + 4 <= end:
        h = data[at:at + 4]
        version, layer = h[1] >> 3 & 3, h[1] >> 1 & 3
        rate, kbps = h[2] >> 2 & 3, h[2] >> 4
        if h[0] != 255 or h[1] & 224 != 224 or version == 1 or layer != 1 or rate == 3 or kbps in (0, 15):
            raise ValueError(f"no frame at byte {at} of {len(data)}")
        full = version == 3
        size = (144 if full else 72) * KBPS[3 if full else 2][kbps] * 1000 // RATE[version][rate] + (h[2] >> 1 & 1)
        if at + size > end:
            break                       # the last frame is cut short: decoders leave it out, and so does this
        yield at, size, full, h[3] >> 6 == 3, not h[1] & 1
        at += size


def _bits(buf, pos, n):
    return int.from_bytes(buf[pos >> 3:(pos + n + 7) >> 3], "big") >> (-(pos + n) & 7) & (1 << n) - 1


def louder(data, steps, soft=()):
    """The recording `steps` of 1.5 dB louder (quieter when negative): the same bytes but for each frame's gain. The
    frames numbered in `soft` get one step less."""
    out, first, n = bytearray(data), True, 0
    for k_frame, (at, size, full, mono, checked) in enumerate(frames(data)):
        side, nbytes = at + (6 if checked else 4), (17 if mono else 32) if full else (9 if mono else 17)
        if first:                       # the first frame may be an index of the file, not sound
            first = False
            if data[side + nbytes:side + nbytes + 4] in (b"Xing", b"Info") or data[at + 36:at + 40] == b"VBRI":
                continue
        head = (18 if mono else 20) if full else (9 if mono else 10)
        for k in range((2 if full else 1) * (1 if mono else 2)):
            pos = head + k * (59 if full else 63)
            part = _bits(data[side:side + nbytes], pos, 12)
            gain = _bits(data[side:side + nbytes], pos + 21, 8)
            if not part:                # nothing in it: silence, whatever the gain says
                continue
            new = gain + steps - (k_frame in soft)
            if not 0 <= new < 256:
                raise ValueError(f"the gain at byte {at} would become {new}")
            p = side * 8 + pos + 21
            word = int.from_bytes(out[p >> 3:(p >> 3) + 2], "big")
            shift = 8 - (p & 7)
            word = word & ~(255 << shift) & 0xFFFF | new << shift
            out[p >> 3:(p >> 3) + 2] = word.to_bytes(2, "big")
            n += 1
        if checked:
            out[at + 4:at + 6] = _crc(bytes(out[at + 2:at + 4]) + bytes(out[side:side + nbytes])).to_bytes(2, "big")
    if not n:
        raise ValueError("no sound in it")
    return bytes(out)


def decoded(data):
    """The sound as 32 bit floats (one channel after the other's sample), and what ffmpeg said against it."""
    import numpy as np
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-threads", "1", "-i", "pipe:0", "-f", "f32le", "-"], input=data, capture_output=True)
    return np.frombuffer(r.stdout, dtype="<f4"), r.stderr.decode("utf-8", "replace")[:200]


def raised(data, steps=STEPS):
    """-> (the louder recording, the frames that got one step less so that nothing goes over full scale)."""
    import numpy as np
    channels = 1 if next(iter(frames(data)))[3] else 2
    soft = set()
    for wide in (1, 2, 4, 8, 16):
        new = louder(data, steps, soft)
        sound, said = decoded(new)
        if said or not sound.size:
            raise ValueError(said or "no sound")
        over = np.flatnonzero(np.abs(sound) > 1) // channels
        if not over.size:
            return new, sorted(soft)
        for i in {int(i) // 1152 for i in over}:        # ffmpeg leaves out the first 1,105 samples, and the index frame
            soft.update(range(i - wide + 1, i + wide + 3))
    raise ValueError("still over full scale")


def releases():
    """[(tag, its id, {name: asset})]"""
    out = []
    for tag in TAGS:
        slim.mar.TAG = tag
        rid = slim.mar.release_id()
        out.append((tag, rid, slim.assets(rid)))
    return out


def at(tag, on=True):
    """slim-audio-release.py's functions work on this release now, and keep its originals apart."""
    slim.mar.TAG = tag
    slim.ORIGINALS = KEPT
    return on


def fetch_all():
    for tag, _rid, have in releases():
        at(tag)
        def one(kv):
            for wait in (5, 30, None):
                try:
                    slim.fetch(*kv)
                    return None
                except Exception as e:  # noqa: BLE001 - tried again, then told
                    if wait is None:
                        return f"{kv[0]}: {str(e)[:120]}"
                    time.sleep(wait)
        with ThreadPoolExecutor(6) as ex:
            bad = [b for b in ex.map(one, have.items()) if b]
        print(tag, len(have), "recordings kept,", len(bad), "not", bad[:5], flush=True)


def loudness(path):
    """(LUFS, true peak in dBFS) of a file, by ffmpeg's ebur128."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-threads", "1", "-i", path, "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    s = r[r.rindex("Summary:"):]
    return float(s.split("I:")[1].split()[0]), float(s.split("Peak:")[1].split()[0])


def main(argv):
    limit = int(argv[argv.index("--limit") + 1]) if "--limit" in argv else 0
    if argv[:1] == ["fetch"]:
        fetch_all()
        return 0
    if argv[:1] == ["measure"]:
        names = sorted(n for n in os.listdir(KEPT) if n.endswith(".mp3"))
        with ThreadPoolExecutor(6) as ex:
            got = dict(zip(names, ex.map(lambda n: loudness(os.path.join(KEPT, n)), names)))
        with open(argv[1], "w", encoding="utf-8") as f:
            json.dump(got, f, indent=0)
        print(len(got), "measured")
        return 0
    if argv[:1] == ["prove"]:
        return prove(int(argv[1]) if len(argv) > 1 else 0)
    back = "--put-back" in argv
    if not back and argv[:1] != ["run"]:
        print(__doc__)
        return 1
    failed = 0
    for tag, rid, have in releases():
        at(tag)
        have = slim.put_right(have)
        todo = []
        for name in sorted(n for n, a in have.items() if a["whole"] and not n.startswith((slim.NEW, slim.OLD))):
            path = os.path.join(KEPT, name)
            old = open(path, "rb").read() if os.path.exists(path) else None
            if old is None:
                failed += 1
                print(f"  no original kept: {name}", flush=True)
                continue
            as_it_was = have[name]["digest"] == slim.sha(old)
            if as_it_was != back:
                todo.append(name)
        print(f"{tag}: {len(todo)} of {len(have)} to do", flush=True)
        for i, name in enumerate(todo[:limit or None], 1):
            began = time.monotonic()
            path = os.path.join(KEPT, name)
            try:
                if back:
                    slim.swap(rid, name, have[name], path)
                else:
                    with open(path, "rb") as f:
                        new, _soft = raised(f.read())
                    tmp = path + ".new"
                    with open(tmp, "wb") as f:
                        f.write(new)
                    try:
                        slim.swap(rid, name, have[name], tmp)
                    finally:
                        os.remove(tmp)
            except Exception as e:  # noqa: BLE001 - one recording never ends the run
                failed += 1
                print(f"  {name}: {str(e)[:200]}", flush=True)
            if i % 25 == 0 or i == len(todo):
                print(f"{time.strftime('%H:%M')} {tag} {i} of {len(todo)}, {failed} failed", flush=True)
            time.sleep(max(0, PACE_S - (time.monotonic() - began)))
        if limit:
            break
    print("done," if not failed else "again needed,", failed, "failed")
    return 1 if failed else 0


def prove(n):
    """Decoded before and after: every sample is the old one times 10^(STEPS * 1.5 / 20), none over full scale; around
    the few loudest ones a step less. Without the steps the bytes are the old ones."""
    import numpy as np
    names = sorted(x for x in os.listdir(KEPT) if x.endswith(".mp3"))
    names = names[::max(1, len(names) // n)][:n] if n else names

    def one(name):
        with open(os.path.join(KEPT, name), "rb") as f:
            old = f.read()
        new, soft = raised(old)
        (a, _), (b, _) = decoded(old), decoded(new)
        if a.size != b.size:
            return name, False, 9.0, 0.0, len(soft)
        off = np.abs(a.astype("f8") * 2 ** (STEPS / 4) - b)
        if soft:                    # the frames around the loudest places, and what overlaps with them
            channels = 1 if next(iter(frames(old)))[3] else 2
            for i in soft:
                off[max(0, (i - 4) * 1152 * channels):(i + 3) * 1152 * channels] = 0
        return name, len(old) == len(new) and louder(louder(old, STEPS), -STEPS) == old, float(off.max()), float(np.abs(b).max()), len(soft)
    with ThreadPoolExecutor(5) as ex:
        rows = list(ex.map(one, names))
    bad = [r for r in rows if not r[1] or r[2] > 1e-4 or r[3] > 1]
    for r in bad:
        print("NOT RIGHT", *r)
    print(len(rows), "decoded;", len(bad), "not right; largest difference", max(r[2] for r in rows), "; loudest sample", max(r[3] for r in rows),
          ";", sum(r[4] > 0 for r in rows), "with a softer place, frames in all", sum(r[4] for r in rows))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
