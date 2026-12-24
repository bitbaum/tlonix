import { initialsFor } from "@bitbaum/accountkit";
import { isDeliverable } from "@bitbaum/accountkit/auth";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MyComputers } from "@/components/portal/my-computers";
import { MyLibrary, type SavedEntry } from "@/components/portal/my-library";
import { ProfileForm } from "@/components/portal/profile-form";
import { AccountShell, Group } from "@/components/portal/shell";
import { getSession } from "@/lib/auth";
import { postgresComputerStore } from "@/lib/computer-store";
import { computerLine } from "@/lib/computer-words";
import { workTitle } from "@/lib/library-works";
import { portalOpen } from "@/lib/portal";
import { EMPTY_PROFILE, postgresPortalStore, type Profile } from "@/lib/portal-store";
import { avatarFor } from "@/lib/profile";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `You · ${SITE.name}` };
export const dynamic = "force-dynamic";

/**
 * /me: who a person is here, and what is theirs: the name the menu shows,
 * the letter on their avatar, and the works they saved from the Library.
 * Signing in and leaving are on /me/account; the configuration is /machine.
 */
export default async function MePage() {
  if (!portalOpen()) notFound();
  const session = await getSession();
  if (!session) redirect("/sign-in?next=%2Fme");
  const user = session.user;

  const store = postgresPortalStore();
  const machines = postgresComputerStore();
  const [profile, saved, computers, setups] = await Promise.all([
    store.profile(user.id).catch((): Profile => EMPTY_PROFILE),
    store.saved(user.id).catch(() => []),
    machines.list(user.id).catch(() => []),
    machines.countSetups(user.id).catch(() => 0),
  ]);
  const now = new Date();
  const library: SavedEntry[] = saved.map((s) => ({ ...s, title: workTitle(s.workId) }));
  const email = isDeliverable(user.email) ? user.email : null;
  const avatar = avatarFor(profile.avatarInitial);
  const initials = initialsFor({ name: user.name });

  return (
    <AccountShell current="you" signedIn portal title="You">
      <div className="tx-me-head">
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
          <p className="tx-me-name">{user.name || "No name yet"}</p>
          {email && <p className="tx-hint">{email}</p>}
        </div>
      </div>

      <Group title="Your name here">
        <ProfileForm initial={{ name: user.name ?? "", avatarInitial: profile.avatarInitial }} />
      </Group>

      <Group title="Your computers" id="computers">
        <MyComputers initial={computers.map((c) => computerLine(c, now))} setups={setups} />
      </Group>

      <Group title="Saved from the Library" id="library">
        <MyLibrary initial={library} />
      </Group>
    </AccountShell>
  );
}
