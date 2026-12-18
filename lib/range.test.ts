import { describe, expect, it } from "vitest";
import { unsatisfiableRange } from "./range";

describe("unsatisfiableRange", () => {
  it("is false for anything a file this long can serve", () => {
    for (const header of [
      "bytes=0-99",
      "bytes=0-",
      "bytes=999-",
      "bytes=-1",
      "bytes=500-5000",
      "BYTES=0-0",
    ]) {
      expect(unsatisfiableRange(header, 1000), header).toBe(false);
    }
  });
  it("is true when every part starts at or past the end", () => {
    for (const header of [
      "bytes=1000-",
      "bytes=1010-",
      "bytes=5000-6000",
      "bytes=-0",
      "bytes=1000-, 2000-",
    ]) {
      expect(unsatisfiableRange(header, 1000), header).toBe(true);
    }
  });
  it("is false when one of several parts can be served", () => {
    expect(unsatisfiableRange("bytes=5000-, 0-10", 1000)).toBe(false);
  });
  it("leaves what is not a byte range, or makes no sense, to the file server", () => {
    for (const header of [
      null,
      "",
      "items=0-5",
      "bytes=",
      "bytes=a-b",
      "bytes=10-5",
      "bytes=-",
      "bytes=1 000-",
    ]) {
      expect(unsatisfiableRange(header, 1000), String(header)).toBe(false);
    }
  });
  it("can serve nothing of an empty file", () => {
    expect(unsatisfiableRange("bytes=0-", 0)).toBe(true);
    expect(unsatisfiableRange("bytes=-5", 0)).toBe(true);
  });
});
