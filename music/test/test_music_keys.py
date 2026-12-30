"""python3 -m unittest discover music/test: what a keyboard says, read from the bytes the sequencer hands out."""
import os
import struct
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "shell"))
import music_keys as k  # noqa: E402


def event(kind, data, client=20, port=0, flags=0):
    return struct.pack("=BBBBQ4B", kind, flags, 0, 253, 0, client, port, 128, 0) + data.ljust(12, b"\0")


def note(channel, key, much):
    return struct.pack("=4BI", channel, key, much, 0, 0)


def control(channel, which, value):
    return struct.pack("=B3xIi", channel, which, value)


class MusicKeys(unittest.TestCase):
    def said(self, raw):
        return [k.message(kind, data) for kind, _, data in k.events(raw)]

    def test_events_become_what_a_cable_carries(self):
        raw = event(k.NOTE_ON, note(2, 60, 101)) + event(k.NOTE_OFF, note(2, 60, 0)) + event(k.CONTROL, control(0, 7, 99))
        self.assertEqual(self.said(raw), [(0x92, 60, 101), (0x82, 60, 0), (0xB0, 7, 99)])
        bend = b"".join(event(k.BEND, control(1, 0, v)) for v in (-8192, 0, 8191))
        self.assertEqual(self.said(bend), [(0xE1, 0, 0), (0xE1, 0, 64), (0xE1, 127, 127)])

    def test_who_played_and_what_is_skipped(self):
        long = event(130, struct.pack("=IQ", 30, 0), flags=4) + bytes(56)  # a manufacturer's own message of 30 bytes
        raw = event(k.NOTE_ON, note(0, 40, 1)) + long + event(k.NOTE_ON, note(0, 41, 1), client=24, port=1)
        self.assertEqual([(kind, port) for kind, port, _ in k.events(raw)], [(k.NOTE_ON, (20, 0)), (130, (20, 0)), (k.NOTE_ON, (24, 1))])
        self.assertEqual(self.said(raw), [(0x90, 40, 1), None, (0x90, 41, 1)])

    def test_no_sequencer_is_said_at_once(self):
        with self.assertRaises(OSError):
            k.Keys("/dev/null")
        with self.assertRaises(OSError):
            k.Keys("/nowhere")


if __name__ == "__main__":
    unittest.main()
