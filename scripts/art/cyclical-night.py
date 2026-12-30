#!/usr/bin/env python3
"""The music of the World "The cyclical night": an original piece, made of arithmetic.

    python3 scripts/art/cyclical-night.py OUT.wav        needs numpy, nothing else

No sample, recording, preset, MIDI file or model is used: every sound below is a sum of sines or
filtered noise from a fixed seed, so the same script gives the same piece. The chords, the melody and
the beat were written for this file.

It is a loop without a seam. Time is a circle here: every note, echo, room tail and tape wobble that
runs past the end is written on into the beginning (indices are taken modulo the length, filters and
the room are circular convolutions, and every slow oscillator completes whole turns). Play the WAV
end to start and nothing clicks.

Then, for site/audio (the loudness of the site's other recordings, no fades: they would cut the loop):

    ffmpeg -i OUT.wav -af volume=<gain to -20 LUFS>dB -codec:a libmp3lame -q:a 3 -map_metadata -1 \
        site/audio/tlonix-the-cyclical-night.mp3
"""
import sys
import wave

import numpy as np

SR = 44100
BPM, BARS = 72.0, 56                      # 56 bars of four: seven rounds of eight bars
BEAT = 60.0 / BPM
N = int(round(BARS * 4 * BEAT * SR))
LEN = N / SR
A4 = 440.0 * 2 ** (-34 / 1200)            # a tape machine that runs a third of a semitone slow
rng = np.random.default_rng(1940)
T = np.arange(N) / SR
FREQ = np.fft.rfftfreq(N, 1 / SR)


def hz(note):
    return A4 * 2 ** ((note - 69) / 12)


def at(bar, beat=0.0):
    return int(round((bar * 4 + beat) * BEAT * SR))


def put(track, start, sound, gain=1.0, pan=0.0):
    """Write a sound onto the circle."""
    start %= N
    fits = min(len(sound), N - start)
    for side, share in enumerate((np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4))):
        track[side, start : start + fits] += sound[:fits] * gain * share
        track[side, : len(sound) - fits] += sound[fits:] * gain * share


def tone(track, low=None, high=None, slope=2):
    """A gentle circular filter: keep what lies between low and high."""
    k = np.ones_like(FREQ)
    if high:
        k /= np.sqrt(1 + (FREQ / high) ** (2 * slope))
    if low:
        k *= (FREQ / low) ** slope / np.sqrt(1 + (FREQ / low) ** (2 * slope))
    return np.fft.irfft(np.fft.rfft(track, axis=-1) * k, N, axis=-1)


def swell(seconds, attack, release):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    up = np.clip(t / attack, 0, 1)
    down = np.clip((seconds - t) / release, 0, 1)
    return (np.sin(up * np.pi / 2) ** 2) * (np.sin(down * np.pi / 2) ** 2)


# ---- the harmony: eight bars, four chords of two bars, always over the edge of the next -------------
CHORDS = [
    (39, [58, 62, 65, 67, 72]),          # E flat, with the sixth's colour on top
    (36, [58, 62, 63, 67, 70]),          # C minor seven, nine
    (44, [56, 60, 62, 67, 72]),          # A flat, and the raised fourth that never settles
    (41, [56, 60, 63, 68, 70]),          # F minor, its eleventh held over
]
# how much of each part is heard in each of the seven rounds
PAD = [0.85, 1.0, 1.0, 1.0, 0.9, 1.0, 0.85]
BASS = [0.0, 0.8, 1.0, 1.0, 0.55, 1.0, 0.35]
BELL = [0.35, 0.6, 1.0, 0.8, 1.0, 0.9, 0.4]
BEATS = [0.0, 0.0, 0.8, 1.0, 0.0, 0.9, 0.0]
CHOIR = [0.0, 0.0, 0.3, 0.7, 1.0, 0.7, 0.2]

pads, bass, bells, drums, choir = (np.zeros((2, N)) for _ in range(5))

for bar in range(0, BARS, 2):
    turn, step = bar // 8, (bar % 8) // 2
    root, notes = CHORDS[step]
    long = 2 * 4 * BEAT + 2.6
    t = np.arange(int(long * SR)) / SR
    env = swell(long, 1.9, 2.8)
    for i, note in enumerate(notes):
        # three oscillators a few cents apart, each a soft saw of nine partials that opens and closes
        for j, cents in enumerate((-9.0, 1.5, 8.0)):
            f = hz(note) * 2 ** ((cents + rng.normal(0, 1.2)) / 1200)
            open_ = 0.42 + 0.30 * np.sin(np.pi * t / long) ** 2
            s = np.zeros_like(t)
            for h in range(1, 10):
                s += np.sin(2 * np.pi * f * h * t + rng.uniform(0, 2 * np.pi)) / h * open_ ** (h - 1)
            put(pads, at(bar), s * env, 0.040 * PAD[turn], (i - 2) * 0.22 + (j - 1) * 0.3)
        # and far behind it a breath of voices: the same chord an octave up, two formants, slow vibrato
        if CHOIR[turn] and i in (0, 2, 4):
            f = hz(note + 12)
            wob = 2 * np.pi * f * t + 0.9 * np.sin(2 * np.pi * 4.3 * t + i)
            v = np.zeros_like(t)
            for h in range(1, 7):
                form = np.exp(-(((f * h - 620) / 260) ** 2)) + 0.5 * np.exp(-(((f * h - 1150) / 300) ** 2)) + 0.02
                v += form * np.sin(h * wob + rng.uniform(0, 6.28))
            put(choir, at(bar), v * env, 0.036 * CHOIR[turn], (i - 2) * 0.35)
    if BASS[turn]:
        for beat, length, up in ((0.0, 3.4, 0), (3.5, 0.9, 0), (4.5, 2.2, 7 if step % 2 else 0)):
            t2 = np.arange(int(length * BEAT * SR)) / SR
            f = hz(root + up if root + up < 47 else root + up - 12)
            s = np.sin(2 * np.pi * f * t2) + 0.30 * np.sin(4 * np.pi * f * t2) + 0.10 * np.sin(6 * np.pi * f * t2)
            put(bass, at(bar, beat), np.tanh(1.3 * s) * swell(length * BEAT, 0.03, 0.35), 0.17 * BASS[turn])

# ---- the melody: a music box remembered wrongly. One phrase, never twice in the same place ------------
PHRASE = [(0.0, 79), (1.5, 74), (2.5, 75), (4.0, 70), (7.0, 72),
          (8.0, 74), (9.5, 70), (11.0, 67), (13.5, 70),
          (16.0, 79), (17.5, 77), (19.0, 74), (20.0, 72), (23.0, 74),
          (24.0, 75), (26.0, 72), (27.5, 68), (30.0, 70)]
for turn in range(BARS // 8):
    for k, (beat, note) in enumerate(PHRASE):
        if rng.random() < 0.26 * (1.3 - BELL[turn]) + 0.08:
            continue                     # a tooth is missing from the comb
        late = rng.normal(0.03, 0.022)
        f = hz(note + (12 if turn in (2, 4) and k % 5 == 0 else 0))
        t = np.arange(int(3.4 * SR)) / SR
        body = np.sin(2 * np.pi * f * t + 0.9 * np.exp(-t * 5.0) * np.sin(2 * np.pi * f * 2.0 * t))
        air = 0.20 * np.sin(2 * np.pi * f * 3.01 * t) * np.exp(-t * 6)
        s = (body + air) * np.exp(-t * 1.75) * np.clip(t / 0.012, 0, 1) * np.clip((3.4 - t) / 0.3, 0, 1)
        put(bells, at(turn * 8, beat + late), s, 0.085 * BELL[turn] * rng.uniform(0.7, 1.0), 0.45 * np.sin(k * 2.1 + turn))

# ---- the beat: slow, soft, a little drunk; it comes for two rounds and later for one ------------------
def thud():
    t = np.arange(int(0.42 * SR)) / SR
    return np.sin(2 * np.pi * (47 * t + 4.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 9.5) * np.clip(t / 0.004, 0, 1)


def brush(seconds, low, high, decay):
    n = int(seconds * SR)
    x = np.fft.rfft(rng.normal(0, 1, n))
    f = np.fft.rfftfreq(n, 1 / SR)
    x *= np.exp(-((np.log(np.maximum(f, 1) / np.sqrt(low * high)) / np.log(high / low) * 1.8) ** 2))
    x = np.fft.irfft(x, n)
    t = np.arange(n) / SR
    return x / np.max(np.abs(x)) * np.exp(-t * decay) * np.clip(t / 0.003, 0, 1)


for bar in range(BARS):
    g = BEATS[bar // 8]
    if not g:
        continue
    g *= min(1.0, 0.45 + 0.2 * (bar % 8)) if BEATS[bar // 8 - 1] == 0 else 1.0
    for beat in (0.0, 2.62) if bar % 2 == 0 else (0.0, 1.62, 2.62):
        put(drums, at(bar, beat + rng.normal(0, 0.008)), thud(), 0.40 * g)
    for beat in (1.0, 3.0):
        put(drums, at(bar, beat + 0.035), brush(0.34, 700, 3200, 15), 0.115 * g, 0.12)
    for eighth in range(8):
        if rng.random() < 0.82:
            swing = 0.09 if eighth % 2 else 0.0
            put(drums, at(bar, eighth / 2 + swing + rng.normal(0, 0.008)), brush(0.09, 4200, 9000, 55),
                0.036 * g * (1.0 if eighth % 2 else 0.6) * rng.uniform(0.6, 1.0), -0.35)
    if bar % 4 == 3:                     # and at the end of a line the brush stutters
        for i in range(6):
            put(drums, at(bar, 3.5 + i / 12), brush(0.07, 1500, 5000, 60), 0.05 * g * (0.4 + i / 10), 0.5 - i * 0.2)

# ---- the room, the echo and the tape -------------------------------------------------------------------
def echo(track, beats, times, back):
    out, hold = np.zeros_like(track), track
    for i in range(times):
        hold = tone(np.roll(hold[::-1], int(beats * BEAT * SR), axis=1), 180, 2600) * back
        out += hold
    return out


room = np.zeros((2, N))
tr = np.arange(int(5.5 * SR)) / SR
room[:, : len(tr)] = rng.normal(0, 1, (2, len(tr))) * np.exp(-tr * 1.25) * np.clip(tr / 0.05, 0, 1)
room = tone(room, 160, 3400)
room /= np.sqrt(np.sum(room**2, axis=1, keepdims=True))


def in_room(track):
    return np.fft.irfft(np.fft.rfft(track, axis=1) * np.fft.rfft(room, axis=1), N, axis=1)


# the pads step back a little each time the low drum falls
duck = np.ones(N)
low = np.abs(tone(drums.mean(0), None, 90))
low = tone(low, None, 3.0, 1)
duck -= 0.35 * np.clip(low / (low.max() + 1e-9), 0, 1)

pads = tone(pads, 110, 1900) * duck
bells = tone(bells, 220, 5200)
bells = bells + echo(bells, 0.75, 5, 0.55)
choir = tone(choir, 250, 2600)
dry = pads + tone(bass, 30, 700) * (0.5 + 0.5 * duck) + 0.8 * bells + 0.7 * choir + tone(drums, 32, 8500)
mix = dry + 0.42 * in_room(pads * 0.6 + bells * 0.9 + choir * 1.4 + 0.22 * tone(drums, 400, 6000))

# wow and flutter: the whole piece is read back at a speed that wavers. Whole turns only, so it closes.
drift = sum(a * np.sin(2 * np.pi * k * T / LEN + p) for a, k, p in
            ((0.0030, 41, 0.3), (0.0016, 97, 1.9), (0.0006, 173, 4.0), (0.00003, 1190, 2.2)))
read = (np.arange(N) + drift * SR) % N
whole = np.floor(read).astype(int)
part = read - whole
mix = mix[:, whole % N] * (1 - part) + mix[:, (whole + 1) % N] * part

# a soft ceiling, a little hiss that breathes, and the top rolled off as an old reel does
mix = np.tanh(mix * 1.15) / 1.15
hiss = tone(rng.normal(0, 1, (2, N)), 900, 6500, 1) * 0.0016 * (1 + 0.3 * np.sin(2 * np.pi * 9 * T / LEN))
mix = tone(mix, 28, 9500, 1) + hiss
mix *= 0.7 / np.max(np.abs(mix))

with wave.open(sys.argv[1], "wb") as out:
    out.setnchannels(2)
    out.setsampwidth(2)
    out.setframerate(SR)
    out.writeframes((mix.T * 32767).round().astype("<i2").tobytes())
print(f"{sys.argv[1]}: {LEN:.1f} s, {BARS} bars at {BPM:g}")
