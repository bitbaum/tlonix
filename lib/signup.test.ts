import { describe, expect, it } from "vitest";
import { isToken, memorySignupStore, newToken, normaliseEmail, normaliseMachine } from "./signup";

describe("normaliseEmail", () => {
  it("trims and lower-cases, so one person is one row", () => {
    expect(normaliseEmail("  Ada@Example.ORG ")).toBe("ada@example.org");
  });
  it("writes an international domain in its ASCII form", () => {
    expect(normaliseEmail("ada@bücher.example")).toBe("ada@xn--bcher-kva.example");
  });
  it("keeps the tags people use", () => {
    expect(normaliseEmail("ada+tlonix@example.org")).toBe("ada+tlonix@example.org");
  });
  it("refuses what cannot be an address", () => {
    for (const raw of [
      "",
      "ada",
      "ada@",
      "@example.org",
      "ada@localhost",
      "ada@example",
      "ada@@example.org",
      "ada @example.org",
      "ada@exa mple.org",
      "ada@example.org\nbcc: other@example.org",
      "ada@-example.org",
      ".ada@example.org",
      "ada..b@example.org",
      "a".repeat(65) + "@example.org",
      "ada@" + "a".repeat(250) + ".org",
      42,
      null,
      undefined,
      {},
    ]) {
      expect(normaliseEmail(raw)).toBeNull();
    }
  });
});

describe("normaliseMachine", () => {
  it("is optional", () => {
    expect(normaliseMachine(undefined)).toBeNull();
    expect(normaliseMachine(null)).toBeNull();
    expect(normaliseMachine("   ")).toBeNull();
  });
  it("keeps one line of at most 80 characters", () => {
    expect(normaliseMachine(" ThinkPad\tX220,\n 8 GB ")).toBe("ThinkPad X220, 8 GB");
    expect(normaliseMachine("x".repeat(80))).toBe("x".repeat(80));
  });
  it("refuses, rather than cuts, what is too long or not text", () => {
    expect(normaliseMachine("x".repeat(81))).toBeUndefined();
    expect(normaliseMachine(7)).toBeUndefined();
    expect(normaliseMachine(["laptop"])).toBeUndefined();
  });
});

describe("tokens", () => {
  it("are 43 url-safe characters, never the same twice", () => {
    const a = newToken();
    expect(isToken(a)).toBe(true);
    expect(newToken()).not.toBe(a);
  });
  it("are told from anything else", () => {
    for (const value of ["", "short", "a".repeat(44), "a".repeat(42) + "!", null, 1]) {
      expect(isToken(value)).toBe(false);
    }
  });
});

describe("the store's rules (in memory)", () => {
  it("keeps the first row on a repeat and only fills in a missing answer", async () => {
    const store = memorySignupStore();
    const first = await store.upsert({ email: "ada@example.org", machine: null, token: "t1" });
    const again = await store.upsert({ email: "ada@example.org", machine: "laptop", token: "t2" });
    expect(first).toEqual({ token: "t1", confirmed: false });
    expect(again).toEqual({ token: "t1", confirmed: false });
    expect(store.rows.size).toBe(1);
    expect(store.rows.get("ada@example.org")?.machine).toBe("laptop");
  });
  it("confirms once and deletes for good", async () => {
    const store = memorySignupStore();
    await store.upsert({ email: "ada@example.org", machine: null, token: "t1" });
    expect(await store.confirm("nope")).toBe(false);
    expect(await store.confirm("t1")).toBe(true);
    expect(
      (await store.upsert({ email: "ada@example.org", machine: null, token: "t3" })).confirmed,
    ).toBe(true);
    expect(await store.remove("t1")).toBe(true);
    expect(await store.remove("t1")).toBe(false);
    expect(store.rows.size).toBe(0);
  });
});
