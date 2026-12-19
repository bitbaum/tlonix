export type Option = { value: string | number; label: string; detail?: string };

export type Setting = {
  id: string;
  name: string;
  group: string;
  synonyms?: string[];
  type: "number" | "toggle" | "choice" | "color" | "list" | "package";
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  invert?: boolean;
  options?: Option[];
  optionsFrom?: string;
  level: "user" | "system";
  common?: number;
  keep?: boolean;
  pattern?: string;
};

export type Value = { value?: any; said?: string; error?: string };

export type CardItem = { id: string; name: string; from: string; to: string; value: any; keep: boolean; source: string };
export type MoodOnCard = { id: string; name: string; say: string; level: number };
export type Card = { items: CardItem[]; sentence: string; mood?: MoodOnCard | null; failed?: { id: string; name: string; error: string }[] };
export type Mood = { id: string; name: string; synonyms: string[]; say: string };

export type Proposal = {
  id: string;
  kind: "install" | "timezone";
  value: string;
  status: "proposed" | "building" | "built" | "failed" | "switching" | "switched" | "refused" | "cancelled";
  sentence: string;
  file: string;
  lines: string;
  progress?: string;
  closure?: string[];
  otherChanges?: number;
};

export type Recent = { commit: string; at: number; text: string; undoable: boolean };
