import { byokVendor } from "@bitbaum/ai-kit/byok";
import { probeByokKey } from "@bitbaum/ai-kit/byok-probe";
import { z } from "zod";
import { forbidden, fromThisSite, json, readJson } from "@/lib/http";
import { limits, tooMany } from "@/lib/limits";
import { visitorKey } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  vendor: z.string().trim().min(1).max(40),
  key: z.string().trim().min(1).max(400),
});

/**
 * POST /api/ask/check — verifies a visitor's own provider key against the
 * allowlisted vendor via @bitbaum/ai-kit's probeByokKey and lists the models
 * that key can reach. Never logs or stores the key.
 */
export async function POST(request: Request) {
  if (!fromThisSite(request, process.env)) return forbidden();
  const burst = limits.askBurst.check(`ask-check:${visitorKey(request)}`);
  if (!burst.allowed) return tooMany(burst);

  const parsed = Body.safeParse(await readJson(request, 8_192));
  if (!parsed.success) return json({ ok: false, message: "Enter a vendor and an API key." }, 400);

  const vendor = byokVendor(parsed.data.vendor);
  if (!vendor) return json({ ok: false, message: "Unsupported model provider." }, 400);

  const result = await probeByokKey(vendor.id, parsed.data.key);
  return json(
    {
      ok: result.ok,
      models: result.models,
      suggested: result.suggested,
      message: result.message,
      reachable: result.status !== null,
    },
    200,
    { "Cache-Control": "no-store" },
  );
}
