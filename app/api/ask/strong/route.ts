import { strongModels } from "@/lib/ask/strong";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/ask/strong: the best model of every company, with its price. Public, and the same for everybody. */
export async function GET() {
  return json({ models: await strongModels() });
}
