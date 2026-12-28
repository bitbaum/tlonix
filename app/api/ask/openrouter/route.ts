import { defaultOwnDeps, handleConnect } from "@/lib/routes/own";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleConnect(request, defaultOwnDeps());
}
