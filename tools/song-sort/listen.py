"""What a song sounds like: each mp3 heard by a music model, one JSON line per song.

  python tools/song-sort/listen.py --catalog CATALOG.json --mp3 HOST_DIR --out sound.jsonl [--gpu]

MAEST (Music Technology Group, Barcelona; huggingface.co/mtg-upf) names 519 styles, as record collectors file them at
Discogs. It hears five windows of 30 s over the song; the line holds the mean share of its strongest styles. A song that is
already in --out is not heard again, so a daily run costs only the new ones. sort.mjs reads the file.
"""
import argparse
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

MODEL = "mtg-upf/discogs-maest-30s-pw-129e-519l"
REVISION = "6c35f32a350f74351870937d5ae0bae1d898d1df"
SR, FRAMES, HOP, NFFT, MELS = 16000, 1876, 256, 512, 96
MEAN, STD = 2.06755686098554, 1.268292820667291          # the model's preprocessor_config.json
WINDOW = FRAMES * HOP
AT = (0.1, 0.3, 0.5, 0.7, 0.9)
KEEP = 24


def decode(path):
    """The song as mono 16 kHz floats."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def windows(a):
    """Five windows of 30 s centred on 10 % to 90 % of the song; a short song is heard once, whole."""
    if len(a) <= WINDOW:
        return [np.pad(a, (0, WINDOW - len(a)))]
    starts = sorted({int(max(0, min(len(a) - WINDOW, p * len(a) - WINDOW / 2))) for p in AT})
    return [a[s:s + WINDOW] for s in starts]


def model(gpu):
    import torch
    from transformers import ASTForAudioClassification
    from transformers.audio_utils import mel_filter_bank
    dev = "cuda" if gpu and torch.cuda.is_available() else "cpu"
    torch.set_num_threads(4)
    net = ASTForAudioClassification.from_pretrained(MODEL, revision=REVISION).to(dev).eval()
    if dev == "cuda":
        net = net.half()
    mel = torch.tensor(mel_filter_bank(num_frequency_bins=NFFT // 2 + 1, num_mel_filters=MELS, min_frequency=0, max_frequency=SR / 2,
                                       sampling_rate=SR, norm="slaney", mel_scale="slaney"), dtype=torch.float32, device=dev)
    hann = torch.hann_window(NFFT, device=dev)

    def hear(wins):
        with torch.no_grad():
            x = torch.tensor(np.stack(wins), device=dev)
            power = torch.stft(x, NFFT, HOP, window=hann, center=True, pad_mode="constant", return_complex=True).abs() ** 2
            m = torch.log10(1 + (power.transpose(1, 2) @ mel) * 10000)[:, :FRAMES]
            m = torch.nn.functional.pad(m, (0, 0, 0, FRAMES - m.shape[1]))
            m = (m - MEAN) / (STD * 2)
            return torch.sigmoid(net(m.to(net.dtype)).logits).float().mean(0).cpu().numpy()

    return hear, net.config.id2label


def main():
    ap = argparse.ArgumentParser(description="what each song sounds like, one JSON line per song")
    ap.add_argument("--catalog", required=True)
    ap.add_argument("--mp3", required=True, help="the folder of songs-<shard>/<id>.mp3")
    ap.add_argument("--out", required=True)
    ap.add_argument("--gpu", action="store_true")
    ap.add_argument("--only", nargs="*", default=[], help="just these ids")
    a = ap.parse_args()
    out = Path(a.out)
    done = {json.loads(x)["id"] for x in out.read_text(encoding="utf-8").splitlines() if x.strip()} if out.exists() else set()
    songs = [s for s in json.loads(Path(a.catalog).read_text(encoding="utf-8"))["songs"] if not s.get("hid") and not s.get("dup")]
    todo = [(s["id"], Path(a.mp3) / f"songs-{s['sh']}" / f"{s['id']}.mp3") for s in songs
            if s["id"] not in done and (not a.only or s["id"] in a.only)]
    todo = [(i, p) for i, p in todo if p.exists()]
    if not todo:
        print(json.dumps({"heard": 0, "known": len(done)}))
        return 0
    hear, names = model(a.gpu)
    heard = bad = 0
    with ThreadPoolExecutor(4) as pool, out.open("a", encoding="utf-8") as f:
        for at in range(0, len(todo), 32):                      # a few songs' sound in memory at a time
            part = todo[at:at + 32]
            for (sid, _), job in zip(part, [pool.submit(decode, p) for _, p in part]):
                try:
                    p = hear(windows(job.result()))
                except Exception as e:                          # one bad file never stops the run
                    print(sid, str(e)[:200], file=sys.stderr)
                    bad += 1
                    continue
                top = np.argsort(-p)[:KEEP]
                f.write(json.dumps({"id": sid, "s": {names[int(i)]: round(float(p[i]), 3) for i in top}}) + "\n")
                heard += 1
            f.flush()
    print(json.dumps({"heard": heard, "bad": bad, "known": len(done)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
