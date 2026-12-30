import { returnPath } from "@bitbaum/accountkit";
import { isDeliverable } from "@bitbaum/accountkit/auth";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MenuEmbed } from "@/components/portal/menu-embed";
import { getSession } from "@/lib/auth";
import { access } from "@/lib/manage/access";
import { portalOpen } from "@/lib/portal";
import { postgresPortalStore } from "@/lib/portal-store";
import { avatarFor } from "@/lib/profile";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Account · ${SITE.name}` };
export const dynamic = "force-dynamic";

type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * The account control for the site's header, in a frame
 * (client/account-loader.js mounts it):
 *
 *   ?from=/library.html   the page it sits on, where signing in comes back to
 *   ?theme=day|night      the ground to start on (the page keeps it in step)
 */
export default async function AccountMenuPage({ searchParams }: { searchParams: Query }) {
  if (!portalOpen()) notFound();
  const query = await searchParams;
  const from = returnPath(one(query.from), "/");
  const session = await getSession();
  let user = null;
  if (session) {
    const profile = await postgresPortalStore()
      .profile(session.user.id)
      .catch(() => null);
    user = {
      name: session.user.name || null,
      email: isDeliverable(session.user.email) ? session.user.email : null,
      image: session.user.image || avatarFor(profile?.avatarInitial ?? null),
    };
  }
  return (
    <MenuEmbed
      user={user}
      signInHref={`/sign-in?next=${encodeURIComponent(from)}`}
      manages={access.managerOf(session?.user) !== null}
    />
  );
}
