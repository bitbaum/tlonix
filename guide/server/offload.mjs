// Live capacity awareness and cross-device offloading for Tlonix OS.
// When this computer is running low on memory, disk, or CPU headroom, Virgil
// looks at the person's other online computers and always-on Hetzner servers
// (from Loki's `loki_machines`) and suggests moving heavy work to the healthiest
// available machine in their possession. Pure: reads nothing, changes nothing.

const GB = 1e9;

function formatGb(bytes) {
  const gb = bytes / GB;
  return gb >= 10 ? `${Math.round(gb)} GB` : `${gb.toFixed(1)} GB`;
}

/** Detect whether this Tlonix computer is currently tight on capacity. */
export function localPressure(c, load = null) {
  if (!c) return null;
  if (c.disk && c.disk.total > 0) {
    const used = 1 - c.disk.free / c.disk.total;
    if (used >= 0.9 || c.disk.free < 10 * GB) {
      return {
        kind: "disk",
        severity: used >= 0.95 || c.disk.free < 5 * GB ? "bad" : "warn",
        detail: `disk ${Math.round(used * 100)}% full (${formatGb(c.disk.free)} free)`,
      };
    }
  }
  if (c.memory && c.memory.total > 0) {
    const freeShare = c.memory.free / c.memory.total;
    if (c.memory.free < 2 * GB || (c.memory.total >= 4 * GB && freeShare < 0.12)) {
      return {
        kind: "memory",
        severity: c.memory.free < 1 * GB ? "bad" : "warn",
        detail: `memory tight (${formatGb(c.memory.free)} free of ${formatGb(c.memory.total)})`,
      };
    }
  }
  if (load && Number.isFinite(load.load1) && Number.isFinite(load.cpus) && load.cpus > 0) {
    const ratio = load.load1 / load.cpus;
    if (ratio >= 1.5) {
      return {
        kind: "load",
        severity: ratio >= 2.25 ? "bad" : "warn",
        detail: `processor load ${load.load1.toFixed(1)} on ${load.cpus} cores`,
      };
    }
  }
  return null;
}

/** Pick the healthiest online peer device (always-on Hetzner server, other
 *  laptop, or Loki Cloud) that is NOT itself under capacity pressure. */
export function pickPeerTarget(devices, thisHost = "") {
  const self = String(thisHost || "").trim().toLowerCase();
  const peers = (Array.isArray(devices) ? devices : []).filter((d) => {
    if (!d || !d.online) return false;
    if (self && String(d.name || "").trim().toLowerCase() === self) return false;
    if (d.offload) return false; // peer is itself tight on capacity
    return true;
  });
  if (!peers.length) return null;
  const score = (d) => {
    let s = 0;
    if (d.kind === "server") s += 50; // always-on Hetzner / owned server
    else if (d.kind === "laptop") s += 35;
    else s += 25; // Loki Cloud
    if (d.alwaysOn) s += 15;
    if (Number.isFinite(d.memFreeGb)) s += Math.min(30, Math.round(d.memFreeGb * 2));
    const readyCount = Array.isArray(d.tools) ? d.tools.filter((t) => t.ready).length : 0;
    if (readyCount > 0) s += 20;
    return s;
  };
  peers.sort((a, b) => score(b) - score(a));
  return peers[0];
}

function peerReason(d) {
  const parts = [];
  if (Number.isFinite(d.memFreeGb)) parts.push(`${d.memFreeGb} GB free`);
  if (d.kind === "server") parts.push("always-on server");
  else if (d.kind === "cloud") parts.push("always on");
  const ready = Array.isArray(d.tools) ? d.tools.filter((t) => t.ready).map((t) => t.label) : [];
  if (ready.length) parts.push(`${ready.slice(0, 2).join(", ")} ready`);
  return parts.join(" · ") || "online and ready";
}

/**
 * Given this computer's health + Loki's known devices, return an actionable
 * offload suggestion when this computer is running low on capacity, or null.
 */
export function offloadSuggestion(localHealth, devices, { hostname = "", load = null } = {}) {
  const pressure = localPressure(localHealth, load);
  if (!pressure) return null;
  const target = pickPeerTarget(devices, hostname);
  if (!target) return null;
  const why = peerReason(target);
  return {
    id: `offload:${pressure.kind}:${target.id}`,
    pressure,
    target,
    title: `This computer is tight on ${pressure.kind === "load" ? "processor" : pressure.kind}`,
    body: `${pressure.detail}. Move work to ${target.name} (${why}).`,
    offer: {
      id: `offload:${pressure.kind}:${target.id}`,
      text: `This computer is tight (${pressure.detail}). ${target.name} (${why}) can take some of your work.`,
      ask: `This computer is tight (${pressure.detail}). Help me move active work to ${target.name}.`,
    },
  };
}
