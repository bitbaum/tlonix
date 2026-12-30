import { describe, expect, it } from "vitest";
import type { Computer } from "@/lib/computer-store";
import { ago, computerLine } from "./computer-words";

const NOW = new Date("2026-12-24T12:00:00Z");
const before = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const laptop = (over: Partial<Computer> = {}): Computer => ({
  id: "c1",
  name: "Laptop",
  linkedAt: before(60 * 24 * 3),
  seenAt: before(20),
  allows: [],
  listeningAt: null,
  report: {
    version: "26.11",
    update: "current",
    updatedAt: before(60 * 5),
  },
  ...over,
});

describe("how long ago", () => {
  it("is said the way a person says it", () => {
    expect(ago(before(0), NOW)).toBe("just now");
    expect(ago(before(1), NOW)).toBe("a minute ago");
    expect(ago(before(59), NOW)).toBe("59 minutes ago");
    expect(ago(before(60), NOW)).toBe("an hour ago");
    expect(ago(before(60 * 23), NOW)).toBe("23 hours ago");
    expect(ago(before(60 * 24), NOW)).toBe("a day ago");
    expect(ago(before(60 * 24 * 45), NOW)).toBe("a month ago");
    expect(ago(before(60 * 24 * 800), NOW)).toBe("2 years ago");
    // A clock that runs ahead is not "in the future".
    expect(ago(before(-30), NOW)).toBe("just now");
  });
});

describe("what is said about a computer", () => {
  it("says the version and that it is up to date, and since when", () => {
    expect(computerLine(laptop(), NOW)).toMatchObject({
      version: "Tlonix 26.11",
      state: "Up to date. Its version was put in 5 hours ago.",
      mood: "current",
      heard: "Heard from 20 minutes ago.",
    });
  });
  it("says an update waits, or that one failed, and never claims more", () => {
    const report = laptop().report;
    if (!report) throw new Error("the sample has a report");
    expect(computerLine(laptop({ report: { ...report, update: "ready" } }), NOW).state).toBe(
      "An update is built and waits for a restart.",
    );
    const failed = computerLine(laptop({ report: { ...report, update: "failed" } }), NOW);
    expect(failed.mood).toBe("failed");
    expect(failed.state).toContain("did not go through");
    for (const update of ["waiting", "off"] as const) {
      const line = computerLine(laptop({ report: { ...report, update } }), NOW);
      expect(line.mood).toBe(update);
      expect(line.state).not.toContain("Up to date");
    }
  });
  it("does not call a computer up to date that has been silent for a month", () => {
    const quiet = computerLine(laptop({ seenAt: before(60 * 24 * 40) }), NOW);
    expect(quiet.mood).toBe("silent");
    expect(quiet.state).not.toContain("Up to date");
  });
  it("says so when a computer has not reported yet", () => {
    const fresh = computerLine(laptop({ report: null, seenAt: null, linkedAt: before(2) }), NOW);
    expect(fresh).toMatchObject({ version: "", mood: "silent", heard: "Linked 2 minutes ago." });
  });
});
