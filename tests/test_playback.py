"""Exercise the pywebview API against the exact callback used by PortAudio."""
import base64
import ctypes as C
from pathlib import Path
import sys
import threading
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import RecordingFiles


class ManualStream:
    def __init__(self, dll, owner, channels):
        self.dll, self.owner, self.channels = dll, owner, channels
        self.active = False
        self.lock = threading.Lock()
        self.quit = threading.Event()
        self.thread = threading.Thread(target=self.boundaries)

    def boundaries(self):
        while not self.quit.wait(.001):
            with self.lock:
                self.dll.device_callback(None, None, 0, None, 0, self.owner)

    def render(self, n):
        samples = (C.c_float * (n * self.channels))()
        with self.lock:
            self.dll.device_callback(None, samples, n, None, 0, self.owner)
        return list(samples)

    def start(self):
        self.active = True
        self.thread.start()

    def close(self):
        self.quit.set()
        self.thread.join()
        self.active = False


class ManualDevice:
    def devices(self):
        return [dict(id=7, name="Test interface", channels=6)]

    def supports(self, device, channels, rate):
        return rate == 48000

    def open(self, dll, owner, device, channels, rate, block):
        self.stream = ManualStream(dll, owner, channels)
        return self.stream


class PlaybackTest(unittest.TestCase):
    def setUp(self):
        self.backend = ManualDevice()
        self.api = RecordingFiles(self.backend)
        self.addCleanup(self.api._shutdown)
        self.api.audio_open(7, 48000, 256, 2, 0)
        self.cmd = self.api.audio_command
        self.render = self.backend.stream.render

    def load(self, deck, values):
        pcm = bytes((C.c_float * len(values))(*values))
        self.api.audio_chunk(deck, True, base64.b64encode(pcm[:8]))
        self.api.audio_chunk(deck, False, base64.b64encode(pcm[8:]))
        self.api.audio_load(deck, 48000)

    def test_separate_pairs_and_live_cue_change(self):
        self.load(0, [.125, -.25] * 6)
        self.load(1, [.75, .5] * 6)
        self.cmd("mix", 1, 0, 1)
        for deck in (0, 1):
            self.cmd("transport", deck, 1, 1)
        self.assertEqual(self.render(3), [.75, .5, .125, -.25] * 3)
        self.cmd("mix", 1, 0, 0)
        self.assertEqual(self.render(3), [0, 0, .125, -.25] * 3)

    def test_transport_replacement_eof(self):
        self.load(0, [.25, -.25, .5, -.5, .75, -.75])
        self.cmd("transport", 0, 1, 1)
        self.assertEqual(self.render(1), [0, 0, .25, -.25])
        self.cmd("transport", 0, 0, 1)
        self.assertEqual(self.render(4), [0]*16)
        self.assertEqual(self.api.audio_state()[0], [1, False])
        self.cmd("transport", 0, 1, 1)
        self.assertEqual(self.render(1), [0, 0, .5, -.5])
        self.cmd("seek", 0, 0)
        self.assertEqual(self.render(1), [0, 0, .25, -.25])
        self.load(0, [-.5, .25])
        self.assertEqual(self.render(1), [0]*4)
        self.cmd("transport", 0, 1, 1)
        self.assertEqual(self.render(2), [0, 0, -.5, .25, 0, 0, 0, 0])
        self.assertEqual(self.api.audio_state()[0], [0, False])

    def test_device_errors_shutdown(self):
        for config in [(7,48000,256,0,0),(9,48000,256,0,2),(7,44100,256,0,2)]:
            with self.assertRaises(ValueError):
                self.api.audio_open(*config)
        self.backend.stream.active = False
        with self.assertRaises(RuntimeError):
            self.api.audio_state()
        def failed(*args):
            raise OSError("Device busy")
        self.backend.open = failed
        with self.assertRaises(OSError):
            self.api.audio_open(7,48000,256,0,-1)
        self.api._shutdown()
        with self.assertRaises(RuntimeError):
            self.api.audio_open(7,48000,256,0,-1)

    def test_shutdown_during_playback(self):
        self.load(0, [.25, .5] * 100)
        self.cmd("transport", 0, 1, 1)
        stream = self.backend.stream
        self.api._shutdown()
        self.assertFalse(stream.thread.is_alive())
        with self.assertRaises(RuntimeError):
            self.api.audio_state()

    def test_stereo_only_mutes_cue(self):
        self.api.audio_open(7,48000,128,0,-1)
        self.load(1, [.75, .5])
        self.cmd("mix", 1, 0, 1)
        self.cmd("transport", 1, 1, 1)
        self.assertEqual(self.backend.stream.render(1), [0,0])


if __name__ == "__main__":
    unittest.main()
