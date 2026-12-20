import loader from "@/lib/account-loader.generated.json";
import { portalOpen } from "@/lib/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every page includes this script. While the portal is off it is empty, so the
// page asks the server nothing; once it is open it is client/account-loader.js.
const OFF = "/* The Tlonix portal is not open. */\n";

export function GET() {
  return new Response(portalOpen() ? loader.source : OFF, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
