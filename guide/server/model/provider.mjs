// A provider turns words into catalogue tool calls and a short answer. The
// interface is three methods, so a local model (Ollama) or an API key can
// take the Claude CLI's place without the window noticing:
//
//   warm()                      get ready (start a process, load a model)
//   ask(text, onEvent) -> {ok, text, firstToken, ms, error?}
//                               onEvent({type:"text", text}) while streaming,
//                               onEvent({type:"tool", name, input}) per tool call
//   stop()                      stop the current answer
//
// Tools are executed by the guide service (model/tools.mjs), never by the
// provider itself.

import { ClaudeCli } from "./claude-cli.mjs";

class NoModel {
  warm() {}
  async ask(text, onEvent) {
    const msg = "No model is set up yet, so I can only find settings by their names. Everything above still works.";
    onEvent({ type: "text", text: msg });
    return { ok: true, text: msg };
  }
  stop() {}
}

export function makeProvider(kind, opts) {
  switch (kind) {
    case "claude-cli":
      return new ClaudeCli(opts);
    case "none":
      return new NoModel();
    default:
      throw new Error(`unknown provider "${kind}" (claude-cli or none; ollama and api keys are next)`);
  }
}
