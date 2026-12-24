// The session bus, held open for the life of the service: a call costs a few
// milliseconds instead of a process, and a held connection is what keeps a
// "do not disturb" inhibition alive (Plasma lifts it when its owner leaves).

import dbus from "dbus-next";

const { Message, MessageType, Variant } = dbus;

/** A notice of Virgil's: said under his name, and kept among the notices. */
export const asVirgil = () => ({ "desktop-entry": new Variant("s", "tlonix-guide") });

let session = null;
let system = null;

// A bus that goes away (or was never there) is an error for the calls that
// need it, never a crash of the service; the next call connects again.
function watch(bus, forget) {
  bus.on("error", (e) => {
    console.error(`[guide] D-Bus: ${e.message}`);
    forget();
  });
  return bus;
}

export function sessionBus() {
  session ??= watch(dbus.sessionBus(), () => (session = null));
  return session;
}

export function systemBus() {
  system ??= watch(dbus.systemBus(), () => (system = null));
  return system;
}

// A call that does not answer in time is an error, never a hang: a busy
// Plasma shell must not freeze the guide (or a slider) with it.
export async function call(dest, path, iface, member, signature = "", body = [], bus = sessionBus(), timeout = 10000) {
  let timer;
  const reply = await Promise.race([
    bus.call(new Message({ destination: dest, path, interface: iface, member, signature, body })),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${dest} did not answer ${member} in ${timeout / 1000} s`)), timeout);
    }),
  ]).finally(() => clearTimeout(timer));
  if (reply.type === MessageType.ERROR) throw new Error(`${member}: ${reply.errorName} ${reply.body?.[0] ?? ""}`);
  return reply.body;
}

/** Hear a signal of the session bus (or of the one given), from whoever sends it and whenever they start. */
export async function hearSignal(iface, member, fn, bus = sessionBus()) {
  bus.on("message", (m) => m.type === MessageType.SIGNAL && m.interface === iface && m.member === member && fn(...m.body));
  await call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "AddMatch", "s", [`type='signal',interface='${iface}',member='${member}'`], bus);
}

export function signal(path, iface, member, signature = "", body = []) {
  sessionBus().send(new Message({ type: MessageType.SIGNAL, path, interface: iface, member, signature, body }));
}

export async function getProp(dest, path, iface, prop, bus) {
  const [v] = await call(dest, path, "org.freedesktop.DBus.Properties", "Get", "ss", [iface, prop], bus);
  return v instanceof Variant ? v.value : v;
}

export async function setProp(dest, path, iface, prop, sig, value, bus) {
  await call(dest, path, "org.freedesktop.DBus.Properties", "Set", "ssv", [iface, prop, new Variant(sig, value)], bus);
}

export function close() {
  session?.disconnect();
  system?.disconnect();
  session = system = null;
}
