import type { Metadata } from "next";
import { MyComputers } from "@/components/portal/my-computers";
import { AccountShell, Group } from "@/components/portal/shell";
import { postgresComputerStore } from "@/lib/computer-store";
import { computerLine } from "@/lib/computer-words";
import { SITE } from "@/lib/site";
import { signedIn } from "../person";

export const metadata: Metadata = { title: `Your computers · ${SITE.name}` };
export const dynamic = "force-dynamic";

/** /me/computers: the computers linked to the account, and how each is doing. */
export default async function ComputersPage() {
  const user = await signedIn("/me/computers");
  const machines = postgresComputerStore();
  const [computers, setups] = await Promise.all([
    machines.list(user.id).catch(() => null),
    machines.countSetups(user.id).catch(() => 0),
  ]);
  const now = new Date();
  return (
    <AccountShell current="computers" signedIn portal title="Your computers">
      <Group id="computers">
        {computers ? (
          <MyComputers initial={computers.map((c) => computerLine(c, now))} setups={setups} />
        ) : (
          <p className="tx-hint">
            Your computers could not be read just now. They are still linked; try again in a minute.
          </p>
        )}
      </Group>
    </AccountShell>
  );
}
