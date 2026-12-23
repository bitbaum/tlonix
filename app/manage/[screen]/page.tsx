import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { screenOf } from "@bitbaum/adminkit";
import { SITE } from "@/lib/site";
import { Office, type Query } from "../office";

export const metadata: Metadata = { title: `Manage · ${SITE.name}` };
export const dynamic = "force-dynamic";

export default async function ManageScreen({
  params,
  searchParams,
}: {
  params: Promise<{ screen: string }>;
  searchParams: Query;
}) {
  const screen = screenOf([(await params).screen]);
  if (!screen) notFound();
  return <Office screen={screen} query={searchParams} />;
}
