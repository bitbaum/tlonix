import { defaultTranscribeDeps, handleTranscribe } from "@/lib/routes/transcribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handleTranscribe(request, defaultTranscribeDeps());
}
