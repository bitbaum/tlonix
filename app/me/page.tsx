import { initialsFor } from "@bitbaum/accountkit";
import { isDeliverable } from "@bitbaum/accountkit/auth";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { PortalAccountPanel } from "@/components/portal/auth-screens";
import { MachineWorkbench } from "@/components/portal/machine-workbench";
import { MyLibrary, type SavedEntry } from "@/components/portal/my-library";
import { ProfileForm } from "@/components/portal/profile-form";
import { getAuth, getSession } from "@/lib/auth";
import { workTitle } from "@/lib/library-works";
import { portalMethods, portalOpen } from "@/lib/portal";
import { EMPTY_PROFILE, postgresPortalStore, type Profile } from "@/lib/portal-store";
import { avatarFor } from "@/lib/profile";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `You · ${SITE.name}` };
export const dynamic = "force-dynamic";

/**
 * /me: a person's own page. Their profile, the works they saved from the
 * Library, and their account (passkeys, sign-in methods, two-step codes,
 * signing out and deleting it all, which is accountkit's AccountPanel).
 */
export default async function MePage() {
  if (!portalOpen()) notFound();
  const session = await getSession();
  if (!session) redirect("/sign-in?next=%2Fme");
  const user = session.user;

  const store = postgresPortalStore();
  const [profile, saved, accounts] = await Promise.all([
    store.profile(user.id).catch((): Profile => EMPTY_PROFILE),
    store.saved(user.id).catch(() => []),
    getAuth()
      .api.listUserAccounts({ headers: await headers() })
      .catch(() => [] as { providerId: string }[]),
  ]);
  const library: SavedEntry[] = saved.map((s) => ({ ...s, title: workTitle(s.workId) }));
  const email = isDeliverable(user.email) ? user.email : null;
  const avatar = avatarFor(profile.avatarInitial);
  const initials = initialsFor({ name: user.name });

  return (
    <main className="tx-page tx-me">
      <div className="tx-page-card">
        <p className="tx-notice-mark">
          <a href="/">{SITE.name}</a>
          {" · "}
          <a href="/ai">AI &amp; Models</a>
        </p>
        <header className="tx-me-head">
          {avatar ? (
            // A data: address drawn on the server (lib/profile.ts); nothing is fetched.
            // eslint-disable-next-line @next/next/no-img-element
            <img className="tx-avatar" src={avatar} alt="" width={56} height={56} />
          ) : (
            <span className="tx-avatar" aria-hidden="true">
              {initials || "·"}
            </span>
          )}
          <div>
            <h1>{user.name || "Your account"}</h1>
            {email && <p className="tx-hint">{email}</p>}
          </div>
        </header>

        <section className="tx-section" aria-labelledby="profile-title">
          <h2 id="profile-title">Profile</h2>
          <ProfileForm
            initial={{
              name: user.name ?? "",
              avatarInitial: profile.avatarInitial,
              languages: profile.languages,
            }}
          />
        </section>

        <section className="tx-section" id="machine" aria-labelledby="machine-title">
          <h2 id="machine-title">My Tlonix machine</h2>
          <MachineWorkbench initial={profile.preferences} />
        </section>

        <section className="tx-section" id="library" aria-labelledby="library-title">
          <h2 id="library-title">My library</h2>
          <MyLibrary initial={library} />
        </section>

        <section className="tx-section" aria-labelledby="account-title">
          <h2 id="account-title">Account</h2>
          <p className="tx-hint">
            Add a passkey and next time you sign in with your fingerprint, face or device PIN, no
            mail needed. Deleting your account deletes your profile, your saved works and every way
            of signing in, at once. The early-access list is separate: each of its mails carries its
            own removal link.
          </p>
          <PortalAccountPanel
            methods={portalMethods()}
            user={{
              name: user.name ?? "",
              email,
              emailVerified: Boolean(user.emailVerified),
              role: user.role ?? "customer",
              twoFactorEnabled: Boolean(user.twoFactorEnabled),
            }}
            linked={accounts.map((a) => a.providerId)}
          />
        </section>
      </div>
    </main>
  );
}
