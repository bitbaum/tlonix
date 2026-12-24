import { defaultComputerDeps } from "@/lib/computer-deps";
import { handleSetupSave, handleSetups } from "@/lib/routes/computers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleSetups(request, defaultComputerDeps());
}

export function PUT(request: Request) {
  return handleSetupSave(request, defaultComputerDeps());
}
