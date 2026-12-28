import { defaultOwnDeps, handleForget, handleOwn } from "@/lib/routes/own";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleOwn(request, defaultOwnDeps());
}

export function DELETE(request: Request) {
  return handleForget(request, defaultOwnDeps());
}
