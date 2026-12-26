"""Music keyboards and DJ controllers, for Klangy's window.

Qt's web engine gives a page no MIDI. Linux hands what is played on a plugged-in
instrument to every program that asks (the ALSA sequencer, /dev/snd/seq), so the
app's own server listens there and passes it on as it comes: GET /midi in
music_server.py. One that is plugged in later is heard too. Nothing is ever sent
to an instrument.
"""
import fcntl
import os
import select
import struct

EVENT = 28  # bytes of one event (struct snd_seq_event, linux/sound/asequencer.h)
NOTE_ON, NOTE_OFF, PRESS, CONTROL, PROGRAM, TOUCH, BEND = 6, 7, 8, 10, 11, 12, 13
GONE, PORT_NEW, PORT_GONE = 61, 63, 64
READ, WRITE, SUBS_READ, SUBS_WRITE, NO_EXPORT = 1, 2, 32, 64, 128
MIDI, APPLICATION = 2, 1 << 20
SYSTEM, THROUGH = 0, 14  # the sequencer's own clients: what is new, and a loop from one program to another


def call(way, number, size):
    """The number of an ioctl of the sequencer; way: 1 it reads from us, 2 it answers, 3 both."""
    return way << 30 | size << 16 | ord("S") << 8 | number


def text(raw):
    return bytes(raw).split(b"\0")[0].decode(errors="replace").strip()


def message(kind, data):
    """An event as the bytes a cable would carry, or None for what no instrument says."""
    if kind in (NOTE_ON, NOTE_OFF, PRESS):
        channel, note, much = data[0], data[1], data[2]
        return {NOTE_ON: 0x90, NOTE_OFF: 0x80, PRESS: 0xA0}[kind] | channel & 15, note & 127, much & 127
    if kind in (CONTROL, PROGRAM, TOUCH, BEND):
        channel, which, value = struct.unpack("=B3xIi", data)
        if kind == CONTROL:
            return 0xB0 | channel & 15, which & 127, value & 127
        if kind == BEND:
            value += 8192
            return 0xE0 | channel & 15, value & 127, value >> 7 & 127
        return (0xC0 if kind == PROGRAM else 0xD0) | channel & 15, value & 127, 0
    return None


def events(raw):
    """(kind, (client, port) it comes from, its data) for each event in what was read."""
    at = 0
    while at + EVENT <= len(raw):
        kind, flags = raw[at], raw[at + 1]
        data = raw[at + 16:at + EVENT]
        yield kind, (raw[at + 12], raw[at + 13]), data
        at += EVENT
        if flags & 0x0C == 0x04:  # one of any length (a manufacturer's own message): its bytes follow, in steps of an event
            at += -(-(struct.unpack_from("=I", data)[0] & 0x3FFFFFFF) // EVENT) * EVENT


class Keys:
    """What is plugged in, and what is played on it. Raises OSError where there is no sequencer."""

    def __init__(self, path="/dev/snd/seq", through=False):
        self.skip = {SYSTEM} if through else {SYSTEM, THROUGH}
        self.names = {}  # (client, port) → what it is called
        self.fd = os.open(path, os.O_RDWR | os.O_NONBLOCK | os.O_CLOEXEC)
        try:
            self.me = struct.unpack("=i", self.ask(call(2, 0x01, 4), bytearray(4)))[0]
            port = bytearray(168)
            struct.pack_into("=BB64s2xII", port, 0, self.me, 0, b"Klangy", WRITE | SUBS_WRITE, MIDI | APPLICATION)
            self.port = self.ask(call(3, 0x20, 168), port)[1]
            self.hear((SYSTEM, 1))  # announces what comes and goes
            self.look()
        except OSError:
            self.close()
            raise

    def ask(self, number, room):
        fcntl.ioctl(self.fd, number, room)
        return room

    def hear(self, port):
        self.ask(call(1, 0x30, 80), bytearray(struct.pack("=4B", *port, self.me, self.port)) + bytearray(76))

    def look(self):
        """Every instrument that is there now."""
        client = bytearray(188)
        struct.pack_into("=i", client, 0, -1)
        found = {}
        while self.next(call(3, 0x51, 188), client):
            number = struct.unpack_from("=i", client)[0]
            if number in self.skip or number == self.me:
                continue
            port, of = bytearray(168), {}
            port[0:2] = bytes((number, 255))
            while self.next(call(3, 0x52, 168), port):
                can = struct.unpack_from("=I", port, 68)[0]
                if can & (READ | SUBS_READ) == READ | SUBS_READ and not can & NO_EXPORT:
                    of[number, port[1]] = text(port[2:66])
            name = text(client[8:72])
            found.update({p: name if len(of) == 1 else f"{name}, {own}" for p, own in of.items()})
        for port in list(found):
            if port not in self.names:
                try:
                    self.hear(port)
                except OSError:  # it went while we looked, or gives itself to one program only
                    del found[port]
        self.names = found

    def next(self, number, room):
        try:
            self.ask(number, room)
            return True
        except OSError:
            return False

    def read(self, wait=None):
        """What was played since the last time, [(name, (status, a, b))]; and whether something was plugged in or out."""
        heard, changed = [], False
        if select.select([self.fd], [], [], wait)[0]:
            try:
                raw = os.read(self.fd, EVENT * 256)
            except OSError:  # it came faster than we read (ENOSPC): what was lost is lost, what comes next is heard
                raw = b""
            for kind, port, data in events(raw):
                if kind in (GONE, PORT_NEW, PORT_GONE):
                    changed = True
                elif port in self.names and (m := message(kind, data)):
                    heard.append((self.names[port], m))
        if changed:
            before = dict(self.names)
            self.look()
            changed = self.names != before
        return heard, changed

    def close(self):
        os.close(self.fd)
