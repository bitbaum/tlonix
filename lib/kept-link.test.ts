import { beforeEach, describe, expect, it, vi } from "vitest";
import { keepFilledIn, readFilledIn, takeFilledIn } from "./kept-link";

const at = (path: string) => new URL(`https://tlonix.com${path}`);

describe("a code on its way through signing in", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
  });

  it("is read from the link page, and from the sign-in page it was sent to", () => {
    const laptop = { code: "BCDF-2345", name: "Laptop" };
    expect(readFilledIn(at("/link#BCDF-2345:Laptop"))).toEqual({ ...laptop, loki: false });
    expect(readFilledIn(at("/link?loki=1#BCDF-2345:Laptop"))).toEqual({ ...laptop, loki: true });
    expect(readFilledIn(at("/sign-in?next=%2Flink%3Floki%3D1#BCDF-2345:Laptop"))).toEqual({
      ...laptop,
      loki: true,
    });
    expect(readFilledIn(at("/sign-in?next=%2Flink#top"))).toBeNull();
  });

  it("is given back once, and not after ten minutes", () => {
    const given = { code: "BCDF-2345", name: "Anna’s laptop", loki: true };
    keepFilledIn(given, 0);
    expect(takeFilledIn(9 * 60_000)).toEqual(given);
    expect(takeFilledIn(9 * 60_000)).toBeNull();
    keepFilledIn(given, 0);
    expect(takeFilledIn(11 * 60_000)).toBeNull();
  });
});
