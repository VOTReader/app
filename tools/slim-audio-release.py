"""slim-audio-release - take the pictures out of the recordings already on audio-v1.

The letter recordings went up with the volume's artwork in front of the sound (_mp3_tag.py has the numbers: 3.66 of
the release's 5.99 GB). mirror-audio-release.py leaves it off from now on; this does the ones that are there.

  python tools/slim-audio-release.py --dry          what would change, and by how much
  python tools/slim-audio-release.py --limit 5      five of them, to look at
  python tools/slim-audio-release.py                all of them; run it again after a stop
  python tools/slim-audio-release.py --put-back     every recording as it was, from the originals kept

TIME. A night. Each recording is four writes, and GitHub lets about 500 an hour through before it makes a client wait,
so the run keeps to one recording in 32 seconds: 866 of them are eight hours. It can be stopped and run again.

ORDER. The app that knows a slimmed recording from a new one must be live first (offline-audio-web.js _tagBytes,
OfflineAudioStore.kt tagBytes): an older one calls every letter saved on a phone "out of date". Afterwards:
python tools/gen-audio-lengths.py, npm run build, commit (the sizes the app shows before a download).

EACH ONE: the asset is fetched whole, checked against GitHub's own sha256 and kept in ORIGINALS; its tag is left off,
the rest goes up under slim-<name> and GitHub's sha256 of that is checked. Then <name> becomes orig-<name>, slim-<name>
becomes <name>, <name> is read back whole from its public address, and only then does orig-<name> go. Between the two
renames the recording answers 404, for about half a second; a phone playing just then waits and goes on
(audio-player/wait.js). If the new one does not read back, the old one has its name again. A run that dies anywhere
is put right by the next, and until then the old recording is on GitHub, as <name> or orig-<name>.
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

# Outside every checkout: a worktree is deleted, and these are the only copies with the pictures once a swap is done.
ORIGINALS = os.environ.get("VOT_AUDIO_ORIGINALS") or "D:/VOTReader-audio-originals"
RELAY = "https://audio.votreader.workers.dev/"
NEW, OLD = "slim-", "orig-"
PACE_S = 32
LATER = (5, 30, 120, 600, 1800)     # a GitHub that is slow or asks for a pause
AT_ONCE = (1, 2, 4)                 # while <name> answers 404


def api(*args, waits=LATER):
    """gh api, tried again after each of `waits`."""
    for wait in (*waits, None):
        r = subprocess.run([mar.GH, "api", *args], capture_output=True, text=True, encoding="utf-8")
        if r.returncode == 0:
            return r.stdout
        why = (r.stderr or "").strip()
        if wait is None or "HTTP 404" in why or "HTTP 422" in why:
            raise RuntimeError(why[-200:])
        print(f"  GitHub: {why[-120:]} -- again in {wait} s", flush=True)
        time.sleep(wait)


def assets(rid):
    """{name: {id, size, digest, whole}} of the release's mp3s; whole = its upload finished."""
    out = api("--paginate", f"repos/{mar.REPO}/releases/{rid}/assets?per_page=100",
              "-q", '.[] | [.id, .name, .size, .state, (.digest // "")] | @tsv')
    found = {}
    for line in out.strip().splitlines():
        aid, name, size, state, digest = (line.split("\t") + [""])[:5]
        if name.endswith(".mp3"):
            found[name] = {"id": aid, "size": int(size), "digest": digest, "whole": state == "uploaded"}
    return found


def url(name):
    return f"https://github.com/{mar.REPO}/releases/download/{mar.TAG}/{name}"


def sha(data):
    return "sha256:" + hashlib.sha256(data).hexdigest()


def is_it(data, asset):
    """Whether these bytes are the asset, by GitHub's size and sha256 (an old asset may have no sha256)."""
    return len(data) == asset["size"] and (asset["digest"] or sha(data)) == sha(data)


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


def reads_back(name, asset):
    """Whether the public address gives this asset, whole. GitHub may take some seconds to know a new name."""
    for wait in (2, 5, 10, 20, 30, None):
        try:
            r = requests.get(url(name), timeout=120)
            if r.status_code == 200 and is_it(r.content, asset):
                return True
        except requests.RequestException:
            pass
        if wait:
            time.sleep(wait)
    return False


def relay_size(name):
    """What the web app's downloads get (relay/), in bytes; 0 when it does not answer."""
    try:
        r = requests.head(f"{RELAY}{mar.TAG}/{name}", timeout=45)
        return int(r.headers.get("Content-Length") or 0) if r.status_code == 200 else 0
    except requests.RequestException:
        return 0


def rename(aid, name, waits=LATER):
    api("--method", "PATCH", f"repos/{mar.REPO}/releases/assets/{aid}", "-f", f"name={name}", waits=waits)


def delete(aid):
    try:
        api("--method", "DELETE", f"repos/{mar.REPO}/releases/assets/{aid}")
    except RuntimeError as e:
        if "HTTP 404" not in str(e):       # gone already: the answer to an earlier try was lost
            raise


def put_right(have):
    """What a run that died left on the release. The old recording is there, by one of its names; it wins unless the
    new one reads back whole."""
    for old in [n for n in have if n.startswith(OLD)]:
        name = old[len(OLD):]
        if name in have and reads_back(name, have[name]):
            delete(have.pop(old)["id"])
        else:
            if name in have:
                delete(have.pop(name)["id"])
            rename(have[old]["id"], name)
            have[name] = have.pop(old)
        print(f"  put right: {name}", flush=True)
    for new in [n for n in have if n.startswith(NEW)]:
        delete(have.pop(new)["id"])
    return have


def upload(rid, path, name):
    """mirror's upload, as is: `path` already has no picture (or, putting back, must keep it)."""
    out = api("--method", "POST", "-H", "Content-Type: audio/mpeg",
              f"https://uploads.github.com/repos/{mar.REPO}/releases/{rid}/assets?name={name}", "--input", path)
    return json.loads(out)


def swap(rid, name, old, path):
    """The asset `name` becomes the file at `path`; the old one goes when the new one was read back under its name."""
    with open(path, "rb") as f:
        data = f.read()
    new = {"size": len(data), "digest": sha(data)}
    got = upload(rid, path, NEW + name)
    if got.get("state") != "uploaded" or got.get("size") != new["size"] or (got.get("digest") or new["digest"]) != new["digest"]:
        delete(got["id"])
        raise RuntimeError(f"GitHub holds {got.get('size')} B {got.get('digest')}, sent {new['size']} B {new['digest']}")
    rename(old["id"], OLD + name)
    named = False
    try:
        rename(got["id"], name, waits=AT_ONCE)
        named = True
        if not reads_back(name, new):
            raise RuntimeError("the public address does not give back what was sent")
    except RuntimeError:
        if named:
            rename(got["id"], NEW + name)
        rename(old["id"], name)
        delete(got["id"])
        raise
    delete(old["id"])


def fetch(name, asset):
    """The asset whole, by GitHub's own size and sha256; kept in ORIGINALS."""
    os.makedirs(ORIGINALS, exist_ok=True)
    path = os.path.join(ORIGINALS, name)
    if not os.path.exists(path) or os.path.getsize(path) != asset["size"]:
        r = requests.get(url(name), timeout=120)
        r.raise_for_status()
        if not is_it(r.content, asset):
            raise RuntimeError(f"fetched {len(r.content)} B, the release says {asset['size']} B")
        with open(path + ".part", "wb") as f:
            f.write(r.content)
        os.replace(path + ".part", path)
    with open(path, "rb") as f:
        data = f.read()
    if not is_it(data, asset):
        os.remove(path)
        raise RuntimeError("the copy kept here is not the release's; the next run fetches it again")
    return data


def slim_one(rid, name, asset):
    """-> the bytes it has now; None when it stays as it is."""
    sound = _mp3_tag.without_tag(fetch(name, asset))
    if sound is None:
        return None
    path = os.path.join(ORIGINALS, name + ".slim")
    with open(path, "wb") as f:
        f.write(sound)
    try:
        swap(rid, name, asset, path)
    finally:
        os.remove(path)
    return len(sound)


def kept():
    return sorted(n for n in os.listdir(ORIGINALS) if n.endswith(".mp3")) if os.path.isdir(ORIGINALS) else []


def main(argv):
    dry, back = "--dry" in argv, "--put-back" in argv
    limit = int(argv[argv.index("--limit") + 1]) if "--limit" in argv else 0
    rid = mar.release_id()
    have = assets(rid)
    if not dry:
        have = put_right(have)
    have = {n: a for n, a in have.items() if a["whole"] and not n.startswith((NEW, OLD))}
    if back:
        todo = [n for n in kept() if n in have and have[n]["size"] != os.path.getsize(os.path.join(ORIGINALS, n))]
    else:
        with ThreadPoolExecutor(12) as ex:
            tags = dict(zip(have, ex.map(head_tag, have)))
        todo = [n for n in have if tags[n] >= _mp3_tag.MIN_TAG]
        print(f"{len(have)} recordings, {sum(a['size'] for a in have.values()) / 1e9:.2f} GB; "
              f"{len(todo)} carry a picture, {sum(tags[n] for n in todo) / 1e9:.2f} GB of it")
    todo = sorted(todo)[:limit or None]
    if dry:
        return 0
    saved = failed = done = behind = 0
    for i, name in enumerate(todo, 1):
        began = time.monotonic()
        try:
            if back:
                path = os.path.join(ORIGINALS, name)
                swap(rid, name, have[name], path)
                now = os.path.getsize(path)
            else:
                now = slim_one(rid, name, have[name])
            if now is not None:
                done += 1
                saved += have[name]["size"] - now
                behind += relay_size(name) != now
        except (RuntimeError, OSError, requests.RequestException) as e:
            failed += 1
            print(f"  [{i}/{len(todo)}] {name}: {e}", flush=True)
        if i % 10 == 0 or i == len(todo):
            print(f"  [{i}/{len(todo)}] {saved / 1e9:.2f} GB gone, {failed} failed", flush=True)
        if i < len(todo):
            time.sleep(max(0, PACE_S - (time.monotonic() - began)))
    print(f"{done} swapped, {failed} failed; the relay gave another size for {behind} of them")
    size = sum(os.path.getsize(os.path.join(ORIGINALS, n)) for n in kept())
    print(f"The originals: {ORIGINALS}, {len(kept())} recordings, {size / 1e9:.2f} GB")
    return 2 if failed else 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(main(sys.argv[1:]))
