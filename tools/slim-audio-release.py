"""slim-audio-release - take the pictures out of the recordings already on audio-v1.

The letter recordings went up with the volume's artwork in front of the sound (_mp3_tag.py has the numbers: 3.66 of
the release's 5.99 GB). mirror-audio-release.py leaves it off from now on; this does the ones that are there.

  python tools/slim-audio-release.py --dry          what would change, and by how much
  python tools/slim-audio-release.py --limit 5      five of them, to look at
  python tools/slim-audio-release.py                all of them, about two hours; run it again after a stop
  python tools/slim-audio-release.py --put-back     every recording as it was, from the originals kept

ORDER. The app that knows a slimmed recording from a new one must be live first (offline-audio-web.js _tagBytes,
OfflineAudioStore.kt tagBytes): an older one calls every letter saved on a phone "out of date". Afterwards:
python tools/gen-audio-lengths.py, npm run build, commit (the sizes the app shows before a download).

EACH ONE: the asset is fetched whole and checked against GitHub's own sha256, its tag is left off, the rest goes up
under slim-<name>, GitHub's sha256 of that is checked, then the old one is deleted and the new one takes its name.
Between those last two calls the recording answers 404, for about half a second; a phone playing just then waits and
goes on (audio-player/wait.js). A run that dies there is put right by the next one: a slim-<name> without its <name>
is renamed first. The originals stay in tools/_audio-mirror-staging/originals until somebody deletes them.
"""
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import _mp3_tag

_spec = importlib.util.spec_from_file_location("mirror_audio_release", os.path.join(HERE, "mirror-audio-release.py"))
mar = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(mar)

ORIGINALS = os.path.join(mar.STAGING, "originals")
NEW = "slim-"


def api(*args):
    """gh api, tried again when GitHub is slow or asks for a pause (its limit on writes is per hour)."""
    for wait in (5, 30, 120, 600, 1800, None):
        r = subprocess.run([mar.GH, "api", *args], capture_output=True, text=True, encoding="utf-8")
        if r.returncode == 0:
            return r.stdout
        why = (r.stderr or "").strip()
        if wait is None or "HTTP 404" in why or "HTTP 422" in why:
            raise RuntimeError(why[-200:])
        print(f"  GitHub: {why[-120:]} -- again in {wait} s", flush=True)
        time.sleep(wait)


def assets(rid):
    """{name: {id, size, digest}} of the release's mp3s."""
    out = api("--paginate", f"repos/{mar.REPO}/releases/{rid}/assets?per_page=100",
              "-q", '.[] | [.id, .name, .size, .state, (.digest // "")] | @tsv')
    found = {}
    for line in out.strip().splitlines():
        aid, name, size, state, digest = (line.split("\t") + [""])[:5]
        if name.endswith(".mp3") and state == "uploaded":
            found[name] = {"id": aid, "size": int(size), "digest": digest}
    return found


def url(name):
    return f"https://github.com/{mar.REPO}/releases/download/{mar.TAG}/{name}"


def head_tag(name):
    """The tag in front of one asset, from its first ten bytes; 0 when it does not answer."""
    for _ in range(3):
        try:
            r = requests.get(url(name), headers={"Range": "bytes=0-9"}, timeout=45)
            if r.status_code == 206:
                return _mp3_tag.tag_bytes(r.content)
        except requests.RequestException:
            pass
        time.sleep(1)
    return 0


def rename(aid, name):
    api("--method", "PATCH", f"repos/{mar.REPO}/releases/assets/{aid}", "-f", f"name={name}")


def delete(aid):
    api("--method", "DELETE", f"repos/{mar.REPO}/releases/assets/{aid}")


def finish_half_done(have):
    """A run that died between the delete and the rename left slim-<name> alone; one that died before it left both."""
    for new in [n for n in have if n.startswith(NEW)]:
        name = new[len(NEW):]
        if name in have:
            delete(have.pop(new)["id"])
        else:
            rename(have[new]["id"], name)
            have[name] = have.pop(new)
        print(f"  put right: {name}")
    return have


def upload(rid, path, name):
    """mirror's upload, as is: `path` already has no picture (or, putting back, must keep it)."""
    out = api("--method", "POST", "-H", "Content-Type: audio/mpeg",
              f"https://uploads.github.com/repos/{mar.REPO}/releases/{rid}/assets?name={name}", "--input", path)
    return json.loads(out)


def swap(rid, name, old, path):
    """The asset `name` becomes the file at `path`: up beside it, checked, then the old one goes and it takes its name."""
    with open(path, "rb") as f:
        data = f.read()
    got = upload(rid, path, NEW + name)
    want = "sha256:" + hashlib.sha256(data).hexdigest()
    if got.get("state") != "uploaded" or got.get("size") != len(data) or (got.get("digest") or want) != want:
        delete(got["id"])
        raise RuntimeError(f"GitHub holds {got.get('size')} B {got.get('digest')}, sent {len(data)} B {want}")
    delete(old["id"])
    rename(got["id"], name)


def fetch(name, asset):
    """The asset whole, by GitHub's own size and sha256; kept in ORIGINALS."""
    os.makedirs(ORIGINALS, exist_ok=True)
    path = os.path.join(ORIGINALS, name)
    if not os.path.exists(path) or os.path.getsize(path) != asset["size"]:
        r = requests.get(url(name), timeout=120)
        r.raise_for_status()
        with open(path + ".part", "wb") as f:
            f.write(r.content)
        os.replace(path + ".part", path)
    with open(path, "rb") as f:
        data = f.read()
    digest = "sha256:" + hashlib.sha256(data).hexdigest()
    if len(data) != asset["size"] or (asset["digest"] or digest) != digest:
        os.remove(path)
        raise RuntimeError(f"fetched {len(data)} B, the release says {asset['size']} B")
    return data


def slim_one(rid, name, asset):
    """-> bytes saved, 0 when it stays as it is."""
    sound = _mp3_tag.without_tag(fetch(name, asset))
    if sound is None:
        return 0
    path = os.path.join(mar.STAGING, name + ".slim")
    with open(path, "wb") as f:
        f.write(sound)
    try:
        swap(rid, name, asset, path)
    finally:
        os.remove(path)
    return asset["size"] - len(sound)


def main(argv):
    dry, back = "--dry" in argv, "--put-back" in argv
    limit = int(argv[argv.index("--limit") + 1]) if "--limit" in argv else 0
    rid = mar.release_id()
    have = assets(rid)
    if not dry:
        have = finish_half_done(have)
    if back:
        kept = os.listdir(ORIGINALS) if os.path.isdir(ORIGINALS) else []
        todo = [n for n in kept if n in have and have[n]["size"] != os.path.getsize(os.path.join(ORIGINALS, n))]
    else:
        with ThreadPoolExecutor(12) as ex:
            tags = dict(zip(have, ex.map(head_tag, have)))
        todo = [n for n in have if tags[n] >= _mp3_tag.MIN_TAG]
        print(f"{len(have)} recordings, {sum(a['size'] for a in have.values()) / 1e9:.2f} GB; "
              f"{len(todo)} carry a picture, {sum(tags[n] for n in todo) / 1e9:.2f} GB of it")
    todo = sorted(todo)[:limit or None]
    if dry:
        return 0
    saved = failed = 0
    for i, name in enumerate(todo, 1):
        try:
            if back:
                swap(rid, name, have[name], os.path.join(ORIGINALS, name))
            else:
                saved += slim_one(rid, name, have[name])
        except (RuntimeError, OSError, requests.RequestException) as e:
            failed += 1
            print(f"  [{i}/{len(todo)}] {name}: {e}", flush=True)
        if i % 10 == 0 or i == len(todo):
            print(f"  [{i}/{len(todo)}] {saved / 1e9:.2f} GB gone, {failed} failed", flush=True)
    return 2 if failed else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main(sys.argv[1:]))
