import { defineBackOffice, prepared, type Provider } from "@bitbaum/adminkit";
import { numbersScreen, usageReport } from "@bitbaum/adminkit/numbers";
import { Numbers } from "@bitbaum/adminkit/numbers/react";
import { backOfficePage } from "@bitbaum/adminkit/react";
import { notFound } from "next/navigation";
import { askAvailable } from "@/lib/ai";
import { isDatabaseConfigured } from "@/lib/db/client";
import { publicOrigin } from "@/lib/http";
import { mailConfigured } from "@/lib/mail";
import { access, caller, signedIn } from "@/lib/manage/access";
import { interest, machines } from "@/lib/manage/data";
import { usageFacts } from "@/lib/manage/usage";
import { buildCommit } from "@/lib/release";
import { probeSignups } from "@/lib/signup-store";
import { SITE } from "@/lib/site";
import { invite, remove, revoke } from "./actions";

const office = defineBackOffice({ product: SITE.name, screens: [numbersScreen(SITE.name)] });
const BASE = "/manage";

export type Query = Promise<Record<string, string | string[] | undefined>>;

const mail: Provider = async () =>
  mailConfigured()
    ? []
    : [
        {
          id: "health:mail",
          area: "health",
          urgency: "now",
          title: "Tlonix cannot send mail.",
          detail: "Sign-in links and confirmations need it.",
          act: { label: "See what works", href: "health" },
        },
      ];

/**
 * The back office: adminkit's five screens over what Tlonix keeps. Two routes
 * render it (./page.tsx and ./[screen]/page.tsx) and not one catch-all:
 * next.config.ts rewrites a single-segment address to the site's .html file
 * unless a page with exactly that address exists.
 */
export async function Office({ screen, query }: { screen: string; query: Query }) {
  // The owner's first visit makes them the admin, once.
  await access.claimFirstAdmin(await signedIn()).catch(() => false);
  const search = await query;
  const page = await backOfficePage({
    office,
    screen,
    who: await caller(),
    base: BASE,
    leads: {
      inbox: "What people said they would run it on. Without their addresses.",
      money: "How many people are waiting. Nothing is sold yet.",
      numbers: `How many people sign up, how many use ${SITE.name} and what for. Never who they are.`,
    },
    overview: async () => {
      const [actions, people] = await Promise.all([prepared([mail]), interest().catch(() => null)]);
      return {
        actions,
        all: search.all === "1",
        welcome: search.welcome === "1",
        trends: people
          ? [
              {
                label: "Early-access sign-ups",
                now: people.signups.now,
                before: people.signups.before,
              },
              { label: "New accounts", now: people.accounts.now, before: people.accounts.before },
            ]
          : [],
        emptyAction: { label: "See what people want to run it on", href: "inbox" },
      };
    },
    inbox: async () => ({
      items: (await machines()).map((m) => ({
        id: m.id,
        receivedAt: m.at,
        from: m.machine,
        byline: m.confirmed ? "Address confirmed" : "Address not confirmed yet",
        kind: "Wants to run Tlonix on",
        done: false,
      })),
      emptyAction: { label: "Where people sign up", href: "/" },
    }),
    people: async () => {
      const [managers, pending, events] = await Promise.all([
        access.managers(),
        access.pendingInvites(),
        access.recentEvents(15),
      ]);
      const fresh = typeof search.invite === "string" ? search.invite : null;
      return {
        managers,
        pending,
        events,
        invite,
        revoke,
        remove,
        ...(fresh ? { fresh: `${publicOrigin()}${BASE}/join?t=${encodeURIComponent(fresh)}` } : {}),
      };
    },
    health: async () => ({
      checks: [
        { id: "site", ok: true },
        { id: "data", ok: (await probeSignups(isDatabaseConfigured())) === "up" },
        { id: "mail", ok: mailConfigured() },
        { id: "chat", ok: askAvailable(process.env) },
      ],
      support: {
        version: buildCommit() ?? undefined,
        errors: [],
        links: [{ label: "The health check", href: "/api/health" }],
      },
    }),
    money: async () => {
      const people = await interest().catch(() => null);
      return {
        figures: people && [
          { label: "On the early-access list", value: people.signups.all },
          { label: "Of them, confirmed", value: people.confirmed },
          { label: "Accounts", value: people.accounts.all },
        ],
        links: [
          {
            title: "The website",
            body: "Nothing is sold yet, so these are the figures there are.",
            href: "/",
          },
        ],
      };
    },
    own: {
      numbers: async () => {
        const facts = await usageFacts().catch(() => null);
        // docs/privacy.md: the people who run Tlonix see how many, not who.
        return <Numbers report={facts && usageReport(facts, new Date())} base={BASE} who={false} />;
      },
    },
  });
  if (!page) notFound();
  return <main className="tx-manage">{page}</main>;
}
