import { defaultComputerDeps } from "@/lib/computer-deps";
import { handleMine, handleMineChange } from "@/lib/routes/computers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleMine(request, defaultComputerDeps());
}

export function POST(request: Request) {
  return handleMineChange(request, defaultComputerDeps());
}
