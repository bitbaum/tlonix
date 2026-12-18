import { defaultSignupDeps, handleUnsubscribe, unsubscribePage } from "@/lib/routes/signup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleUnsubscribe(request, defaultSignupDeps());
}

export function GET(request: Request) {
  return unsubscribePage(request);
}
