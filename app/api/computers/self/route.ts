import { defaultComputerDeps } from "@/lib/computer-deps";
import { handleSelfUnlink } from "@/lib/routes/computers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function DELETE(request: Request) {
  return handleSelfUnlink(request, defaultComputerDeps());
}
