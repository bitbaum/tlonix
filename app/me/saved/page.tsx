import type { Metadata } from "next";
import { MyLibrary, type SavedEntry } from "@/components/portal/my-library";
import { AccountShell, Group } from "@/components/portal/shell";
import { workTitle } from "@/lib/library-works";
import { postgresPortalStore } from "@/lib/portal-store";
import { SITE } from "@/lib/site";
import { signedIn } from "../person";

export const metadata: Metadata = { title: `Saved · ${SITE.name}` };
export const dynamic = "force-dynamic";

/** /me/saved: the works a person starred in the Library. */
export default async function SavedPage() {
  const user = await signedIn("/me/saved");
  const saved = await postgresPortalStore()
    .saved(user.id)
    .catch(() => null);
  const library: SavedEntry[] | null =
    saved && saved.map((s) => ({ ...s, title: workTitle(s.workId) }));
  return (
    <AccountShell current="saved" signedIn portal title="Saved">
      <Group title="From the Library" id="library">
        {library ? (
          <MyLibrary initial={library} />
        ) : (
          <p className="tx-hint">
            Your saved works could not be read just now. They are still kept; try again in a minute.
          </p>
        )}
      </Group>
    </AccountShell>
  );
}
