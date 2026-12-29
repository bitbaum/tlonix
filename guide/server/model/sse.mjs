// Answers as they are written. Both kinds of online API send server-sent
// events; what arrives is put together to the same message they would have
// sent whole, so the rest of the turn does not know the difference. A server
// that ignores the wish to stream answers whole, and that is read as well.

/** The JSON of each `data:` line of a response. */
export async function* events(body) {
  const decoder = new TextDecoder();
  let buf = "";
  const read = (line) => {
    const m = /^data:\s?(.*)$/.exec(line.trim());
    return m && m[1] && m[1] !== "[DONE]" ? JSON.parse(m[1]) : null;
  };
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const ev = read(buf.slice(0, nl));
      buf = buf.slice(nl + 1);
      if (ev) yield ev;
    }
  }
  const last = read(buf);
  if (last) yield last;
}

const streams = (r) => /event-stream/i.test(r.headers?.get?.("content-type") || "");
const failed = (e) => Object.assign(new Error("the provider broke off"), { detail: JSON.stringify(e), code: e?.code ?? e?.type });
export const httpFailure = (response, detail, error = new Error(`the provider answered ${response.status}`)) =>
  Object.assign(error, { status: response.status, headers: response.headers, detail });

export const failureFields = (e) => ({ error: e.message, status: e.status, headers: e.headers, detail: e.detail, code: e.code });

/** Anthropic's Messages API: { content, stop_reason, usage }. `text` hears each piece. */
export async function anthropicMessage(r, text) {
  if (!streams(r)) {
    const res = await r.json();
    if (res.error) throw failed(res.error);
    for (const b of res.content || []) if (b.type === "text" && b.text) text(b.text);
    return res;
  }
  const content = [];
  const json = [];
  let stop_reason = null;
  let usage = null;
  let model;
  for await (const ev of events(r.body)) {
    if (ev.type === "error") throw failed(ev.error);
    if (ev.type === "message_start") model = ev.message?.model;
    if (ev.type === "message_start" || ev.type === "message_delta") usage = { ...usage, ...(ev.message?.usage ?? ev.usage) };
    if (ev.type === "message_delta") stop_reason = ev.delta?.stop_reason ?? stop_reason;
    if (ev.type === "content_block_start") content[ev.index] = { ...ev.content_block };
    const b = content[ev.index];
    if (ev.type === "content_block_start" && b.type === "text" && b.text) text(b.text);
    if (ev.type === "content_block_stop" && json[ev.index]) {
      try {
        b.input = JSON.parse(json[ev.index]);
      } catch {
        b.input = {}; // cut off: the turn sees it by its stop reason
      }
    }
    if (ev.type !== "content_block_delta" || !b) continue;
    const d = ev.delta;
    if (d.type === "text_delta") {
      b.text = (b.text || "") + d.text;
      text(d.text);
    } else if (d.type === "input_json_delta") json[ev.index] = (json[ev.index] || "") + d.partial_json;
    else if (d.type === "citations_delta") b.citations = [...(b.citations || []), d.citation];
    else if (d.type === "thinking_delta") b.thinking = (b.thinking || "") + d.thinking;
    else if (d.type === "signature_delta") b.signature = (b.signature || "") + d.signature;
  }
  if (!stop_reason) throw new Error("the answer broke off before its end");
  return { content: content.filter((b) => b && !(b.type === "text" && !b.text)), stop_reason, usage, model };
}

/** An OpenAI-compatible chat completion: { model, usage, choices: [{ message, finish_reason }] }. */
export async function openAiMessage(r, text) {
  if (!streams(r)) {
    const res = await r.json();
    if (res.error) throw failed(res.error);
    const said = res.choices?.[0]?.message?.content;
    if (typeof said === "string" && said) text(said);
    return res;
  }
  let content = "";
  let model;
  let finish_reason = null;
  let usage = null;
  const calls = [];
  for await (const ev of events(r.body)) {
    if (ev.error) throw failed(ev.error);
    model = ev.model || model;
    usage = ev.usage || usage; // in the last piece, which has no words
    const c = ev.choices?.[0];
    if (!c) continue;
    finish_reason = c.finish_reason ?? finish_reason;
    if (typeof c.delta?.content === "string" && c.delta.content) {
      content += c.delta.content;
      text(c.delta.content);
    }
    for (const t of c.delta?.tool_calls || []) {
      // Some servers leave out the number: a new id is a new call, else it goes on.
      const at = t.index ?? (t.id && !calls.some((x) => x?.id === t.id) ? calls.length : Math.max(0, calls.length - 1));
      const call = (calls[at] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
      if (t.id) call.id = t.id;
      if (t.function?.name) call.function.name = t.function.name;
      if (t.function?.arguments) call.function.arguments += t.function.arguments;
    }
  }
  if (!finish_reason && !content && !calls.length) throw new Error("the provider returned an empty response");
  if (!finish_reason) throw new Error("the answer broke off before its end");
  const whole = calls.filter(Boolean);
  return { model, usage, choices: [{ message: { role: "assistant", content: content || null, ...(whole.length ? { tool_calls: whole } : {}) }, finish_reason }] };
}
