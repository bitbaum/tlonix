/**
 * Is this Range header one that no part of a file this long can satisfy?
 *
 * Only that question. A range that can be served, a header that is not a
 * byte range and a header that makes no sense all answer false and are left
 * to the file server, which serves the part or the whole file as HTTP says.
 */
export function unsatisfiableRange(header: string | null, size: number): boolean {
  if (!header) return false;
  const match = /^bytes=(.+)$/i.exec(header.trim());
  if (!match?.[1]) return false;
  const specs = match[1].split(",").map((spec) => spec.trim());
  if (specs.length === 0) return false;
  for (const spec of specs) {
    const parts = /^(\d*)-(\d*)$/.exec(spec);
    if (!parts) return false; // malformed: not ours to judge
    const [, first = "", last = ""] = parts;
    if (first === "" && last === "") return false;
    if (first === "") {
      // The last N bytes: satisfiable unless N is zero or the file is empty.
      if (Number(last) > 0 && size > 0) return false;
      continue;
    }
    if (last !== "" && Number(last) < Number(first)) return false; // malformed
    if (Number(first) < size) return false;
  }
  return true;
}
