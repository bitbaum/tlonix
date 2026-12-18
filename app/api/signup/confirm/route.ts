import { defaultSignupDeps, handleConfirm } from "@/lib/routes/signup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleConfirm(request, defaultSignupDeps());
}
