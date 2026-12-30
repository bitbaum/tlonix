import { defaultComputerDeps } from "@/lib/computer-deps";
import { handleLinkClaim } from "@/lib/routes/computers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleLinkClaim(request, defaultComputerDeps());
}
