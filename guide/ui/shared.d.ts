declare module "*/shared/match.mjs" {
  export type Hit<S> = { setting: S; score: number; nudge: number };
  export function match<S extends { name: string; synonyms?: string[]; common?: number }>(settings: S[], query: string, opts?: { min?: number; limit?: number }): Hit<S>[];
  export function confident(results: { score: number }[]): boolean;
  export function direction(text: string): number;
  export function typedNumber(text: string): number | null;
  export function normalise(text: string): string;
}

declare module "*.css";
