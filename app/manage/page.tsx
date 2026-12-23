import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { Office, type Query } from "./office";

export const metadata: Metadata = { title: `Manage · ${SITE.name}` };
export const dynamic = "force-dynamic";

export default function ManagePage({ searchParams }: { searchParams: Query }) {
  return <Office screen="overview" query={searchParams} />;
}
