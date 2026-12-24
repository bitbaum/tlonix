import type { Computer } from "@/lib/computer-store";
import type { UpdateState } from "@/lib/computers";
import { LISTENING_MS, type WishKind } from "@/lib/wishes";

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
  /** For the sign beside the name: gold is as it should be. */
  mood: UpdateState | "silent";
  /** "Heard from 2 hours ago." */
  heard: string;
  /** What may be asked of it from here; empty until its owner allowed it there. */
  allows: WishKind[];
  /** It listens now, so a wish arrives at once. */
  listening: boolean;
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

/** A computer reports every hour while somebody is logged in; after a month of silence it is said plainly. */
const QUIET_DAYS = 30;

export function computerLine(computer: Computer, now: Date): ComputerLine {
  const { id, name, report, seenAt, linkedAt, allows, listeningAt } = computer;
  const steer = {
    allows,
    listening: Boolean(listeningAt && now.getTime() - Date.parse(listeningAt) <= LISTENING_MS),
  };
  if (!report || !seenAt) {
    return {
      id,
      name,
      version: "",
      state:
        "It has not said anything yet. It does so within the hour while you are logged in there.",
      mood: "silent",
      heard: `Linked ${ago(linkedAt, now)}.`,
      ...steer,
    };
  }
  const changed = report.updatedAt ? ` Its version was put in ${ago(report.updatedAt, now)}.` : "";
  const state = {
    current: `Up to date.${changed}`,
    ready: "An update is built and waits for a restart.",
    waiting:
      "Its updates wait: for power, for a connection that is not a phone's, or for their first look.",
    failed:
      "Its last update did not go through. It keeps running the version it has, and tries again by itself.",
    off: "It does not update by itself: that is switched off there.",
  }[report.update];
  const quiet = now.getTime() - Date.parse(seenAt) > QUIET_DAYS * 86_400_000;
  return {
    id,
    name,
    version: `Tlonix ${report.version}`,
    state: quiet ? "Not heard from in over a month; this is how it was then." : state,
    mood: quiet ? "silent" : report.update,
    heard: `Heard from ${ago(seenAt, now)}.`,
    ...steer,
  };
}
