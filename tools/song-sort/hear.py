"""What a song sings, word by word with a time for each: one JSON file per song, which times.mjs lays on the letter's lines.

  python tools/song-sort/hear.py --catalog CATALOG.json --mp3 DIR --out HEARD [--model small.en] [--ids ID ...]

faster-whisper on the processor (int8), about three songs a minute on four cores with small.en; large-v3-turbo hears more and
takes four times as long. Without --ids it hears the songs that sing a letter's own words. A song already in --out is not
heard again. Of a word's two times only the END can be relied on: the beginning is often seconds early, after a rest above all.
"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np


def pcm(mp3: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp3), "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--catalog", required=True, type=Path)
    ap.add_argument("--mp3", required=True, type=Path, help="holds <id>.mp3, or the host's songs-<shard>/<id>.mp3")
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--model", default="small.en")
    ap.add_argument("--ids", nargs="*")
    args = ap.parse_args()

    from faster_whisper import WhisperModel  # loaded late: --help needs no model
    songs = json.loads(args.catalog.read_text(encoding="utf-8"))["songs"]
    wanted = [s for s in songs if (s["id"] in args.ids if args.ids else s.get("w") == "only" and not s.get("hid"))]
    args.out.mkdir(parents=True, exist_ok=True)
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    for s in wanted:
        out = args.out / f"{s['id']}.json"
        lang = s.get("lang") or "en"
        mp3 = next((p for p in (args.mp3 / f"{s['id']}.mp3", args.mp3 / f"songs-{s.get('sh')}" / f"{s['id']}.mp3") if p.exists()), None)
        if out.exists() or mp3 is None or (args.model.endswith(".en") and lang != "en"):
            continue
        segments, _ = model.transcribe(pcm(mp3), language=lang, beam_size=1, word_timestamps=True, condition_on_previous_text=False)
        segs = [{"t": g.text.strip(), "w": [[w.word.strip(), round(w.start, 2), round(w.end, 2), round(w.probability, 2)] for w in g.words or []]} for g in segments]
        out.write_text(json.dumps({"id": s["id"], "model": args.model, "segs": segs}), encoding="utf-8")
        print(s["id"], len(segs), s["t"][:40], flush=True)


if __name__ == "__main__":
    main()
