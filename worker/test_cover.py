"""Offline tests with generated tones. No real voice data, network or GPU needed."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

import cover_render as audio
import cover_tools
import recording_check


class TestCover(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.project = self.root / "local-tracks" / "demo"
        self.project.mkdir(parents=True)
        (self.project / "project.json").write_text('{"bpm":120}')
        t = np.arange(audio.SR * 9) / audio.SR
        sf.write(self.project / "dry.wav", 0.14 * np.sin(2 * np.pi * 300 * t), audio.SR)
        sf.write(self.project / "backing.wav", 0.1 * np.sin(2 * np.pi * 80 * t), audio.SR)

    def test_catalog(self):
        self.assertEqual(cover_tools.methods("RVC 长音频")["workflows"][0]["id"], "voice-cover")
        with self.assertRaises(ValueError):
            cover_tools.methods(method_id="unknown")

    def test_voice_recording_gates(self):
        library = Mock()
        library.profile.return_value = self.root
        library.inspect_profile.return_value = dict(prepared=False, model=False, resume=False)
        folder = self.root / "data" / "recordings"
        folder.mkdir(parents=True)
        with self.assertRaises(ValueError):
            recording_check.check_recordings(library, "test")
        sf.write(folder / "silent.wav", np.zeros(24000 * 10), 24000)
        sr = 24000
        t = np.arange(60 * sr) / sr
        sf.write(folder / "test.wav", 0.16 * np.sin(2 * np.pi * 180 * t), sr)
        result = recording_check.check_recordings(library, "test")
        self.assertEqual(result["usable"], 12)
        self.assertEqual(result["quiet"], 2)
        self.assertTrue(result["enough_clips"])
        self.assertNotIn(str(folder), json.dumps(result))

    def test_inspect(self):
        with self.assertRaises(ValueError):
            audio.inspect(self.root, "../demo")
        extras = self.project / "backings"
        extras.mkdir()
        sf.write(extras / "short.wav", np.zeros(4 * audio.SR), audio.SR)
        report = audio.inspect(self.root, "demo")
        self.assertEqual(report["invalid_backings"], ["short"])
        self.assertEqual(report["backings"], ["original"])

    def test_splice(self):
        n = 73 * audio.SR + 1
        guide = np.linspace(0, 1, n, dtype=np.float32)
        dest = np.zeros_like(guide)
        previous = 0
        for start, end in audio.segments(n):
            self.assertLessEqual(end - start, 70 * audio.SR)
            if previous:
                self.assertEqual(previous - start, 3 * audio.SR)
            audio.splice(dest, guide[start:end], guide, start, end, previous)
            previous = end
        np.testing.assert_allclose(dest, guide, atol=1e-6)

    def test_render_preview(self):
        home = self.root / "profiles" / "demo"
        library = Mock(ROOT=self.root)
        library.inspect_music_runtime.return_value = {"runnable": True}
        library.profile.return_value = home
        library.create_private.side_effect = lambda p: p.mkdir(parents=True, exist_ok=True)

        def fake_worker(job, timeout, voice, take):
            folder = home / "takes" / take
            x, rate = sf.read(folder / "guide.wav")
            self.assertEqual(rate, 16000)
            for mode in audio.MODES:
                sf.write(folder / (mode + "-vocal.wav"), resample_poly(x, 5, 2), 40000)
            return {"last": {"status": "done"}}

        result = audio.render(library, fake_worker, "demo", "demo", "preview", None, None)
        data = json.loads(Path(result["report"]).read_text("utf8"))
        self.assertEqual(data["frames"], 8 * audio.SR)
        self.assertEqual(len(data["versions"]), 2)
        self.assertNotIn("/*REPORT*/", Path(result["player"]).read_text("utf8"))
        self.assertTrue(all(v["truePeak"] < 0 for v in data["versions"]))
        self.assertFalse(any((home / "takes").iterdir()))
