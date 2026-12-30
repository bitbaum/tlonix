// The one way out of his desktop's box (desk.mjs): the box has no network, only
// a socket file, and here is what listens on it. It speaks SOCKS5, looks names
// up itself, and connects to addresses on the public internet only: never to
// this computer, the home network, or a router's page.

import { lookup as dnsLookup } from "node:dns/promises";
import { rm } from "node:fs/promises";
import { connect as netConnect, createServer, isIP } from "node:net";
import { isPrivateAddress } from "@bitbaum/ai-kit/web";

export const isPublic = (ip) => isIP(ip) > 0 && !isPrivateAddress(ip);

const PORTS = new Set([80, 443]);
const MOST = 200; // at once

/** Reads exactly n bytes, or null at the end. */
async function bytes(s, n) {
  for (;;) {
    const b = s.read(n);
    if (b) return b.length === n ? b : null;
    if (s.readableEnded || s.destroyed) return null;
    await new Promise((r) => {
      const go = () => (["readable", "end", "close", "error"].forEach((e) => s.off(e, go)), r());
      ["readable", "end", "close", "error"].forEach((e) => s.on(e, go));
    });
  }
}

const say = (s, code) => s.write(Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0]));

export class Door {
  constructor({ path, lookup = dnsLookup, connect = netConnect, allow = isPublic, ports = PORTS, log = () => {} }) {
    Object.assign(this, { path, lookup, connect, allow, ports, log });
    this.all = new Set();
  }
  async open() {
    await rm(this.path, { force: true });
    this.server = createServer({ allowHalfOpen: true }, (s) => {
      if (this.all.size >= MOST) return s.destroy();
      this.all.add(s);
      s.on("close", () => this.all.delete(s)).on("error", () => s.destroy());
      s.setTimeout(20_000, () => s.destroy());
      this.serve(s).catch(() => s.destroy());
    });
    await new Promise((ok, no) => this.server.once("error", no).listen(this.path, ok));
  }
  close() {
    this.server?.close();
    for (const s of this.all) s.destroy();
  }

  async serve(s) {
    const hello = await bytes(s, 2);
    if (hello?.[0] !== 5 || !(await bytes(s, hello[1]))) return s.destroy();
    s.write(Buffer.from([5, 0]));
    const q = await bytes(s, 4);
    if (q?.[0] !== 5) return s.destroy();
    const long = q[3] === 1 ? 4 : q[3] === 4 ? 16 : q[3] === 3 ? (await bytes(s, 1))?.[0] : 0;
    const where = long ? await bytes(s, long) : null;
    const port = where ? (await bytes(s, 2))?.readUInt16BE() : null;
    if (!port) return s.destroy();
    if (q[1] !== 1) return (say(s, 7), s.end());
    const host = q[3] === 3 ? where.toString("latin1") : q[3] === 1 ? [...where].join(".") : where.toString("hex").match(/.{4}/g).join(":");
    // The address that was checked is the one that is called: the name is not looked up twice.
    const ips = isIP(host) ? [host] : (await this.lookup(host, { all: true }).catch(() => [])).map((x) => x.address);
    const good = this.ports.has(port) ? ips.filter((ip) => this.allow(ip)) : [];
    if (!good.length) {
      this.log(`his desktop asked for ${host}:${port}, which it does not get`);
      return (say(s, ips.length ? 2 : 4), s.end());
    }
    for (const ip of good.slice(0, 3)) {
      const out = this.connect({ host: ip, port, allowHalfOpen: true });
      const ok = await new Promise((r) => {
        out.setTimeout(8000, () => r(false));
        out.once("connect", () => r(true)).once("error", () => r(false));
      });
      if (!ok) {
        out.destroy();
        continue;
      }
      if (s.destroyed) return out.destroy();
      s.setTimeout(0);
      out.setTimeout(0);
      out.on("error", () => s.destroy()).on("close", () => s.destroy());
      s.on("close", () => out.destroy());
      say(s, 0);
      s.pipe(out);
      out.pipe(s);
      return;
    }
    say(s, 5);
    s.end();
  }
}
