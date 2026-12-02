from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image

import build_previews


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.images = Path(self.directory.name)
        for folder in ("renders-rt", "renders-stills"):
            (self.images / folder).mkdir()
        self.previews = self.images / "previews"
        patches = patch.multiple(
            build_previews,
            IMAGES=self.images,
            PREVIEWS=self.previews,
            PROJECT_IMAGES=(),
        )
        patches.start()
        self.addCleanup(patches.stop)

    def generate(self):
        with redirect_stdout(StringIO()):
            build_previews.build_previews()

    def test_resize_preserves_originals_and_does_not_upscale(self):
        for name, size, expected in (
            ("landscape.png", (1920, 1080), (960, 540)),
            ("portrait.png", (800, 1600), (480, 960)),
            ("small.png", (320, 200), (320, 200)),
        ):
            with self.subTest(name=name):
                source = self.images / "renders-stills" / name
                Image.new("RGB", size, "#246080").save(source)
                original = source.read_bytes()
                self.generate()
                with Image.open(self.previews / "renders-stills" / (name + ".webp")) as preview:
                    self.assertEqual(preview.size, expected)
                    self.assertEqual(preview.format, "WEBP")
                self.assertEqual(source.read_bytes(), original)

    def test_unchanged_previews_are_not_rewritten(self):
        source = self.images / "renders-rt" / "render.png"
        Image.new("RGB", (1024, 768), "#246080").save(source)
        self.generate()
        preview = self.previews / "renders-rt" / "render.png.webp"
        modified = preview.stat().st_mtime_ns
        self.generate()
        self.assertEqual(preview.stat().st_mtime_ns, modified)


if __name__ == "__main__":
    unittest.main()
