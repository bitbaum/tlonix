import { askLinks } from "@/lib/ai";
import { json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ask/models — the live free models currently powering Virgil, in
 * failover order. No keys or secrets leave the server; this powers ModelSheet.
 */
export function GET() {
  const links = askLinks(process.env);
  const models = links.map((l) => l.model);
  return json({ models, defaultModel: models[0] ?? null }, 200, { "Cache-Control": "no-store" });
}
