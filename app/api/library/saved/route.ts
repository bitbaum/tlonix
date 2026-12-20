import { defaultPortalDeps } from "@/lib/portal-deps";
import { handleSavedList, handleSavedWrite } from "@/lib/routes/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleSavedList(request, defaultPortalDeps());
}

export function POST(request: Request) {
  return handleSavedWrite(request, defaultPortalDeps());
}
