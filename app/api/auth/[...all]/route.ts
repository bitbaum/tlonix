import { GET as authGet, POST as authPost } from "@/lib/auth";
import { notFound, portalOpen } from "@/lib/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// accountkit's routes (sign-in link, passkeys, OrangeCat, sign-out, deleting
// the account), behind the portal's switch: with it off they do not exist.
export function GET(request: Request) {
  return portalOpen() ? authGet(request) : notFound();
}

export function POST(request: Request) {
  return portalOpen() ? authPost(request) : notFound();
}
