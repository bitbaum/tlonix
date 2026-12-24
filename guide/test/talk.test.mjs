// How a conversation held aloud ends, and which words were not for him.
import { test } from "node:test";
import assert from "node:assert/strict";
import { removeWish } from "../server/apps.mjs";
import { farewell, isAside, isQuestion, shortAnswer } from "../server/talk.mjs";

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

test("remove Kdenlive: only what he installed, in five languages, and nothing that only sounds like it", () => {
  const has = ["kdePackages.kdenlive", "vlc", "steam"];
  for (const w of ["Remove Kdenlive", "please uninstall Kdenlive.", "Can you delete the app Kdenlive?", "Entferne Kdenlive", "Kdenlive deinstallieren", "Lösche das Programm Kdenlive bitte", "Supprime Kdenlive", "Désinstalle Kdenlive", "Quita Kdenlive", "Desinstala el programa Kdenlive", "Remova o Kdenlive"])
    assert.deepEqual([w, removeWish(w, has)], [w, "kdePackages.kdenlive"]);
  for (const w of ["remove Firefox", "delete all my files", "delete everything", "remove the timer", "remove the second line in Kdenlive", "do not remove Kdenlive", "how do I remove Kdenlive", "she said remove Kdenlive", "remove"]) assert.deepEqual([w, removeWish(w, has)], [w, null]);
});

test("a bare yes, no or undo is an answer; with anything more it is a wish", () => {
  for (const [w, is] of [["No.", "no"], ["never mind", "no"], ["Nein", "no"], ["Yes please", "yes"], ["ok", "yes"], ["Undo", "undo"], ["no, brighter", null], ["darker", null], ["yes and open Firefox", null], ["", null]]) assert.deepEqual([w, shortAnswer(w)], [w, is]);
  assert.ok(isQuestion("Shall I also turn on night light?") && isQuestion("“Really?”") && !isQuestion("It is dark now."));
});
