import { defaultHealthDeps, handleHealth } from "@/lib/routes/health";

export const dynamic = "force-dynamic";

export function GET() {
  return handleHealth(defaultHealthDeps());
}
