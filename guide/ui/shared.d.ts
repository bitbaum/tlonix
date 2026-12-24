declare module "*/shared/match.mjs" {
  export type Hit<S> = { setting: S; score: number; nudge: number };
  export function match<S extends { name: string; synonyms?: string[]; common?: number }>(settings: S[], query: string, opts?: { min?: number; limit?: number }): Hit<S>[];
  export function confident(results: { score: number }[]): boolean;
  export function direction(text: string): number;
  export function typedNumber(text: string): number | null;
  export function normalise(text: string): string;
  export function asks(text: string): boolean;
  export const OFF: RegExp;
  export const ON: RegExp;
}

declare module "*/shared/play.mjs" {
  export function playWish(text: string): string | null;
  export function makeWish(text: string): string | null;
  export function haltWish(text: string): "stop" | "next" | "resume" | null;
  export function printWish(text: string): boolean;
  export function openWish(text: string): string | null;
  export function getWish(text: string): string | null;
export function undoWish(text: string): boolean;
}

declare module "*.css";

declare module "*/shared/moods.mjs" {
  export const LEVEL_STEP: number;
  export const LEVELS: { min: number; max: number };
  export function matchMoods<M>(moods: M[], query: string, opts?: { min?: number; limit?: number }): { mood: M; score: number }[];
  export function confidentMood(moodHits: { score: number }[], settingHits?: { score: number }[]): boolean;
}
