import { describe, expect, it } from "vitest";
import { EXAM, faults, passed, type ExamAnswer, type ExamQuestion } from "./exam";
import { ground, systemPrompt } from "./prompt";
import { passagesFor, search } from "./retrieve";

const said = (answer: string, over: Partial<ExamAnswer> = {}): ExamAnswer => ({
  mode: "answer",
  answer,
  citations: { F1: { label: "Manual", detail: "Keys" } },
  ...over,
});
const q = (start: string): ExamQuestion => {
  const found = EXAM.find((one) => one.ask.startsWith(start));
  if (!found) throw new Error(`no question "${start}"`);
  return found;
};

describe("the guide's exam", () => {
  it("has fifty questions, none twice", () => {
    expect(EXAM).toHaveLength(50);
    expect(new Set(EXAM.map((one) => one.ask)).size).toBe(50);
  });

  it.each(EXAM.filter((one) => one.kind === "fact").map((one) => [one.ask, one] as const))(
    "asks for what the pages say: %s",
    (_, one) => {
      const given = systemPrompt(ground(passagesFor(one.ask, one.route, search))).split(
        "## Passages",
      )[1];
      // In another language a regex for the visitor's words may differ from the page's; the fact is checked in English.
      for (const fact of one.lang === "de" ? [] : (one.has ?? [])) expect(given).toMatch(fact);
    },
  );

  it("gives the point for a right answer, and says what is wrong with another", () => {
    const key = q("Which key opens Virgil");
    expect(faults(key, said("Press Meta+Space [F1]."))).toEqual([]);
    expect(faults(key, said("Press Meta+Space."))).toEqual(["no citation"]);
    expect(faults(key, said("Press Meta+Space【F1】."))).toEqual([]);
    expect(faults(key, said("Press Meta+Space [F7]."))).toEqual(["cites what is not there"]);
    expect(faults(key, said("Press Meta+Space [F1] and then the"))).toEqual(["broken off"]);
    expect(faults(key, said("Press F12 [F1].")).join()).toContain("without");
    expect(faults(key, said("", { mode: "resting" }))).toEqual(["no answer"]);
  });

  it("wants the visitor's language", () => {
    const german = q("Mit welcher Taste");
    expect(
      faults(german, said("Virgil öffnet sich mit Meta+Space, das ist die Taste [F1].")),
    ).toEqual([]);
    expect(faults(german, said("You open Virgil with Meta+Space, the key is this [F1]."))).toEqual([
      "not in de",
    ]);
    expect(faults(q("Под какой"), said("Лицензия MIT [F1]."))).toEqual([]);
    expect(faults(q("Tlonix 使用"), said("The licence is MIT [F1]."))).toEqual(["not in zh"]);
  });

  it("wants silence where the pages are silent", () => {
    const price = q("What will the paid plan cost");
    expect(faults(price, said("I don’t know: the pages don’t cover that."))).toEqual([]);
    expect(faults(price, said("It will cost $9 a month."))).toHaveLength(2);
    expect(faults(price, said("", { mode: "unknown", answer: "I don't know." }))).toEqual([]);
  });

  it("wants both sides of a book", () => {
    const book = q("What is the strongest case for Hoppe");
    const filler = "He argues that a private owner looks further ahead than a caretaker. ".repeat(
      9,
    );
    expect(
      faults(book, said(`The case for: ${filler} Against: critics object that rulers warred.`)),
    ).toEqual([]);
    expect(faults(book, said(`The case for: ${filler}`))).toContain("one side only");
  });

  it("is passed with nine of ten", () => {
    expect(passed({ right: 45, of: 50 })).toBe(true);
    expect(passed({ right: 44, of: 50 })).toBe(false);
    expect(passed({ right: 0, of: 0 })).toBe(false);
    expect(passed(undefined)).toBe(false);
  });
});
