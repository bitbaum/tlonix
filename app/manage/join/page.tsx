import { invitationPage } from "@bitbaum/adminkit/react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { access, signedIn } from "@/lib/manage/access";
import { portalOpen } from "@/lib/portal";
import { SITE } from "@/lib/site";
import { accept } from "../actions";

export const metadata: Metadata = {
  title: `Invitation · ${SITE.name}`,
  // The address holds the invitation: no other site is told it.
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

/** Where an invitation to run Tlonix lands. Opening it changes nothing. */
export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  if (!portalOpen()) notFound();
  const { t } = await searchParams;
  const token = typeof t === "string" ? t : "";
  const page = await invitationPage({
    product: SITE.name,
    token,
    peek: (value) => access.peek(value).catch(() => null),
    user: await signedIn(),
    homeHref: "/",
    signInHref: `/sign-in?next=${encodeURIComponent(`/manage/join?t=${encodeURIComponent(token)}`)}`,
    accept: accept.bind(null, token),
  });
  return <main className="tx-manage">{page}</main>;
}
