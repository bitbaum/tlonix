import { SITE } from "@/lib/site";

/** A JSON answer that no cache may keep. */
export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/**
 * A request's JSON body, or null when it is not JSON or is larger than
 * `maxBytes`. Read as text first so the size is checked on what was actually
 * sent, not on a header a client chose.
 */
export async function readJson(request: Request, maxBytes: number): Promise<unknown | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  let text: string;
  try {
    text = await request.text();
  } catch {
    return null;
  }
  if (Buffer.byteLength(text) > maxBytes) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * The site's own origin, for links in mail. From configuration, never from the
 * request: a Host header is the sender's to choose, and a confirmation link
 * built from it could be pointed at somebody else's server.
 */
export function publicOrigin(env: Record<string, string | undefined> = process.env): string {
  const configured = env.APP_URL?.trim();
  if (configured && /^https?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  return SITE.url;
}
