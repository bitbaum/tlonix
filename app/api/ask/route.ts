import { defaultAskDeps, handleAsk } from "@/lib/routes/ask";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleAsk(request, defaultAskDeps());
}
