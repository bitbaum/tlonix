import { isDeliverable } from "@bitbaum/accountkit/auth";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { PortalAccountPanel } from "@/components/portal/auth-screens";
import { AccountShell } from "@/components/portal/shell";
import { getAuth, sessionFor } from "@/lib/auth";
import { portalMethods, portalOpen } from "@/lib/portal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Account · ${SITE.name}` };
export const dynamic = "force-dynamic";

/**
 * /me/account: how a person signs in, and how they leave: passkeys, the
 * other ways of signing in, two-step codes, signing out and deleting it all.
 * All of it is accountkit's AccountPanel.
 */
export default async function AccountPage() {
  if (!portalOpen()) notFound();
  // Not getSession: see app/me/page.tsx.
  const session = await sessionFor(await headers());
  if (!session) redirect("/sign-in?next=%2Fme%2Faccount");
  const user = session.user;
  const accounts = await getAuth()
    .api.listUserAccounts({ headers: await headers() })
    .catch(() => [] as { providerId: string }[]);
  const email = isDeliverable(user.email) ? user.email : null;

  return (
    <AccountShell
      current="account"
      signedIn
      portal
      title="Account"
      lede="Your name and picture, how you sign in, and the way out."
    >
      <div className="tx-account">
        <PortalAccountPanel
          methods={portalMethods()}
          user={{
            name: user.name ?? "",
            email,
            emailVerified: Boolean(user.emailVerified),
            role: user.role ?? "customer",
            twoFactorEnabled: Boolean(user.twoFactorEnabled),
            image: user.image ?? null,
          }}
          linked={accounts.map((a) => a.providerId)}
        />
        <p className="tx-card-note">
          Deleting your account deletes your name and picture here, your saved works, your kept
          choices and every way of signing in, at once. The early-access list is separate: each of
          its mails carries its own removal link.
        </p>
      </div>
    </AccountShell>
  );
}
