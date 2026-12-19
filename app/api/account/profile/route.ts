import { defaultPortalDeps } from "@/lib/portal-deps";
import { handleProfile } from "@/lib/routes/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleProfile(request, defaultPortalDeps());
}
