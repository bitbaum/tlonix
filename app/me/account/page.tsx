import { notFound, redirect } from "next/navigation";
import { portalOpen } from "@/lib/portal";

export const dynamic = "force-dynamic";

/** The account's address until 2026-12-28: mails and bookmarks still lead here. */
export default function OldAccountPage() {
  if (!portalOpen()) notFound();
  redirect("/me/security");
}
