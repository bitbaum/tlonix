import { returnPath } from "@bitbaum/accountkit";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PortalSignIn } from "@/components/portal/auth-screens";
import { getSession } from "@/lib/auth";
import { portalMethods, portalOpen } from "@/lib/portal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Sign in · ${SITE.name}` };
export const dynamic = "force-dynamic";

type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Signing in, with no password: a passkey for people who have one, a link by
 * email for everybody (the first link makes the account), and OrangeCat where
 * it is switched on. All of it is accountkit's SignInForm.
 */
export default async function SignInPage({ searchParams }: { searchParams: Query }) {
  if (!portalOpen()) notFound();
  const query = await searchParams;
  const next = returnPath(one(query.next), "/me");
  const deleted = one(query.deleted) === "1";
  if (!deleted && (await getSession())) redirect(next);

  return (
    <main className="tx-page">
      <div className="tx-page-card">
        <p className="tx-notice-mark">
          <a href="/">{SITE.name}</a>
        </p>
        {deleted ? (
          <>
            <h1>Your account was deleted.</h1>
            <p className="tx-lede">
              Your profile, your saved works and every way of signing in are gone. If you were also
              on the early-access list, that is separate: every mail from it carries the link that
              removes your address.
            </p>
            <a className="tx-button tx-button-primary" href="/">
              Back to {SITE.name}
            </a>
          </>
        ) : (
          <>
            <h1>Sign in</h1>
            <p className="tx-lede">
              No password. Use a passkey if you made one, or we email you a link; the first link
              makes your account.
            </p>
            <PortalSignIn
              methods={portalMethods()}
              next={next}
              initialError={Boolean(one(query.error))}
            />
            <p className="tx-hint tx-small">
              An account keeps a name you choose, the languages you read and the works you save.
              Nothing else, and you can delete it whenever you like.{" "}
              <a href="/privacy.html#account">What we keep</a>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
