import type { Metadata } from "next";
import { AskPanel } from "@/components/ask-panel";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Ask ${SITE.guide} · ${SITE.name}` };

/**
 * The Ask panel: the guide's chat, made to sit in a frame on the site's pages
 * (client/ask-loader.js opens it) and usable alone at /ask/embed.
 *
 *   ?theme=day|night   the ground to start on (the page keeps it in step after)
 *   ?name=...          what the visitor calls the guide
 *   ?route=...         the page it is opened on, for the questions it offers
 *   ?q=...             a question to ask at once
 */
type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function AskEmbedPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AskPanel
      initialName={one(query.name)}
      initialQuestion={one(query.q)}
      initialRoute={one(query.route)}
    />
  );
}
