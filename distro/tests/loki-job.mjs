// A whole piece of work from Loki, on a computer where the agent runs already:
// a stand-in for Loki hands the real agent one task, the agent opens a
// terminal, starts the helper in it, types the task and says how it went.
// The helper is a stand-in too (claude-stand-in.sh): no account and no model.
//
//   node loki-job.mjs FOLDER      # LOKI_PORT, else 8799
import http from "node:http";

const dir = process.argv[2];
const tab = "shop";
const id = `job-${process.pid}-${Date.now()}`;
const said = [];
let given = 0;
let done;
const answer = new Promise((r) => (done = r));

const server = http.createServer(async (req, res) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  const url = new URL(req.url, "http://x");
  const json = (value) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (url.pathname === "/api/control/commands" && !given++) {
    const prompt = "DO-THE-JOB";
    return json({ command: { id, type: "dispatch", payload: { tab, dir, agent: "claude", prompt } } });
  }
  if (req.method === "PATCH") {
    said.push({ path: url.pathname, ...JSON.parse(text || "{}") });
    if (url.pathname.endsWith(id)) done(said.at(-1));
  }
  json({ ok: true, command: null });
});
server.listen(Number(process.env.LOKI_PORT ?? 8799), "127.0.0.1");

const late = setTimeout(() => done({ ok: false, error: `no answer; the agent asked for work ${given} times` }), 150_000);
const got = await answer;
clearTimeout(late);
console.log(JSON.stringify(got));
server.close();
server.closeAllConnections();
process.exit(got.ok ? 0 : 1);
