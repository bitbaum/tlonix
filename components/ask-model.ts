"use client";

import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import type { ModelCheck, ModelChoice, ModelVendor } from "@bitbaum/chatkit/react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const STORAGE_KEY = "tlonix-model-v1";
const EVENT_NAME = "tlonix:model-change";

export interface StoredAskModel {
  freePick: string;
  byok: ModelChoice | null;
  lastServed: string | null;
}

const EMPTY: StoredAskModel = { freePick: "", byok: null, lastServed: null };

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
    const byok =
      parsed.byok &&
      typeof parsed.byok.vendor === "string" &&
      typeof parsed.byok.key === "string" &&
      typeof parsed.byok.model === "string"
        ? { vendor: parsed.byok.vendor, key: parsed.byok.key, model: parsed.byok.model }
        : null;
    cachedSnapshot = {
      freePick: typeof parsed.freePick === "string" ? parsed.freePick : "",
      byok,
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

export async function checkByokKey(vendor: string, key: string): Promise<ModelCheck> {
  try {
    const res = await fetch("/api/ask/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vendor, key }),
    });
    return (await res.json()) as ModelCheck;
  } catch {
    return { ok: false, reachable: false };
  }
}

export function useAskModel() {
  const state = useSyncExternalStore(subscribe, readStored, getServerSnapshot);
  const [freeModels, setFreeModels] = useState<string[]>([]);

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

  const setByok = useCallback((byok: ModelChoice | null) => {
    const cur = readStored();
    writeStored({ ...cur, byok });
  }, []);

  const setFreePick = useCallback((freePick: string) => {
    const cur = readStored();
    writeStored({ ...cur, freePick, byok: null });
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
    setByok,
    setFreePick,
    recordServed,
  };
}
