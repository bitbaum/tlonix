#!/usr/bin/env python3
"""Run the installer's job without the installer's window.

    run-job.py <the job's folder> <answers.json>

The folder is the "nixos" module inside the built installer; the answers are
what the installer's pages would have collected (answers.nix). Exits 0 when
the job says it is done, 1 with the job's own message when it fails.
"""

import importlib.util
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)

import libcalamares  # noqa: E402  (the stand-in beside this file)


def main():
    if len(sys.argv) != 3:
        print(__doc__, file=sys.stderr)
        return 2
    folder, answers = sys.argv[1], sys.argv[2]
    libcalamares.globalstorage.load(answers)

    spec = importlib.util.spec_from_file_location("job", os.path.join(folder, "main.py"))
    job = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(job)

    print("[job] {}".format(job.pretty_name()), file=sys.stderr, flush=True)
    result = job.run()
    if result is None:
        print("[job] done", file=sys.stderr, flush=True)
        return 0
    title, message = result
    print("[job] FAILED: {}\n{}".format(title, message), file=sys.stderr, flush=True)
    return 1


if __name__ == "__main__":
    sys.exit(main())
