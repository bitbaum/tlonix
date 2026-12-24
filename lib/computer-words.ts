import type { Computer } from "@/lib/computer-store";

/**
 * What the You screen says about a computer, in words. Made on the server
 * from one moment ("now"), so the page and the browser never disagree about
 * how long ago something was.
 */
export interface ComputerLine {
  id: string;
  name: string;
  /** "Tlonix 26.11", or "" before its first report. */
  version: string;
  /** How its last update went, in a sentence. */
  state: string;
  /** current | ready | failed | silent: for the sign beside the name. */
  mood: "current" | "ready" | "failed" | "silent";
  /** "Heard from 2 hours ago." */
  heard: string;
}

const STEPS: Array<[number, string]> = [
  [60, "minute"],
  [24, "hour"],
  [30, "day"],
  [12, "month"],
  [Infinity, "year"],
];

/** "3 hours ago", "a day ago", "just now". Never a date in the future. */
export function ago(iso: string, now: Date): string {
  let amount = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (amount < 1) return "just now";
  for (const [size, unit] of STEPS) {
    if (amount < size)
      return amount === 1
        ? `${unit === "hour" ? "an" : "a"} ${unit} ago`
        : `${amount} ${unit}s ago`;
    amount = Math.floor(amount / size);
  }
  return "long ago";
}

/** A computer reports every hour while it runs; after a month of silence it is said plainly. */
const QUIET_DAYS = 30;

export function computerLine(computer: Computer, now: Date): ComputerLine {
  const { id, name, report, seenAt, linkedAt } = computer;
  if (!report || !seenAt) {
    return {
      id,
      name,
      version: "",
      state: "It has not said anything yet. It reports within the hour while it is on.",
      mood: "silent",
      heard: `Linked ${ago(linkedAt, now)}.`,
    };
  }
  const since = report.updatedAt ? `, since ${ago(report.updatedAt, now)}` : "";
  const state =
    report.update === "failed"
      ? "Its last update did not build. It keeps running the system it has."
      : report.update === "ready"
        ? "An update is built and waits for a restart."
        : `Up to date${since}.`;
  const quiet = now.getTime() - Date.parse(seenAt) > QUIET_DAYS * 86_400_000;
  return {
    id,
    name,
    version: `Tlonix ${report.version}`,
    state: quiet ? "Not heard from in over a month; this is how it was then." : state,
    mood: quiet ? "silent" : report.update,
    heard: `Heard from ${ago(seenAt, now)}.`,
  };
}
