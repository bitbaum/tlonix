import { defaultOwnDeps, handleCheck } from "@/lib/routes/own";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleCheck(request, defaultOwnDeps());
}
