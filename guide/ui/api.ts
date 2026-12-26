// The window's line to the guide service. The token arrives once, in the
// address's fragment, and is sent as a header on every call; it is never put
// in a URL the service sees.

const fromHash = new URLSearchParams(location.hash.slice(1)).get("t");
if (fromHash) {
  sessionStorage.setItem("guide-token", fromHash);
  history.replaceState(null, "", location.pathname + location.search);
}
const TOKEN = fromHash || sessionStorage.getItem("guide-token") || "";

export async function api<T = any>(path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-guide-token": TOKEN, ...(body instanceof FormData ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data && typeof data === "object" && "error" in data && data.error)) throw new Error(data?.error || `HTTP ${res.status}`);
  return data as T;
}

/** Read a server-sent event stream from fetch (EventSource cannot send the token). */
export async function stream(path: string, body: unknown, onEvent: (event: string, data: any) => void, signal?: AbortSignal) {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "x-guide-token": TOKEN, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  // A refusal ("still answering the last one") comes as one answer, not as a stream.
  if (!res.ok || !res.body || !res.headers.get("content-type")?.startsWith("text/event-stream")) {
    const said = await res.json().catch(() => null);
    throw new Error(said?.error || `HTTP ${res.status}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let carry = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    carry += dec.decode(value, { stream: true });
    let i: number;
    while ((i = carry.indexOf("\n\n")) !== -1) {
      const block = carry.slice(0, i);
      carry = carry.slice(i + 2);
      let ev = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) ev = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (data) onEvent(ev, JSON.parse(data));
    }
  }
}

export async function transcribe(audio: Blob, locale?: string): Promise<string> {
  const form = new FormData();
  form.append("audio", audio, "speech.webm");
  if (locale) form.append("locale", locale);
  const r = await api<{ text: string }>("/api/transcribe", form);
  return r.text;
}

/** How long ago, in words. */
export function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
}
