import { sessionFor } from "@/lib/auth";
import { postgresComputerStore } from "@/lib/computer-store";
import { publicOrigin } from "@/lib/http";
import { limits } from "@/lib/limits";
import { portalOpen } from "@/lib/portal";
import type { ComputerDeps } from "@/lib/routes/computers";
import { visitorKey } from "@/lib/visitor";
import { wait, wake } from "@/lib/wishes";

/** The real dependencies of lib/routes/computers.ts: accountkit, Postgres, limitkit. */
export function defaultComputerDeps(): ComputerDeps {
  return {
    open: portalOpen(),
    session: async (request) => {
      const session = await sessionFor(request.headers);
      return session ? { id: session.user.id } : null;
    },
    store: postgresComputerStore(),
    limits,
    visitor: visitorKey,
    origin: publicOrigin(),
    now: () => new Date(),
    wait,
    wake,
  };
}
