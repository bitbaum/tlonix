import type { Metadata } from "next";
import { MachineMaker } from "@/components/portal/machine-maker";
import { AccountShell } from "@/components/portal/shell";
import { getSession } from "@/lib/auth";
import { portalOpen } from "@/lib/portal";
import { postgresPortalStore } from "@/lib/portal-store";
import type { MachinePrefs } from "@/lib/profile";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Set up a computer · ${SITE.name}` };
export const dynamic = "force-dynamic";

/**
 * /machine: a few choices, and the lines they come to. Open to everybody;
 * somebody signed in finds the choices they kept.
 */
export default async function MachinePage() {
  const portal = portalOpen();
  const session = portal ? await getSession().catch(() => null) : null;
  let initial: MachinePrefs | null = null;
  if (session) {
    initial = await postgresPortalStore()
      .profile(session.user.id)
      .then((profile) => profile.preferences)
      .catch(() => null);
  }
  return (
    <AccountShell
      current="machine"
      signedIn={Boolean(session)}
      portal={portal}
      title="Set up a computer"
      lede="Choose, and copy the lines into your configuration. Every line is an option Tlonix has."
    >
      <MachineMaker initial={initial} signedIn={Boolean(session)} />
    </AccountShell>
  );
}
