"use client";

import { useEffect } from "react";
import { keepFilledIn, readFilledIn } from "@/lib/kept-link";

/** On the sign-in page: keeps the code of a computer somebody is linking (lib/kept-link.ts). */
export function KeepLink() {
  useEffect(() => {
    const given = readFilledIn(window.location);
    if (!given) return;
    keepFilledIn(given);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);
  return null;
}
