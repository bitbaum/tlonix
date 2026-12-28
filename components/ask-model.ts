"use client";

import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import type { ModelCheck, ModelChoice, ModelVendor } from "@bitbaum/chatkit/react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CHOICES, type AnswerSize, type Choice } from "@/lib/ask/protocol";
import type { StrongModel } from "@/lib/ask/strong";

const STORAGE_KEY = "tlonix-model-v1";
const EVENT_NAME = "tlonix:model-change";

/** A model on the visitor's own bill. The key itself is in a cookie no script can read (lib/ask/own-key.ts). */
export interface OwnModel {
  vendor: string;
  model: string;
}
/** What stands in the key field for a key this browser keeps. */
export const KEPT = "kept-in-this-browser";

export interface StoredAskModel {
  /** Automatic, the strongest, or free: what answers unless one model was named (freePick, own). */
  choice: Choice;
  /** Chosen before OpenRouter was connected: taken up on the way back. */
  wish: Choice | null;
  freePick: string;
  own: OwnModel | null;
  lastServed: string | null;
}

const EMPTY: StoredAskModel = {
  choice: "auto",
  wish: null,
  freePick: "",
  own: null,
  lastServed: null,
};
const aChoice = (value: unknown): Choice | null =>
  CHOICES.find((choice) => choice === value) ?? null;

export const TLONIX_VENDORS: readonly ModelVendor[] = BYOK_VENDORS.map((v) => ({
  id: v.id,
  label: v.label,
  keyUrl: v.keyUrl,
  keyHint: v.keyHint,
  modelExample: v.modelExample,
}));

/** Short, readable model name for chips (strips vendor prefix and `:free` tag). */
export function shortModel(id: string): string {
  const withoutVendor = id.includes("/") ? (id.split("/").pop() ?? id) : id;
  return withoutVendor.replace(/:free$/i, "");
}

let cachedRaw: string | null = null;
let cachedSnapshot: StoredAskModel = EMPTY;

function readStored(): StoredAskModel {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedSnapshot;
    cachedRaw = raw;
    if (!raw) {
      cachedSnapshot = EMPTY;
      return EMPTY;
    }
    const parsed = JSON.parse(raw) as Partial<StoredAskModel>;
    const own =
      parsed.own && typeof parsed.own.vendor === "string" && typeof parsed.own.model === "string"
        ? { vendor: parsed.own.vendor, model: parsed.own.model }
        : null;
    cachedSnapshot = {
      choice: aChoice(parsed.choice) ?? "auto",
      wish: aChoice(parsed.wish),
      freePick: typeof parsed.freePick === "string" ? parsed.freePick : "",
      own,
      lastServed: typeof parsed.lastServed === "string" ? parsed.lastServed : null,
    };
    return cachedSnapshot;
  } catch {
    cachedSnapshot = EMPTY;
    return EMPTY;
  }
}

function getServerSnapshot(): StoredAskModel {
  return EMPTY;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT_NAME, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT_NAME, onChange);
  };
}

function writeStored(next: StoredAskModel): void {
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(next);
    cachedRaw = raw;
    cachedSnapshot = next;
    localStorage.setItem(STORAGE_KEY, raw);
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
  } catch {
    // Storage unavailable (private browsing quota).
  }
}

async function check(body: object): Promise<ModelCheck & { kept?: boolean }> {
  try {
    const res = await fetch("/api/ask/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await res.json()) as ModelCheck & { kept?: boolean };
  } catch {
    return { ok: false, reachable: false };
  }
}
export const checkByokKey = (vendor: string, key: string): Promise<ModelCheck> =>
  check(key === KEPT ? { vendor } : { vendor, key });

/** Take over a choice from the model sheet: the key goes to the cookie, the model stays here. */
export async function chooseOwn({ vendor, key, model }: ModelChoice): Promise<boolean> {
  if (key !== KEPT && !(await check({ vendor, key, keep: true })).kept) return false;
  writeStored({ ...readStored(), own: { vendor, model }, freePick: "" });
  return true;
}
export function forgetOwn(): void {
  const cur = readStored();
  // Without a connection nobody pays for the strongest.
  const choice = cur.choice === "strongest" ? "auto" : cur.choice;
  writeStored({ ...cur, own: null, choice, wish: null });
  void fetch("/api/ask/own", { method: "DELETE" }).catch(() => undefined);
}
/** For the model sheet: the choice, with the key's place held. */
export const asChoice = (own: OwnModel | null): ModelChoice | null =>
  own ? { ...own, key: KEPT } : null;

/**
 * To OpenRouter's page in a window of its own: the page and its music stay.
 * `wish` is what the visitor was about to choose, taken up when they are back.
 */
export function connectOpenRouter(wish: Choice = "auto"): void {
  writeStored({ ...readStored(), wish });
  const path = "/api/ask/openrouter";
  if (!window.open(path, "_blank")) window.location.assign(path);
}
/** Back from OpenRouter with a yes. */
export function connected(): void {
  const cur = readStored();
  writeStored({ ...cur, choice: cur.wish ?? "auto", wish: null, own: null, freePick: "" });
}

export interface Connection {
  connected: boolean;
  canConnect: boolean;
  vendor?: string;
  manage?: string;
}
/** OpenRouter reaches every model; another company's key only its own. */
export const reachesAll = (connection: Connection | null): boolean =>
  connection?.connected === true && connection.vendor === "openrouter";

/** "about 2 cents", "about $3.40". */
export function dollars(amount: number): string {
  if (amount < 0.01) return "less than a cent";
  if (amount < 0.995) {
    const cents = Math.round(amount * 100);
    return `about ${cents} ${cents === 1 ? "cent" : "cents"}`;
  }
  return `about $${amount.toFixed(2)}`;
}
/** What asking the same again would cost on this model. */
export const costOf = (model: StrongModel, size: AnswerSize): number =>
  (size.read * model.asked + size.written * model.answered) / 1e6;

const get = <T>(path: string): Promise<T | null> =>
  fetch(path)
    .then((res) => (res.ok ? (res.json() as Promise<T>) : null))
    .catch(() => null);

/** Whose key this browser holds, and the strong models with their prices. */
export function useMarket() {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [strong, setStrong] = useState<StrongModel[] | null>(null);

  useEffect(() => {
    let gone = false;
    const look = () =>
      void get<Connection>("/api/ask/own").then((held) => {
        if (!gone && held) setConnection(held);
      });
    look();
    void get<{ models: StrongModel[] }>("/api/ask/strong").then((list) => {
      if (!gone) setStrong(list?.models ?? []);
    });
    // The yes is said in another tab: look again when the visitor is back.
    const back = () => {
      if (document.visibilityState === "visible") look();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  return {
    connection,
    setConnection,
    strong,
    all: reachesAll(connection),
    strongest: strong?.[0] ?? null,
    value: strong?.find((m) => m.value) ?? null,
  };
}

/** Until 2026-12-28 a key lay open in this browser's storage: it moves to the cookie. */
let moved = false;
async function moveOldKey(): Promise<void> {
  if (moved) return;
  moved = true;
  try {
    const old = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as { byok?: ModelChoice })
      .byok;
    if (!old?.key) return;
    const held = await check({ vendor: old.vendor, key: old.key, keep: true });
    // Not reached: it is tried again on the next visit.
    if (held.kept) writeStored({ ...readStored(), own: { vendor: old.vendor, model: old.model } });
    else if (held.reachable) writeStored(readStored());
  } catch {
    // nothing kept, or nothing readable
  }
}

export function useAskModel() {
  const state = useSyncExternalStore(subscribe, readStored, getServerSnapshot);
  const [freeModels, setFreeModels] = useState<string[]>([]);

  useEffect(() => void moveOldKey(), []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ask/models")
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { models?: unknown } | null) => {
        if (!cancelled && Array.isArray(body?.models)) {
          setFreeModels(body.models.filter((m): m is string => typeof m === "string").slice(0, 12));
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const setOwn = useCallback((own: OwnModel | null) => {
    writeStored({ ...readStored(), own });
  }, []);

  const setChoice = useCallback((choice: Choice) => {
    writeStored({ ...readStored(), choice, wish: null, own: null, freePick: "" });
  }, []);

  const setFreePick = useCallback((freePick: string) => {
    const cur = readStored();
    writeStored({ ...cur, freePick, own: null });
  }, []);

  const recordServed = useCallback((model: string) => {
    if (!model) return;
    const cur = readStored();
    if (cur.lastServed === model) return;
    writeStored({ ...cur, lastServed: model });
  }, []);

  return {
    ...state,
    freeModels,
    setChoice,
    setOwn,
    setFreePick,
    recordServed,
  };
}
