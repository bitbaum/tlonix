"""python3 -m unittest discover music/test: the app's server against a stand-in for the website."""
import http.server
import json
import os
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "shell"))
import music_server  # noqa: E402

SONG = bytes(range(256)) * 2048  # 512 KiB


class Site(http.server.BaseHTTPRequestHandler):
    asked, cut = [], set()

    def log_message(self, *a):
        pass

    def do_GET(self):
        Site.asked.append(self.path)
        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(SONG)))
        self.end_headers()
        body = SONG[:1000] if self.path in Site.cut else SONG
        for i in range(0, len(body), 65536):
            self.wfile.write(body[i:i + 65536])
            time.sleep(0.02)


class MusicServer(unittest.TestCase):
    def setUp(self):
        Site.asked.clear()
        Site.cut.clear()
        self.site = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
        threading.Thread(target=self.site.serve_forever, daemon=True).start()
        self.dir = tempfile.TemporaryDirectory()
        ui, self.store = os.path.join(self.dir.name, "ui"), os.path.join(self.dir.name, "store")
        os.makedirs(os.path.join(ui, "data"))
        with open(os.path.join(ui, "data", "music.json"), "w") as f:
            json.dump({"tracks": [{"id": "moro"}, {"id": "aria"}]}, f)
        with open(os.path.join(ui, "music.html"), "w") as f:
            f.write("<p>app")
        with open(os.path.join(self.dir.name, "secret"), "w") as f:
            f.write("no")
        port = music_server.serve(ui, self.store, 0, f"http://127.0.0.1:{self.site.server_address[1]}")
        self.url = f"http://127.0.0.1:{port}"

    def tearDown(self):
        self.site.shutdown()
        self.site.server_close()
        self.dir.cleanup()

    def get(self, path, **headers):
        with urllib.request.urlopen(urllib.request.Request(self.url + path, headers=headers), timeout=10) as r:
            return r.status, r.headers, r.read()

    def code(self, path, **headers):
        try:
            return self.get(path, **headers)[0]
        except urllib.error.HTTPError as e:
            return e.code

    def test_the_page_and_nothing_outside_it(self):
        self.assertEqual(self.get("/music.html")[2], b"<p>app")
        self.assertEqual(self.get("/")[2], b"<p>app")
        self.assertEqual(self.code("/../secret"), 404)
        self.assertEqual(self.code("/%2e%2e/secret"), 404)

    def test_a_recording_is_fetched_once_and_kept(self):
        self.assertEqual(self.get("/audio/moro.mp3")[2], SONG)
        self.site.shutdown()  # the network goes away
        status, headers, body = self.get("/audio/moro.mp3", Range="bytes=100-199")
        self.assertEqual((status, body), (206, SONG[100:200]))
        self.assertEqual(headers["Content-Range"], f"bytes 100-199/{len(SONG)}")
        self.assertEqual(self.get("/de/audio/moro.mp3", Range="bytes=-10")[2], SONG[-10:])
        self.assertEqual(self.code("/audio/moro.mp3", Range=f"bytes={len(SONG)}-"), 416)
        self.assertEqual(Site.asked, ["/audio/moro.mp3"])

    def test_two_ask_while_it_arrives(self):
        got = []
        both = [threading.Thread(target=lambda h=h: got.append(self.get("/audio/aria.mp3", **h)[2])) for h in ({}, {"Range": "bytes=500000-"})]
        [t.start() for t in both]
        [t.join() for t in both]
        self.assertEqual(sorted(map(len, got)), [len(SONG) - 500000, len(SONG)])
        self.assertEqual(len(Site.asked), 1)

    def test_only_what_the_catalogue_names(self):
        self.assertEqual(self.code("/audio/other.mp3"), 404)
        self.assertEqual(Site.asked, [])

    def test_a_cut_recording_is_not_kept_and_is_asked_for_again(self):
        Site.cut.add("/audio/moro.mp3")
        with self.assertRaises(Exception):
            self.get("/audio/moro.mp3")
        time.sleep(0.2)
        self.assertEqual(os.listdir(self.store), [])
        Site.cut.clear()
        self.assertEqual(self.get("/audio/moro.mp3")[2], SONG)


if __name__ == "__main__":
    unittest.main()
