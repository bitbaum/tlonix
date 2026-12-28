import { defaultOwnDeps, handleConnected } from "@/lib/routes/own";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleConnected(request, defaultOwnDeps());
}
