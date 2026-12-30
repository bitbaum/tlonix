"""Virgil's ears: one speech model, kept in memory, on a pipe.

    ears.py hear KIND DIR THREADS     a line with a byte count, then that many
                                      bytes of 16 kHz mono s16le; answers one
                                      JSON line: {"text": ...} or {"error": ...}
    ears.py unpack ARCHIVE DIR FILE…  take these files, and nothing else, out
                                      of a model's archive

A pipe and no port: nothing else on the computer or its network can reach it.
"""

import json
import os
import shutil
import sys
import tarfile


def unpack(archive, folder, names):
    wanted = set(names)
    with tarfile.open(archive) as tar:
        for member in tar:
            name = os.path.basename(member.name)
            if member.isfile() and name in wanted:
                with open(os.path.join(folder, name), "wb") as out:
                    shutil.copyfileobj(tar.extractfile(member), out)
                wanted.discard(name)
            if not wanted:
                return
    sys.exit(f"not in the archive: {', '.join(sorted(wanted))}")


def recogniser(kind, folder, threads):
    import sherpa_onnx

    at = lambda name: os.path.join(folder, name)
    if kind == "nemo_ctc":
        return sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
            model=at("model.int8.onnx"), tokens=at("tokens.txt"), num_threads=threads
        )
    if kind == "nemo_transducer":
        return sherpa_onnx.OfflineRecognizer.from_transducer(
            encoder=at("encoder.int8.onnx"),
            decoder=at("decoder.int8.onnx"),
            joiner=at("joiner.int8.onnx"),
            tokens=at("tokens.txt"),
            num_threads=threads,
            model_type="nemo_transducer",
        )
    sys.exit(f"unknown kind of model: {kind}")


def hear(kind, folder, threads):
    import numpy

    model = recogniser(kind, folder, threads)
    say = lambda what: print(json.dumps(what), flush=True)
    say({"ready": True})
    while line := sys.stdin.buffer.readline():
        sound = sys.stdin.buffer.read(int(line))
        try:
            stream = model.create_stream()
            stream.accept_waveform(16000, numpy.frombuffer(sound, dtype="<i2").astype(numpy.float32) / 32768)
            model.decode_stream(stream)
            say({"text": stream.result.text.strip()})
        except Exception as e:  # one bad take is not the end of the next
            say({"error": str(e)})


if __name__ == "__main__":
    if sys.argv[1] == "unpack":
        unpack(sys.argv[2], sys.argv[3], sys.argv[4:])
    else:
        hear(sys.argv[2], sys.argv[3], int(sys.argv[4]))
