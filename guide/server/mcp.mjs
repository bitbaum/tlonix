#!/usr/bin/env node
// A Model Context Protocol server over stdio that offers the model the
// catalogue's tools and nothing else. It holds no state and no power of its
// own: each call is passed to the running guide service over its private
// socket ($XDG_RUNTIME_DIR, mode 0600), which validates it like any other.

import { readFileSync } from "node:fs";
import { request } from "node:http";
import { createInterface } from "node:readline";
import { TOOLS } from "./model/tools.mjs";

const SOCKET = process.env.TLONIX_GUIDE_SOCKET;
// Read from its file (mode 0600): what is said to Claude Code about this server
// stands on a command line, and those can be read by everyone on the computer.
const TOKEN = readFileSync(process.env.TLONIX_GUIDE_TOKEN_FILE, "utf8").trim();

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function callService(name, args) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ name, args, session: process.env.TLONIX_GUIDE_MCP_SESSION });
    const req = request(
      { socketPath: SOCKET, path: "/mcp/call", method: "POST", headers: { "content-type": "application/json", "x-guide-token": TOKEN, host: "localhost" } },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error(`bad answer from the guide (${res.statusCode})`));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  if (id === undefined) return; // notifications
  try {
    if (method === "initialize") {
      send({ jsonrpc: "2.0", id, result: { protocolVersion: params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "virgil", version: "0.1.0" } } });
    } else if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    } else if (method === "tools/call") {
      const r = await callService(params.name, params.arguments || {});
      // A picture (look_at_screen), or several, goes to the model as an image, the rest as text.
      const out = r.result ?? { error: r.error };
      const content = [];
      if (out?.image) {
        const { image, ...rest } = out;
        content.push(...[image].flat().map((i) => ({ type: "image", data: i.data, mimeType: i.mimeType })), { type: "text", text: JSON.stringify(rest) });
      } else content.push({ type: "text", text: JSON.stringify(out) });
      send({ jsonrpc: "2.0", id, result: { content, isError: Boolean(r.error) } });
    } else if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
    } else {
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: `no method ${method}` } });
    }
  } catch (e) {
    send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e.message }], isError: true } });
  }
});
