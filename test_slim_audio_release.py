"""tools/slim-audio-release.py and _mp3_tag.py: the picture goes, the sound stays, and a recording is never lost (12-22).

A stub of the release's API holds the assets; nothing here talks to GitHub.
"""
import hashlib
import importlib.util
import os
import shutil
import subprocess
import tempfile
import types
import unittest

_spec = importlib.util.spec_from_file_location(
    "slim_audio_release", os.path.join(os.path.dirname(os.path.abspath(__file__)), "tools", "slim-audio-release.py"))
s = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(s)
tag = s._mp3_tag

SOUND = bytes([0xFF, 0xFB, 0x90, 0x00]) + b"sound" * 200


def tagged(n, sound=SOUND):
    """`sound` behind an ID3v2 tag of n bytes and its ten-byte header."""
    size = bytes([(n >> 21) & 0x7F, (n >> 14) & 0x7F, (n >> 7) & 0x7F, n & 0x7F])
    return b"ID3\x03\x00\x00" + size + b"p" * n + sound


class Tag(unittest.TestCase):
    def test_the_tag_goes_and_the_sound_is_byte_for_byte_the_same(self):
        self.assertEqual(tag.tag_bytes(tagged(4_345_637)), 4_345_647)
        self.assertEqual(tag.without_tag(tagged(4_345_637)), SOUND)

    def test_a_small_tag_no_tag_and_an_unclear_file_stay_as_they_are(self):
        self.assertIsNone(tag.without_tag(tagged(300)))
        self.assertIsNone(tag.without_tag(SOUND))
        self.assertIsNone(tag.without_tag(tagged(70_000, b"\0\0\0\0" + SOUND)), "no frame right after the tag")
        self.assertIsNone(tag.without_tag(tagged(70_000, b"")))
        self.assertEqual(tag.tag_bytes(b"ID3"), 0)


class Release(unittest.TestCase):
    """The API as one dict: id -> [name, bytes]. `die` stops the run before its nth write, or after it."""

    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        self.held = {"1": ["a.mp3", tagged(80_000)], "2": ["b.mp3", tagged(90_000)], "3": ["c.mp3", tagged(200)]}
        self.next, self.die, self.writes, self.log, self.said = 10, None, 0, [], []
        self.broken = lambda name, body: body      # what the public address gives for `name`
        self.patch(s, "ORIGINALS", os.path.join(self.d, "originals"))
        self.patch(s.mar, "release_id", lambda: "7")
        self.patch(s, "api", self.api)
        self.patch(s, "head_tag", lambda n: tag.tag_bytes(self.named(n)))
        self.patch(s.requests, "get", self.get)
        self.patch(s.requests, "head", lambda u, **k: types.SimpleNamespace(
            status_code=200, headers={"Content-Length": str(len(self.named(u.rsplit("/", 1)[1])))}))
        self.patch(s.time, "sleep", lambda t: None)
        self.patch(s, "print", lambda *a, **k: self.said.append(" ".join(map(str, a))))

    def patch(self, mod, name, val):
        had, old = hasattr(mod, name), getattr(mod, name, None)
        setattr(mod, name, val)
        self.addCleanup(lambda: setattr(mod, name, old) if had else delattr(mod, name))

    def named(self, name):
        return next(b for n, b in self.held.values() if n == name)

    def names(self):
        return sorted(n for n, _b in self.held.values())

    def get(self, u, **k):
        name = u.rsplit("/", 1)[1]
        self.log.append("read " + name)
        if name not in self.names():
            return types.SimpleNamespace(content=b"", status_code=404, raise_for_status=self.fail)
        return types.SimpleNamespace(content=self.broken(name, self.named(name)), status_code=200, raise_for_status=lambda: None)

    def api(self, *a, waits=()):
        verb = a[a.index("--method") + 1] if "--method" in a else "GET"
        if verb != "GET":
            self.writes += 1
            if self.die == (self.writes, "before"):
                raise KeyboardInterrupt
        out = self.answer(verb, a)
        if verb != "GET" and self.die == (self.writes, "after"):
            raise KeyboardInterrupt
        return out

    def answer(self, verb, a):
        if verb == "GET":
            return "\n".join("\t".join([i, n, str(len(b)), "uploaded", "sha256:" + hashlib.sha256(b).hexdigest()])
                             for i, (n, b) in self.held.items())
        if verb == "POST":
            name = a[4].split("?name=")[1]
            self.assertNotIn(name, self.names(), "GitHub refuses a name that is taken")
            with open(a[-1], "rb") as f:
                body = f.read()
            self.next += 1
            self.held[str(self.next)] = [name, body]
            return s.json.dumps({"id": str(self.next), "state": "uploaded", "size": len(body),
                                 "digest": "sha256:" + hashlib.sha256(body).hexdigest()})
        aid = a[2].rsplit("/", 1)[1]
        if verb == "DELETE":
            self.log.append("delete " + self.held.pop(aid)[0])
            return ""
        name = a[4].split("=")[1]
        self.assertNotIn(name, self.names())
        self.log.append(f"rename {self.held[aid][0]} {name}")
        self.held[aid][0] = name
        return ""

    def test_the_pictures_go_the_names_stay_and_a_second_run_finds_nothing(self):
        self.assertEqual(s.main([]), 0)
        self.assertEqual(self.names(), ["a.mp3", "b.mp3", "c.mp3"])
        self.assertEqual([self.named("a.mp3"), self.named("b.mp3")], [SOUND, SOUND])
        self.assertEqual(self.named("c.mp3"), tagged(200))
        writes = self.writes
        self.assertEqual(s.main([]), 0)
        self.assertEqual(self.writes, writes)

    def test_the_old_one_goes_only_when_the_new_one_was_read_back_under_its_name(self):
        self.held = {"1": ["a.mp3", tagged(80_000)]}
        s.main([])
        self.assertEqual(self.log, ["read a.mp3", "rename a.mp3 orig-a.mp3", "rename slim-a.mp3 a.mp3", "read a.mp3", "delete orig-a.mp3"])

    def test_it_says_where_the_originals_are_and_how_big(self):
        s.main([])
        self.assertIn(f"The originals: {s.ORIGINALS}, 2 recordings, 0.00 GB", self.said)
        self.assertEqual(sorted(os.listdir(s.ORIGINALS)), ["a.mp3", "b.mp3"])

    def test_a_dry_run_changes_nothing(self):
        before = dict(self.held)
        self.assertEqual(s.main(["--dry"]), 0)
        self.assertEqual(self.held, before)

    def test_a_run_that_dies_anywhere_leaves_the_old_one_on_github_and_is_finished_by_the_next(self):
        for write in (1, 2, 3, 4):
            for when in ("before", "after"):
                with self.subTest(write=write, when=when):
                    self.held = {"1": ["a.mp3", tagged(80_000)]}
                    self.writes, self.die = 0, (write, when)
                    with self.assertRaises(KeyboardInterrupt):
                        s.main([])
                    if (write, when) != (4, "after"):      # the last write is the old one going
                        self.assertIn(tagged(80_000), [b for _n, b in self.held.values()])
                    self.die = None
                    self.assertEqual(s.main([]), 0)
                    self.assertEqual(list(self.held.values()), [["a.mp3", SOUND]])

    def test_one_that_does_not_read_back_has_its_old_name_again(self):
        self.broken = lambda name, body: body[:-1] if body == SOUND else body
        before = dict(self.held)
        self.assertEqual(s.main([]), 2)
        self.assertEqual(self.held, before)

    def test_a_dead_run_whose_new_one_does_not_read_back_gets_the_old_one_again(self):
        self.held = {"1": ["orig-a.mp3", tagged(80_000)], "2": ["a.mp3", SOUND]}
        self.broken = lambda name, body: b"" if body == SOUND else body
        self.assertEqual(s.put_right(s.assets("7")).keys(), {"a.mp3"})
        self.assertEqual(self.held, {"1": ["a.mp3", tagged(80_000)]})

    def test_what_github_holds_is_checked_before_the_old_one_goes(self):
        real = self.api

        def short(*a, **k):
            out = real(*a, **k)
            if "POST" in a:
                return s.json.dumps({**s.json.loads(out), "size": 5})
            return out
        self.patch(s, "api", short)
        self.assertEqual(s.main(["--limit", "1"]), 2)
        self.assertEqual(self.named("a.mp3"), tagged(80_000))
        self.assertEqual(self.names(), ["a.mp3", "b.mp3", "c.mp3"])

    def test_put_back_brings_every_original_back(self):
        s.main([])
        self.assertEqual(s.main(["--put-back"]), 0)
        self.assertEqual([self.named("a.mp3"), self.named("b.mp3")], [tagged(80_000), tagged(90_000)])
        self.assertEqual(self.names(), ["a.mp3", "b.mp3", "c.mp3"])


class Mirror(unittest.TestCase):
    def test_a_new_upload_leaves_its_picture_behind(self):
        with tempfile.TemporaryDirectory() as d:
            sent = []

            def run(args, **k):
                with open(args[-1], "rb") as f:
                    sent.append(f.read())
                return subprocess.CompletedProcess(args, 0, "", "")
            old, s.mar.subprocess.run = s.mar.subprocess.run, run
            try:
                for name, body in (("a.mp3", tagged(80_000)), ("b.mp3", tagged(200))):
                    path = os.path.join(d, name)
                    with open(path, "wb") as f:
                        f.write(body)
                    s.mar.upload_asset("7", path, name)
                    with open(path, "rb") as f:
                        self.assertEqual(f.read(), body, "the staged file is Drive's own")
            finally:
                s.mar.subprocess.run = old
            self.assertEqual(sent, [SOUND, tagged(200)])
            self.assertEqual(sorted(os.listdir(d)), ["a.mp3", "b.mp3"])


if __name__ == "__main__":
    unittest.main()
