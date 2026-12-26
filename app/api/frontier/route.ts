import { defaultFrontierDeps, handleFrontier } from "@/lib/routes/frontier";

export const dynamic = "force-dynamic";

export function GET() {
  return handleFrontier(defaultFrontierDeps());
}
