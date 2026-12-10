"""Serialized desktop bridge for the native render owner."""
import base64
import ctypes as C
import math
from pathlib import Path
import sys
from threading import RLock
import time

import sounddevice as sd

RATES = (44100, 48000, 88200, 96000)
BLOCKS = (64, 128, 256, 512, 1024)
OPS = ("load", "transport", "seek", "mix", "loop", "cross", "master")


def library():
    name = "mixer.dll" if sys.platform == "win32" else "libmixer.dylib"
    root = Path(__file__).resolve().parent
    path = root / "native" / name
    dll = C.CDLL(str(path if path.exists() else root / "build/native" / name))
    ptr, uint = C.c_void_p, C.c_uint
    for fn, result, args in (
        ("device_create", ptr, [uint, uint, uint, C.c_int]),
        ("device_destroy", None, [ptr]),
        ("device_submit", None, [ptr, uint, uint, C.c_double, C.c_double, ptr]),
        ("device_pending", uint, [ptr]),
        ("device_blocks", uint, [ptr]),
        ("device_state", C.c_uint64, [ptr, uint]),
        ("device_callback", C.c_int, [ptr, ptr, C.c_ulong, ptr, C.c_ulong, ptr]),
    ):
        getattr(dll, fn).restype = result
        getattr(dll, fn).argtypes = args
    return dll


class PortAudio:
    def devices(self):
        hosts = sd.query_hostapis()
        return [dict(id=i, name=f"{d['name']} ({hosts[d['hostapi']]['name']})",
                     channels=d["max_output_channels"])
                for i, d in enumerate(sd.query_devices()) if d["max_output_channels"] >= 2]

    def supports(self, device, channels, rate):
        try:
            sd.check_output_settings(device=device, channels=channels, dtype="float32", samplerate=rate)
            return True
        except sd.PortAudioError:
            return False

    def open(self, dll, owner, device, channels, rate, block):
        return sd._StreamBase(kind="output", samplerate=rate, blocksize=block, device=device,
                              channels=channels, dtype="float32", latency="low",
                              callback=C.cast(dll.device_callback, C.c_void_p).value,
                              userdata=sd._ffi.cast("void *", owner))


class Playback:
    def __init__(self, backend=None):
        self._backend = backend or PortAudio()
        self._lock = RLock()
        self._owner = self._stream = None
        self._pcm = {}
        self._staging = {}
        self._closed = False

    def audio_devices(self):
        return self._backend.devices()

    def audio_rates(self, device, channels):
        return [rate for rate in RATES if self._backend.supports(device, channels, rate)]

    def audio_open(self, device, rate, block, master, phones):
        with self._lock:
            if self._closed:
                raise RuntimeError("Playback has closed")
            channels = max(master, phones) + 2
            choices = {d["id"]: d["channels"] for d in self.audio_devices()}
            if (device not in choices or channels > choices[device] or block not in BLOCKS
                    or rate not in self.audio_rates(device, channels)):
                raise ValueError("Unavailable output device or format")
            self._dll = library()
            owner = self._dll.device_create(rate, channels, master, phones)
            if not owner:
                raise ValueError("Select distinct stereo output pairs")
            self._stop()
            self._owner = owner
            try:
                self._stream = self._backend.open(self._dll, owner, device, channels, rate, block)
                self._stream.start()
                self._blocks = 0
                self._last_block = time.monotonic()
            except Exception:
                self._stop()
                raise

    def _stop(self):
        if self._stream:
            self._stream.close()
            self._stream = None
        if self._owner:
            self._dll.device_destroy(self._owner)
            self._owner = None
        self._pcm.clear()
        self._staging.clear()

    def audio_close(self):
        with self._lock:
            self._stop()

    def _shutdown(self):
        with self._lock:
            self._closed = True
            self._stop()

    def _active(self):
        try:
            active = self._stream and self._stream.active
        except sd.PortAudioError:
            self._stop()
            raise
        if not active:
            self._stop()
            raise RuntimeError("Output stopped. Open Audio output to reconnect.")

    def _submit(self, op, deck, a, b, pcm=None):
        self._active()
        self._dll.device_submit(self._owner, OPS.index(op), deck, a, b, pcm)
        deadline = time.monotonic() + 2
        while self._dll.device_pending(self._owner):
            if time.monotonic() >= deadline:
                self._stop()
                raise RuntimeError("Output stopped responding. Reopen Audio output.")
            time.sleep(.001)

    def audio_chunk(self, deck, first, data):
        with self._lock:
            self._active()
            if deck not in range(99):
                raise ValueError("Invalid deck")
            if first:
                self._staging[deck] = bytearray()
            self._staging[deck].extend(base64.b64decode(data, validate=True))

    def audio_load(self, deck, rate):
        with self._lock:
            data = self._staging.pop(deck)
            frames, remainder = divmod(len(data), 8)
            if remainder or not 0 < frames < 2**32 or not 8000 <= rate <= 384000:
                raise ValueError("Invalid stereo PCM")
            ptr = C.addressof(C.c_char.from_buffer(data))
            self._submit("load", deck, frames, rate, ptr)
            self._pcm[deck] = (data, frames)

    def audio_command(self, op, deck, a, b=0):
        with self._lock:
            if deck not in range(99) or not all(map(math.isfinite, (a, b))):
                raise ValueError("Invalid deck command")
            frames = self._pcm.get(deck, (None, 0))[1]
            valid = {"mix": 0 <= a <= 1 and b in (0, 1), "master": 0 <= a <= 1,
                     "cross": 0 <= a <= 1, "seek": 0 <= a < frames,
                     "transport": frames and a in (0, 1) and -1 <= b <= 3,
                     "loop": b == 0 or 0 <= a < b <= frames}
            if not valid.get(op):
                raise ValueError(f"Invalid {op} command")
            self._submit(op, deck, a, b)

    def audio_state(self):
        with self._lock:
            self._active()
            blocks = self._dll.device_blocks(self._owner)
            now = time.monotonic()
            if blocks != self._blocks:
                self._blocks, self._last_block = blocks, now
            elif now - self._last_block > 2:
                self._stop()
                raise RuntimeError("Device callbacks stopped. Reopen Audio output.")
            states = {i: self._dll.device_state(self._owner, i) for i in self._pcm}
            return {i: [v >> 1, bool(v & 1)] for i, v in states.items()}
