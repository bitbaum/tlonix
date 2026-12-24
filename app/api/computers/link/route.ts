import { defaultComputerDeps } from "@/lib/computer-deps";
import { handleLinkStart } from "@/lib/routes/computers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleLinkStart(request, defaultComputerDeps());
}
