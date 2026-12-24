// How a conversation held aloud ends, and which words were not for him.
import { test } from "node:test";
import assert from "node:assert/strict";
import { farewell, isAside } from "../server/talk.mjs";

test("a farewell, in five languages, alone or after the last wish", () => {
  for (const w of ["That's all.", "that is all, thank you", "OK, that's it", "Thanks!", "Thank you.", "goodbye Virgil", "Das war's.", "Das ist alles, danke", "Danke", "C'est tout, merci", "Au revoir", "Eso es todo", "Gracias", "É tudo", "Isso é tudo, obrigado", "Tchau"])
    assert.deepEqual([w, farewell(w)], [w, { over: true, words: "" }]);
  assert.deepEqual(farewell("darker, that's all"), { over: true, words: "darker" });
  assert.deepEqual(farewell("dunkler, das war's, danke"), { over: false, words: "dunkler, das war's, danke" });
  assert.deepEqual(farewell("open Firefox. That is all."), { over: true, words: "open Firefox" });
});

test("words that only sound like one go on", () => {
  for (const w of ["is that all you found", "darker, thanks", "write thank you to Anna", "stop", "no", "that's all wrong", "what does goodbye mean", "danke Anna für das Buch", "find all my pictures", "remove it"])
    assert.deepEqual([w, farewell(w).over], [w, false]);
});

test("the sign for words that were not for him", () => {
  for (const t of ["-", " – ", '"-"', "-."]) assert.equal(isAside(t), true);
  for (const t of ["", null, "- one", "Yes.", "--help"]) assert.equal(isAside(t), false);
});
