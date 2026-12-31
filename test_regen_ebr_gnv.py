"""A fetched Bible source lands in the cache ready to read (tools/regen-ebr-gnv.py).

Rotherham's module is served gzipped; a fresh cache must hold the SQLite file itself, not the .gz bytes: sqlite refused
those (2026-12-25).
"""
import gzip
import importlib.util
import os
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('regen_ebr_gnv', os.path.join(HERE, 'tools', 'regen-ebr-gnv.py'))
regen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(regen)


class Served:
    def __init__(self, body):
        self.body = body

    def read(self):
        return self.body


class SourceFetch(unittest.TestCase):
    def fetch(self, name, body):
        with tempfile.TemporaryDirectory() as cache:
            with mock.patch.object(regen.urllib.request, 'urlopen', return_value=Served(body)) as urlopen:
                path = regen.source(cache, name)
                regen.source(cache, name)   # the second time it is there already
            urlopen.assert_called_once()
            with open(path, 'rb') as f:
                return f.read()

    def test_a_gzipped_module_is_unpacked_into_the_cache(self):
        plain = b'SQLite format 3\x00' + b'ebr verses'
        self.assertEqual(self.fetch('ebr.bbl.mybible', gzip.compress(plain)), plain)

    def test_a_zip_is_kept_as_it_came(self):
        body = b'PK\x03\x04' + b'usfm zip'
        self.assertEqual(self.fetch('enggnv_usfm.zip', body), body)


if __name__ == '__main__':
    unittest.main()
