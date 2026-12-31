"""python3 music/test/test_world_player.py <the player's files>: what the World's player chooses, and what it finds on the disk."""
import importlib.util
import json
import os
import sys
import tempfile
import unittest

SHELL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "shell")
sys.path.insert(0, SHELL)
spec = importlib.util.spec_from_file_location("world_player", os.path.join(SHELL, "world-player.py"))
wp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wp)
import music_server  # noqa: E402

UI = sys.argv.pop(1) if len(sys.argv) > 1 else None
TRACKS = [
    {"id": "aria", "mood": "Morning"}, {"id": "beat", "mood": "Night", "genres": ["Techno"]}, {"id": "song", "mood": "Night", "vocals": True},
    {"id": "deep", "mood": "Deep"}, {"id": "moon", "mood": "Night", "genres": ["Piano"]},
]


class Choice(unittest.TestCase):
    def test_the_worlds_list_comes_first_then_any_then_the_moods(self):
        lists = {"any": {"night": ["deep"], "day": ["aria"]}, "worlds": {"lake": {"night": ["gone", "moon", "deep"]}}}
        self.assertEqual(wp.order_for(TRACKS, lists, "lake", "night"), ["moon", "deep"])
        self.assertEqual(wp.order_for(TRACKS, lists, "lake", "day"), ["aria"])
        self.assertEqual(wp.order_for(TRACKS, lists, "new-world", "night"), ["deep"])
        self.assertEqual(wp.order_for(TRACKS, {}, "lake", "night"), ["moon", "deep"], "no techno and no singing by chance")

    def test_nothing_comes_again_before_the_others_had_their_turn(self):
        heard = []
        for _ in range(6):
            heard.append(wp.choose(["a", "b", "c"], heard))
        self.assertEqual(heard, ["a", "b", "c", "a", "b", "c"])

    def test_without_a_network_only_what_is_here(self):
        self.assertEqual(wp.choose(["a", "b"], [], {"b"}), "b")
        self.assertEqual(wp.choose(["a", "b"], ["b"], {"b"}), "b")
        self.assertIsNone(wp.choose(["a"], [], set()))

    def test_without_a_network_next_is_another_piece_while_there_is_one(self):
        every = ["a", "b", "c"]
        self.assertEqual(wp.without_a_network(["a", "b"], every, ["c"], {"b", "c"}), "b", "what suits comes first")
        self.assertEqual(wp.without_a_network(["a", "b"], every, ["c", "b"], {"b", "c"}), "c", "nothing else that suits is here")
        self.assertEqual(wp.without_a_network(["a"], every, ["b"], {"b"}), "b", "it is the only one here")
        self.assertIsNone(wp.without_a_network(["a"], every, [], set()))

    def test_every_hour_has_a_part_of_the_day(self):
        self.assertEqual([wp.part_of_day(h) for h in (0, 5, 6, 11, 12, 17, 18, 21, 22, 23)], ["night"] * 2 + ["morning"] * 2 + ["day"] * 2 + ["evening"] * 2 + ["night"] * 2)

    @unittest.skipUnless(UI, "needs the player's files")
    def test_the_real_catalogue_has_music_for_every_hour(self):
        with open(os.path.join(UI, "data", "music.json"), encoding="utf-8") as f:
            tracks = json.load(f)["tracks"]
        lists = wp.read(os.path.join(UI, "data", "by-hour.json"), {})
        for world in ["", *lists.get("worlds", {})]:
            for part in wp.MOODS:
                self.assertGreater(len(wp.order_for(tracks, lists, world, part)), 5, f"{world} {part}")


class Disk(unittest.TestCase):
    def test_the_world_is_read_from_the_wallpapers_settings(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "rc")
            self.assertEqual(wp.shown_world(f), "")
            with open(f, "w") as w:
                w.write("[Containments][1][General]\nShown=wrong\n\n[Containments][1][Wallpaper][com.tlonix.sky][General]\nLearnt=a:1\nShown=lake\nWorld=today\n\n[Containments][2]\nplugin=x\n")
            self.assertEqual(wp.shown_world(f), "lake")

    def test_a_half_recording_stays_while_the_program_that_fetches_it_runs(self):
        with tempfile.TemporaryDirectory() as d:
            os.makedirs(os.path.join(d, "ui", "data"))
            with open(os.path.join(d, "ui", "data", "music.json"), "w") as f:
                json.dump({"tracks": []}, f)
            store = os.path.join(d, "store")
            os.makedirs(store)
            for name in (f"a.mp3.{os.getppid()}.part", "b.mp3.999999999.part", "c.mp3.part"):
                open(os.path.join(store, name), "w").close()
            music_server.Music(os.path.join(d, "ui"), store)
            self.assertEqual(os.listdir(store), [f"a.mp3.{os.getppid()}.part"])


if __name__ == "__main__":
    unittest.main()
