"""_mp3_tag - the ID3v2 tag in front of an MP3, measured and left off.

The letter recordings came with the volume's artwork inside the tag: 4.35 MB in 829 of the 882 files on audio-v1
(measured 2026-12-22). A browser and ExoPlayer read the whole tag before the first frame, so a letter did not speak
until all of it had come: 28 s at 1.5 Mbit/s against 0.3 s without it. The app names what it plays itself and never
read the tag. The whole tag goes, not only the picture: the app tells a copy saved before from a new recording by
"saved bytes - its tag = the release's bytes" (offline-audio-web.js _tagBytes, OfflineAudioStore.kt tagBytes).

Stdlib only: mirror-audio-release.py runs unattended.
"""

HEADER = 10
#: A tag of names and no picture is a few hundred bytes: nothing a listener waits for, left as it is.
MIN_TAG = 64 * 1024


def tag_bytes(head):
    """The length of the ID3v2 tag `head` (its first ten bytes or more) begins with; 0 for none."""
    if len(head) < HEADER or head[:3] != b"ID3":
        return 0
    size = 0
    for b in head[6:10]:
        size = (size << 7) | (b & 0x7F)
    return HEADER + size


def without_tag(data):
    """`data` from its first frame on, or None when there is nothing worth leaving off, or when no frame follows
    the tag at once (a second tag, padding outside it): such a file stays as it came."""
    n = tag_bytes(data)
    if n < MIN_TAG:
        return None
    if len(data) < n + 2 or data[n] != 0xFF or (data[n + 1] & 0xE0) != 0xE0:
        return None
    return data[n:]
