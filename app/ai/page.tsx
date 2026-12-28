import type { Metadata } from "next";
import { AiModelsClient } from "@/components/ai-models-page";
import { AccountShell } from "@/components/portal/shell";
import { askLinks } from "@/lib/ai";
import { getSession } from "@/lib/auth";
import { portalOpen } from "@/lib/portal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Models · ${SITE.name}`,
  description: `Which model answers when you ask ${SITE.guide} on this website: the free ones, or a stronger one on your own bill.`,
};

export const dynamic = "force-dynamic";

export default async function AiModelsPage() {
  const initialFreeModels = askLinks(process.env).map((l) => l.model);
  const portal = portalOpen();
  const session = portal ? await getSession().catch(() => null) : null;

  return (
    <AccountShell
      current="models"
      signedIn={Boolean(session)}
      portal={portal}
      title="Models"
      lede={`Which model answers when you ask ${SITE.guide} on this website. It costs nothing and needs no account; the choice is kept in this browser.`}
    >
      <AiModelsClient initialFreeModels={initialFreeModels} />
    </AccountShell>
  );
}
