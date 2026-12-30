"""tlonix-steady, tried without a computer that struggles.

  python3 test_steady.py tlonix-steady.py
"""

import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import unittest

PROGRAM = sys.argv.pop(1)
CALM = {"cpu": 0.0, "memory": 0.0, "io": 0.0}
BUSY = {"cpu": 80.0, "memory": 0.0, "io": 5.0}


class Clocks:
    """Ten seconds pass at each look; `jumps` moves the clock on the wall only."""

    def __init__(self, jumps):
        self.now, self.wall, self.jumps, self.looks = 100.0, 1_800_000_000.0, jumps, 0

    def sleep(self, seconds):
        self.now += seconds
        self.wall += seconds + self.jumps.get(self.looks, 0)
        self.looks += 1

    def monotonic(self):
        return self.now

    def time(self):
        return self.wall

    strftime = localtime = staticmethod(lambda *_: "")


class Steady(unittest.TestCase):
    def setUp(self):
        self.home = pathlib.Path(tempfile.mkdtemp())
        os.environ["TLONIX_STEADY"] = str(self.home)
        spec = importlib.util.spec_from_file_location("steady", PROGRAM)
        self.steady = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.steady)
        self.steady.units = lambda: {"x": ("app-x.service", 0, 0)}
        self.steady.busiest = lambda *_: [{"name": "app-x.service", "cores": 3.0, "mb": 10}]
        self.steady.button_pressed = lambda *_: False

    def run_through(self, waits, jumps=None, boot="one"):
        """The recorder, looking once for each of `waits`; then the power goes."""
        looks = iter(waits)
        self.steady.time = Clocks(jumps or {})
        self.steady.desktop_waits = lambda: next(looks)
        read = self.steady.read
        self.steady.read = lambda path: boot if "boot_id" in str(path) else read(path)
        with self.assertRaises(StopIteration):
            self.steady.record()
        self.steady.read = read

    def reports(self):
        return list(self.steady.reports()) if (self.home / "reports").exists() else []

    def test_a_slow_spell_is_noted_with_its_length(self):
        self.run_through([BUSY] * 13 + [CALM])
        (report,) = self.reports()
        self.assertEqual((report["kind"], report["cause"], report["seconds"]), ("slow", "processor", 120))
        self.assertEqual(report["busiest"], ["app-x.service"])

    def test_a_hiccup_is_not(self):
        self.run_through([BUSY] * 3 + [CALM])
        self.assertEqual(self.reports(), [])

    def test_a_night_asleep_is_not_a_night_of_waiting(self):
        self.run_through([BUSY] * 4 + [CALM], jumps={2: 8 * 3600})
        self.assertEqual(self.reports(), [])

    def test_a_stop_in_the_middle_of_it_is_told_with_the_cause(self):
        self.run_through([CALM] * 7 + [BUSY] * 4)
        self.run_through([CALM], boot="two")
        (report,) = self.reports()
        self.assertEqual((report["kind"], report["cause"], report["busiest"]), ("stopped", "processor", ["app-x.service"]))
        self.assertGreater(report["back"], 0)

    def test_a_stop_long_after_it_is_not_blamed_on_it(self):
        self.run_through([BUSY] * 3 + [CALM] * 30)
        self.run_through([CALM], boot="two")
        (report,) = self.reports()
        self.assertEqual((report["cause"], report["busiest"]), ("unknown", []))

    def test_a_full_disk_costs_a_line_and_not_the_recorder(self):
        write, self.full = self.steady.to_disk, 3

        def to_disk(path, text, mode):
            if mode == "a" and self.full:
                self.full -= 1
                raise OSError(28, "No space left on device")
            write(path, text, mode)

        self.steady.to_disk = to_disk
        self.run_through([BUSY] * 6)
        self.assertEqual(len((self.home / "notes").read_text().splitlines()), 3)
        self.assertEqual((self.home / "running").read_text(), "one")

    def test_a_report_that_was_cut_short_does_not_hide_the_others(self):
        self.steady.write_report("slow", 5, [], seconds=70)
        (self.home / "reports" / "9-stopped.json").write_text("")
        self.assertEqual([r["at"] for r in self.reports()], [5])
        self.assertEqual([p.name for p in (self.home / "reports").glob("*.new")], [])
        self.assertEqual(json.loads((self.home / "reports" / "5-slow.json").read_text())["seconds"], 70)


if __name__ == "__main__":
    unittest.main()
