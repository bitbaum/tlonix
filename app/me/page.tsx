import { initialsFor } from "@bitbaum/accountkit";
import { isDeliverable } from "@bitbaum/accountkit/auth";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { MyComputers } from "@/components/portal/my-computers";
import { MyLibrary, type SavedEntry } from "@/components/portal/my-library";
import { AccountShell, Group } from "@/components/portal/shell";
import { sessionFor } from "@/lib/auth";
import { postgresComputerStore } from "@/lib/computer-store";
import { computerLine } from "@/lib/computer-words";
import { workTitle } from "@/lib/library-works";
import { portalOpen } from "@/lib/portal";
import { EMPTY_PROFILE, postgresPortalStore, type Profile } from "@/lib/portal-store";
import { avatarFor } from "@/lib/profile";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `You · ${SITE.name}` };
export const dynamic = "force-dynamic";

/** Nobody's letter and nobody's picture yet: a person, not a dot. */
function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor">
      <circle cx="12" cy="8.5" r="3.75" strokeWidth="1.4" />
      <path
        d="M4.75 20c.7-3.9 3.6-6 7.25-6s6.55 2.1 7.25 6"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * /me: who a person is here, and what is theirs: the name the menu shows,
 * their picture, their computers, and the works they saved from the Library.
 * The name, the picture, signing in and leaving are on /me/account; the
 * configuration is /machine.
 */
export default async function MePage() {
  if (!portalOpen()) notFound();
  // Not getSession: that answers "nobody" when the database does not, and a
  // person who is signed in would be asked to sign in (app/error.tsx says it).
  const session = await sessionFor(await headers());
  if (!session) redirect("/sign-in?next=%2Fme");
  const user = session.user;

  const store = postgresPortalStore();
  const machines = postgresComputerStore();
  const [profile, saved, computers, setups] = await Promise.all([
    store.profile(user.id).catch((): Profile => EMPTY_PROFILE),
    store.saved(user.id).catch(() => null),
    machines.list(user.id).catch(() => null),
    machines.countSetups(user.id).catch(() => 0),
  ]);
  const now = new Date();
  const library: SavedEntry[] | null =
    saved && saved.map((s) => ({ ...s, title: workTitle(s.workId) }));
  const email = isDeliverable(user.email) ? user.email : null;
  const avatar = user.image || avatarFor(profile.avatarInitial);
  const initials = initialsFor({ name: user.name });

  return (
    <AccountShell current="you" signedIn portal title="You">
      <div className="tx-me-head">
        {avatar ? (
          // The person's own small picture (accountkit), or their letter; nothing is fetched from elsewhere.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="tx-avatar" src={avatar} alt="" width={56} height={56} />
        ) : (
          <span className="tx-avatar" aria-hidden="true">
            {initials || <PersonIcon />}
          </span>
        )}
        <div>
          <p className="tx-me-name">{user.name || "No name yet"}</p>
          {email && <p className="tx-hint">{email}</p>}
        </div>
        <a className="tx-btn" href="/me/account">
          {user.name || user.image ? "Change" : "Add a name and a picture"}
        </a>
      </div>

      <Group title="Your computers" id="computers">
        {computers ? (
          <MyComputers initial={computers.map((c) => computerLine(c, now))} setups={setups} />
        ) : (
          <p className="tx-hint">
            Your computers could not be read just now. They are still linked; try again in a minute.
          </p>
        )}
      </Group>

      <Group title="Saved from the Library" id="library">
        {library ? (
          <MyLibrary initial={library} />
        ) : (
          <p className="tx-hint">
            Your saved works could not be read just now. They are still kept; try again in a minute.
          </p>
        )}
      </Group>
    </AccountShell>
  );
}
