import type { Metadata } from "next";
import { AiModelsClient } from "@/components/ai-models-page";
import { askLinks } from "@/lib/ai";
import { portalOpen } from "@/lib/portal";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `AI & Models · ${SITE.name}`,
  description: `Choose which model powers ${SITE.guide}: free open failover chain, your own API key across 10 providers, or offline Ollama on desktop.`,
};

export const dynamic = "force-dynamic";

export default function AiModelsPage() {
  const initialFreeModels = askLinks(process.env).map((l) => l.model);
  const hasPortal = portalOpen();

  return (
    <main className="tx-page tx-me">
      <div className="tx-page-card">
        <p className="tx-notice-mark">
          <a href="/">{SITE.name}</a>
          {" · "}
          <a href="/guide.html">{SITE.guide}</a>
          {hasPortal ? (
            <>
              {" · "}
              <a href="/me">Your account</a>
            </>
          ) : null}
        </p>
        <h1>AI &amp; Models</h1>
        <p className="tx-hint">
          {SITE.guide} is model-agnostic. Every visitor gets free models out of the box — signed in
          or signed out — and you can switch models or bring your own frontier API key at any time.
          Screenshots and files attached in chat are sent directly to your chosen model and never
          stored on disk.
        </p>

        <AiModelsClient initialFreeModels={initialFreeModels} />
      </div>
    </main>
  );
}
