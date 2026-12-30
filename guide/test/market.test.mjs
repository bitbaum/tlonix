// What the person has and what else there is (server/model/market.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { market } from "../server/model/market.mjs";
import { claudePlan } from "../server/model/claude-cli.mjs";

const view = (o = {}) => ({ keys: [], claudePlan: "", chatgpt: { signedIn: false }, ...o });

test("a plan is told apart by its level: the $200 one is not the $100 one", async () => {
  const bin = join(mkdtempSync(join(tmpdir(), "claude-")), "claude");
  const says = (o) => writeFileSync(bin, `#!/bin/sh\necho '${JSON.stringify({ loggedIn: true, authMethod: "claude.ai", ...o })}'\n`, { mode: 0o755 });
  says({ subscriptionType: "max", planTier: "max_20x" });
  assert.equal(await claudePlan(bin), "max_20x");
  const { accounts } = await market(view({ claudePlan: "max_20x" }), async () => null);
  assert.deepEqual([accounts[0].plan.price.amount, accounts[0].credits.usd], [200, 200]);
  says({ subscriptionType: "pro" });
  assert.equal(await claudePlan(bin), "pro");
  says({});
  assert.equal(await claudePlan(bin), "plan", "signed in, and it does not say on which");
  says({ authMethod: "api_key", subscriptionType: "max" });
  assert.equal(await claudePlan(bin), "", "a key pays, no plan");
});

test("each company is asked with its own key, and what is there is not offered again", async () => {
  const asked = [];
  const balance = async (vendor, key) => (asked.push([vendor, key]), { state: "told", left: [{ amount: 3, currency: "USD" }] });
  const { accounts, offers } = await market(view({ keys: [{ vendor: "deepseek", models: ["m"] }], chatgpt: { signedIn: true } }), async (v) => `key of ${v}`, { balance });
  assert.deepEqual(asked, [["deepseek", "key of deepseek"]]);
  assert.deepEqual(accounts.map((a) => a.company.id).sort(), ["deepseek", "openai"]);
  const ids = offers.map((o) => o.id);
  assert.equal(ids[0], "openrouter-free");
  assert.ok(!ids.includes("deepseek-key") && !ids.includes("chatgpt-plus") && ids.includes("claude-max"));
});

test("a keyring that does not open stops nothing", async () => {
  const { accounts } = await market(view({ keys: [{ vendor: "deepseek", models: ["m"] }] }), async () => {
    throw new Error("locked");
  });
  assert.equal(accounts[0].balance.state, "no-answer");
});
