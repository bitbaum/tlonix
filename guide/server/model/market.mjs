// What AI the person has, what it costs them, what else there is. The
// companies, prices and the order (by cost, nothing else) are
// @bitbaum/ai-kit's, the same for every program of ours; here stands only
// what this computer knows. A company is asked for a balance only when the
// person opens this, and with their own key.
import { aiAccounts, alternatives, readBalance } from "@bitbaum/ai-kit/market";

/** `view` is the choice's own (choice.mjs); `read(vendor)` a key from the keyring. */
export async function market(view, read, { balance = readBalance } = {}) {
  const keys = (view.keys ?? []).map((k) => k.vendor);
  const plans = [
    ...(view.claudePlan ? [{ company: "anthropic", word: view.claudePlan === "plan" ? null : view.claudePlan, saidBy: "Claude Code" }] : []),
    ...(view.chatgpt?.signedIn ? [{ company: "openai", word: null, saidBy: "ChatGPT" }] : []),
  ];
  const balances = Object.fromEntries(
    await Promise.all(keys.map(async (vendor) => [vendor, await balance(vendor, (await read(vendor).catch(() => null)) ?? "")])),
  );
  const accounts = aiAccounts({ plans, keys, balances });
  return { accounts, offers: alternatives(accounts, "computer") };
}
