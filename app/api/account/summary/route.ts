import { defaultPortalDeps } from "@/lib/portal-deps";
import { handleSummary } from "@/lib/routes/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleSummary(request, defaultPortalDeps());
}
