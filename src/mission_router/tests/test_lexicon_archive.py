"""The English-word input must work from tracked text archives without an install step."""
import base64
import gzip
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from mission_router.lexicon import learning


class EnglishArchiveTest(unittest.TestCase):
    def tearDown(self) -> None:
        learning.english_words.cache_clear()

    def test_text_round_trip_loads_the_original_dictionary_without_a_binary_file(self) -> None:
        encoded = learning.WORDS_PATH.read_bytes()
        transported = json.loads(json.dumps({"content": encoded.decode("utf-8", "replace")}))["content"].encode("utf-8")
        self.assertEqual(transported, encoded)
        original = base64.b64decode(encoded.strip(), validate=True)
        self.assertEqual(hashlib.sha256(original).hexdigest(), "2af26282d9f8c133d455ead24d3f9f1cc15fc365c46dbf16b82f27cd56f8e12c")
        expected = frozenset(gzip.decompress(original).decode("utf-8").split())
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "english-words.txt.gz.base64"
            path.write_bytes(transported)
            self.assertFalse(path.with_suffix("").exists())
            with patch.object(learning, "WORDS_PATH", path):
                learning.english_words.cache_clear()
                self.assertEqual(learning.english_words(), expected)
                self.assertTrue(learning.english("congestion"))
                self.assertFalse(learning.english("hartleyfarmsco"))

    def test_corrupt_encoded_dictionary_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dictionary.base64"
            path.write_bytes(b"corrupted input\n")
            with patch.object(learning, "WORDS_PATH", path):
                learning.english_words.cache_clear()
                with self.assertRaisesRegex(ValueError, "archive integrity check failed"):
                    learning.english_words()

    def test_changed_payload_cannot_bypass_the_original_dictionary_checksum(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dictionary.base64"
            encoded = base64.b64encode(gzip.compress(b"replacement words\n", mtime=0)) + b"\n"
            path.write_bytes(encoded)
            manifest = json.loads(learning.WORDS_MANIFEST_PATH.read_text())
            entry = next(item for item in manifest["files"] if item["path"] == "src/mission_router/lexicon/english-words.txt.gz")
            entry["archiveSha256"] = hashlib.sha256(encoded).hexdigest()
            manifest_path = Path(directory) / "manifest.json"
            manifest_path.write_text(json.dumps(manifest))
            with patch.object(learning, "WORDS_PATH", path), patch.object(learning, "WORDS_MANIFEST_PATH", manifest_path):
                learning.english_words.cache_clear()
                with self.assertRaisesRegex(ValueError, "English dictionary integrity check failed"):
                    learning.english_words()


if __name__ == "__main__":
    unittest.main()
