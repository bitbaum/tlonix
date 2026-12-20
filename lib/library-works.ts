import works from "./library-works.generated.json";

/**
 * The works the site's Library lists, by the id each entry carries
 * (`data-work-id`, else the entry's own id), with its title. Read from
 * site/library.html by scripts/stage.mjs at build time, so a work added to the
 * page is known the moment it is deployed, and a saved id that the page no
 * longer lists still shows (by its id) in "My library" until it is removed.
 */
export const LIBRARY_WORKS: Record<string, string> = works;

export function isLibraryWork(workId: string): boolean {
  return Object.hasOwn(LIBRARY_WORKS, workId);
}

export function workTitle(workId: string): string | null {
  return Object.hasOwn(LIBRARY_WORKS, workId) ? LIBRARY_WORKS[workId]! : null;
}
