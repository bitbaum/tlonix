import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { LinkForm } from "@/components/portal/link-form";
import { AccountShell, Group } from "@/components/portal/shell";
import { getSession } from "@/lib/auth";
import { portalOpen } from "@/lib/portal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Link a computer · ${SITE.name}` };
export const dynamic = "force-dynamic";

/**
 * /link: where the owner types the code a computer shows. What the computer
 * will tell the account is said here in full, before the yes, and it is the
 * same list lib/computers.ts enforces.
 */
export default async function LinkPage({
  searchParams,
}: {
  searchParams: Promise<{ loki?: string | string[] }>;
}) {
  if (!portalOpen()) notFound();
  const session = await getSession();
  if (!session) {
    // The code stands behind the "#", which the browser takes along (components/portal/keep-link.tsx).
    const back = (await searchParams).loki === "1" ? "/link?loki=1" : "/link";
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  }

  return (
    <AccountShell
      current="computers"
      signedIn
      portal
      title="Link a computer"
      lede="See your computers from anywhere, and make a new one like one you have. Tlonix works the same without this."
    >
      <section className="tx-group">
        <LinkForm />
      </section>

      <Group title="What it will tell your account">
        <ul className="tx-plain">
          <li>The name you give it here.</li>
          <li>Its version of Tlonix.</li>
          <li>How its updates are going, and when its version was put in.</li>
        </ul>
        <p className="tx-card-note">
          That is all, once an hour while you are logged in there. Not where it is, and no list of
          your programs or files. It gets a key of its own that cannot sign in as you, and Unlink
          takes the key away.
        </p>
      </Group>
    </AccountShell>
  );
}
