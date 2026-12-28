import { notFound, portalOpen } from "@/lib/portal";

export const dynamic = "force-dynamic";

/** The account's address until 2026-12-28: mails and bookmarks still lead here. */
export function GET(): Response {
  if (!portalOpen()) return notFound();
  return new Response(null, {
    status: 307,
    headers: { Location: "/me/security", "Cache-Control": "no-store" },
  });
}
