import type { Metadata } from "next";
import { PortalAccountPanel } from "@/components/portal/auth-screens";
import { AccountShell } from "@/components/portal/shell";
import { SITE } from "@/lib/site";
import { me } from "../person";

export const metadata: Metadata = { title: `Security · ${SITE.name}` };
export const dynamic = "force-dynamic";

/** /me/security: how a person signs in, passkeys, two-step codes, and other devices. */
export default async function SecurityPage() {
  const person = await me("/me/security");
  return (
    <AccountShell current="security" signedIn portal title="Security">
      <div className="tx-account">
        <PortalAccountPanel
          {...person}
          path="/me/security"
          sections={["methods", "passkeys", "twoFactor", "devices"]}
        />
      </div>
    </AccountShell>
  );
}
