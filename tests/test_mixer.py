"""Run with python tests/test_mixer.py PATH_TO_SHARED_LIBRARY."""
import ctypes as c
import sys
import unittest
from pathlib import Path

dll = c.CDLL(str(Path(sys.argv.pop(1)).resolve()))
pointer = c.c_void_p
samples = c.POINTER(c.c_float)


def bind(name, result, *args):
    fn = getattr(dll, name)
    fn.restype, fn.argtypes = result, args
    return fn


create = bind("mixer_create", pointer, c.c_uint)
destroy = bind("mixer_destroy", None, pointer)
load = bind("deck_load", c.c_bool, pointer, c.c_uint, samples, c.c_uint, c.c_uint)
transport = bind("deck_transport", c.c_bool, pointer, c.c_uint, c.c_bool, c.c_double)
loop = bind("deck_loop", c.c_bool, pointer, c.c_uint, c.c_uint, c.c_uint)
mix = bind("deck_mix", c.c_bool, pointer, c.c_uint, c.c_float, c.c_float, c.c_bool)
seek = bind("deck_seek", c.c_bool, pointer, c.c_uint, c.c_double)
cross = bind("mixer_crossfade", c.c_bool, pointer, c.c_float, c.c_bool)
render = bind("mixer_render", None, pointer, samples, c.c_uint)


class MixerTests(unittest.TestCase):
    def setUp(self):
        self.m = create(48000)
        self.addCleanup(destroy, self.m)
        self.audio = (c.c_float * 8)(.25, -.25, .5, -.5, .75, -.75, 1, -1)

    def start(self, deck, rate=48000):
        self.assertTrue(load(self.m, deck, self.audio, 4, rate))
        self.assertTrue(transport(self.m, deck, True, 1))

    def frames(self, count):
        out = (c.c_float * (4 * count))()
        render(self.m, out, count)
        return list(out)

    def test_headphones_before_channel_and_crossfader(self):
        self.start(98)
        mix(self.m, 98, 2, 0, True)
        cross(self.m, 1, True)
        self.assertEqual(self.frames(1), [0, 0, .5, -.5])

    def test_reverse_loop_crosses_callback_boundary(self):
        self.start(0)
        self.assertTrue(loop(self.m, 0, 1, 3))
        transport(self.m, 0, True, -1)
        self.assertEqual(self.frames(1)[0], .5)
        self.assertEqual(self.frames(3)[::4], [.75, .5, .75])

    def test_sample_rates_pause_seek_and_eof(self):
        self.start(0, 24000)
        self.assertEqual(self.frames(2)[::4], [.25, .375])
        transport(self.m, 0, False, 1)
        self.assertEqual(self.frames(1), [0]*4)
        self.assertTrue(seek(self.m, 0, 3))
        transport(self.m, 0, True, 2)
        self.assertEqual(self.frames(2)[::4], [1, 0])

    def test_sum_ceiling_and_invalid_inputs(self):
        for deck in range(99):
            self.start(deck)
        self.assertEqual(self.frames(1), [1, -1, 0, 0])
        self.assertFalse(loop(self.m, 0, 2, 1))
        self.assertFalse(seek(self.m, 0, float("nan")))
        self.assertFalse(load(self.m, 99, self.audio, 4, 48000))


if __name__ == "__main__":
    unittest.main()
