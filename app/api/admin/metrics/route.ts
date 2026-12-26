import { usageReport } from "@bitbaum/adminkit/numbers";
import { answerMetrics, productMetrics } from "@bitbaum/adminkit/products";
import { usageFacts } from "@/lib/manage/usage";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/metrics: how many people use Tlonix, for the owner's page of
 * all products (Loki, Business). Counts only, no name or address. Without the
 * token, or while none is set, the answer is "not found" and nothing is read.
 */
export const GET = (request: Request) =>
  answerMetrics(request, process.env.ADMIN_METRICS_TOKEN, async () =>
    productMetrics({ app: "tlonix", report: usageReport(await usageFacts(), new Date()) }),
  );
