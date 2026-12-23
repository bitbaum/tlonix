import { NextResponse, type NextRequest } from "next/server";
import { unsatisfiableRange } from "./lib/range";
import sizes from "./lib/site-files.generated.json";

/**
 * Two answers the website's files owe a client and Next's file server does
 * not give by itself (it turns both into a 500):
 *
 *  - 405 for anything but GET and HEAD. Nothing outside /api/ takes a POST,
 *    except the back office's own forms (/manage), which check who is asking.
 *  - 416 for a byte range that starts past the end of the file.
 *
 * Everything else passes through untouched. Nothing here reads, logs or
 * stores anything about the visitor.
 */
const SIZES: Record<string, number> = sizes;

export default function proxy(request: NextRequest) {
  const form = request.method === "POST" && /^\/manage(\/|$)/.test(request.nextUrl.pathname);
  if (request.method !== "GET" && request.method !== "HEAD" && !form) {
    return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const range = request.headers.get("range");
  if (range) {
    let path = request.nextUrl.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // Not a path of ours; the file server will say so.
    }
    const size = Object.hasOwn(SIZES, path) ? SIZES[path] : undefined;
    if (size !== undefined && unsatisfiableRange(range, size)) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" },
      });
    }
  }
  return NextResponse.next();
}

export const config = {
  // The API speaks for itself (each route answers its own methods), and
  // Next's own chunks are not the website's files.
  matcher: ["/((?!api/|_next/).*)"],
};
