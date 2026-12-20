"""What Calamares gives a job, without Calamares.

The installer's job (the "nixos" module, a Python file) asks Calamares for
the answers the person gave and tells it how far it is. This stands in for
Calamares so that the same job, the very file the installer runs, can be run
by a test with the answers read from a file instead of typed into a window.

Only what that job uses is here.
"""

import json
import os
import subprocess
import sys


class _GlobalStorage:
    """The answers: Calamares calls this the global storage."""

    def __init__(self):
        self._values = {}

    def load(self, path):
        with open(path, "r") as f:
            self._values = json.load(f)

    def value(self, key):
        return self._values.get(key)

    def contains(self, key):
        return key in self._values

    def insert(self, key, value):
        self._values[key] = value


class _Job:
    """Progress, as the job reports it, goes to the log."""

    def __init__(self):
        self.configuration = {}
        self._last = -1.0

    def setprogress(self, fraction):
        if fraction - self._last >= 0.05 or fraction >= 1.0:
            self._last = fraction
            print("[progress] {:.0%}".format(fraction), file=sys.stderr, flush=True)


class _Utils:
    def debug(self, message):
        print("[debug] {}".format(message), file=sys.stderr, flush=True)

    def warning(self, message):
        print("[warning] {}".format(message), file=sys.stderr, flush=True)

    def error(self, message):
        print("[error] {}".format(message), file=sys.stderr, flush=True)

    def gettext_path(self):
        return os.path.join(os.path.dirname(__file__), "no-translations")

    def gettext_languages(self):
        return ["en"]

    def host_env_process_output(self, command, callback=None, stdin=None, timeout=0):
        """Run a command on the running system, optionally feeding it text."""
        done = subprocess.run(
            command,
            input=None if stdin is None else stdin.encode("utf-8"),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            timeout=timeout or None,
        )
        output = done.stdout.decode("utf-8", errors="replace")
        if callback is not None:
            for line in output.splitlines():
                callback(line)
        if done.returncode != 0:
            raise subprocess.CalledProcessError(done.returncode, command, output=done.stdout)
        return done.returncode


globalstorage = _GlobalStorage()
job = _Job()
utils = _Utils()
