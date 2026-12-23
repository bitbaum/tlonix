"""A touchpad that is not there (the kernel's uinput), and fingers on it.

Reads lines "<fingers> <up|down|left|right>" from /run/swipe and makes that
swipe, about 45 mm in a third of a second, as a hand would.
"""
import os
import time
from evdev import AbsInfo, UInput, ecodes as e

W, H, RES = 4000, 2400, 40  # 100 x 60 mm


def axis(top, res=0):
    return AbsInfo(value=0, min=0, max=top, fuzz=0, flat=0, resolution=res)


tools = {1: e.BTN_TOOL_FINGER, 2: e.BTN_TOOL_DOUBLETAP, 3: e.BTN_TOOL_TRIPLETAP, 4: e.BTN_TOOL_QUADTAP}
pad = UInput({
    e.EV_KEY: [e.BTN_LEFT, e.BTN_TOUCH, *tools.values()],
    e.EV_ABS: [
        (e.ABS_X, axis(W, RES)), (e.ABS_Y, axis(H, RES)),
        (e.ABS_MT_SLOT, axis(4)), (e.ABS_MT_TRACKING_ID, axis(65535)),
        (e.ABS_MT_POSITION_X, axis(W, RES)), (e.ABS_MT_POSITION_Y, axis(H, RES)),
    ],
}, name="Tlonix test touchpad", input_props=[e.INPUT_PROP_POINTER, e.INPUT_PROP_BUTTONPAD])


def swipe(n, way):
    dx, dy = {"up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0)}[way]
    at = [(W // 2 + (i - (n - 1) / 2) * 700, H // 2) for i in range(n)]
    steps = 24
    for s in range(steps + 1):
        d = (s / steps - 0.5) * 1800
        for i, (x, y) in enumerate(at):
            px, py = int(x + dx * d), int(y + dy * d)
            pad.write(e.EV_ABS, e.ABS_MT_SLOT, i)
            if s == 0:
                pad.write(e.EV_ABS, e.ABS_MT_TRACKING_ID, 100 + i)
            pad.write(e.EV_ABS, e.ABS_MT_POSITION_X, px)
            pad.write(e.EV_ABS, e.ABS_MT_POSITION_Y, py)
            if i == 0:
                pad.write(e.EV_ABS, e.ABS_X, px)
                pad.write(e.EV_ABS, e.ABS_Y, py)
        if s == 0:
            pad.write(e.EV_KEY, e.BTN_TOUCH, 1)
            pad.write(e.EV_KEY, tools[n], 1)
        pad.syn()
        time.sleep(0.2 if s == 0 else 0.014)
    for i in range(n):
        pad.write(e.EV_ABS, e.ABS_MT_SLOT, i)
        pad.write(e.EV_ABS, e.ABS_MT_TRACKING_ID, -1)
    pad.write(e.EV_KEY, tools[n], 0)
    pad.write(e.EV_KEY, e.BTN_TOUCH, 0)
    pad.syn()


PIPE = "/run/swipe"
if os.path.exists(PIPE):
    os.unlink(PIPE)
os.mkfifo(PIPE)
while True:
    with open(PIPE) as lines:
        for line in lines:
            fingers, direction = line.split()
            swipe(int(fingers), direction)
