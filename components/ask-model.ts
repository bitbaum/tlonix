"use client";

import { BYOK_VENDORS } from "@bitbaum/ai-kit/byok";
import type { ModelCheck, ModelChoice, ModelVendor } from "@bitbaum/chatkit/react";
import { useCallback, useEffect, useState } from "react";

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

function readStored(): StoredAskModel {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<StoredAskModel>;
    const byok =
      parsed.byok &&
      typeof parsed.byok.vendor === "string" &&
      typeof parsed.byok.key === "string" &&
      typeof parsed.byok.model === "string"
        ? { vendor: parsed.byok.vendor, key: parsed.byok.key, model: parsed.byok.model }
        : null;
    return {
      freePick: typeof parsed.freePick === "string" ? parsed.freePick : "",
      byok,
      lastServed: typeof parsed.lastServed === "string" ? parsed.lastServed : null,
    };
  } catch {
    return EMPTY;
  }
}

function writeStored(next: StoredAskModel): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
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
  const [state, setState] = useState<StoredAskModel>(EMPTY);
  const [freeModels, setFreeModels] = useState<string[]>([]);

  useEffect(() => {
    setState(readStored());
    const sync = () => setState(readStored());
    window.addEventListener("storage", sync);
    window.addEventListener(EVENT_NAME, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(EVENT_NAME, sync);
    };
  }, []);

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
    const next: StoredAskModel = { ...cur, byok };
    writeStored(next);
    setState(next);
  }, []);

  const setFreePick = useCallback((freePick: string) => {
    const cur = readStored();
    const next: StoredAskModel = { ...cur, freePick, byok: null };
    writeStored(next);
    setState(next);
  }, []);

  const recordServed = useCallback((model: string) => {
    if (!model) return;
    const cur = readStored();
    if (cur.lastServed === model) return;
    const next: StoredAskModel = { ...cur, lastServed: model };
    writeStored(next);
    setState(next);
  }, []);

  return {
    ...state,
    freeModels,
    setByok,
    setFreePick,
    recordServed,
  };
}
