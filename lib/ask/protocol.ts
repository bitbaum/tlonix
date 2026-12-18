/**
 * What /api/ask sends and what the Ask panel reads. No server code here: the
 * browser imports this file too.
 */
export type AskMode = "answer" | "unknown" | "resting";

/** A citation handle in an answer ([F1]) -> the page and anchor it stands for. */
export type Citations = Record<string, { label: string; detail: string; href?: string }>;

export type AskEvent =
  | { type: "meta"; mode: AskMode; citations: Citations }
  | { type: "text"; text: string }
  | { type: "done"; mode: AskMode }
  | { type: "error"; error: "interrupted" | "failed" };

/** The longest question the server reads. */
export const MAX_QUESTION = 600;

/** What the page tells the panel (client/ask-loader.js) and the panel tells the page. */
export const HOST_SOURCE = "tlonix-ask-host";
export const PANEL_SOURCE = "tlonix-ask";

/** The site's tokens the page may hand over (site/style.css :root). */
export const HOST_TOKENS = [
  "--ground",
  "--surface-1",
  "--surface-2",
  "--surface-3",
  "--ink-1",
  "--ink-2",
  "--ink-3",
  "--ink-5",
  "--fg-rgb",
  "--accent",
  "--accent-ink",
] as const;
