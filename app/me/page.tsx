import type { Metadata } from "next";
import { PortalAccountPanel } from "@/components/portal/auth-screens";
import { AccountShell } from "@/components/portal/shell";
import { SITE } from "@/lib/site";
import { me } from "./person";

export const metadata: Metadata = { title: `Account · ${SITE.name}` };
export const dynamic = "force-dynamic";

/**
 * /me: the first page of the settings (components/portal/shell.tsx): the name
 * and picture, signing out, and deleting the account. On a phone the list of
 * the other sections stands above it.
 */
export default async function MePage() {
  const person = await me("/me");
  return (
    <AccountShell current="account" signedIn portal title="Account">
      <div className="tx-account">
        <PortalAccountPanel {...person} path="/me" sections={["profile", "leave"]} />
        <p className="tx-card-note">
          Deleting your account deletes your name and picture here, your saved works, your kept
          choices and every way of signing in, at once. The early-access list is separate: each of
          its mails carries its own removal link.
        </p>
      </div>
    </AccountShell>
  );
}
