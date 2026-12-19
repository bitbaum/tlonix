import { getAuth, sessionFor } from "@/lib/auth";
import { isLibraryWork } from "@/lib/library-works";
import { limits } from "@/lib/limits";
import { portalOpen } from "@/lib/portal";
import { postgresPortalStore } from "@/lib/portal-store";
import type { PortalDeps } from "@/lib/routes/portal";

/** The real dependencies of lib/routes/portal.ts: accountkit, Postgres, the Library's list. */
export function defaultPortalDeps(): PortalDeps {
  return {
    open: portalOpen(),
    session: async (request) => {
      const session = await sessionFor(request.headers);
      return session ? { id: session.user.id, name: session.user.name ?? "" } : null;
    },
    setName: async (request, name) => {
      try {
        await getAuth().api.updateUser({ headers: request.headers, body: { name } });
        return true;
      } catch (error) {
        console.error(`[portal] name not saved: ${(error as Error).name}`);
        return false;
      }
    },
    store: postgresPortalStore(),
    limits,
    knownWork: isLibraryWork,
  };
}
