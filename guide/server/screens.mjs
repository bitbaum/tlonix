// Opens a page of System Settings, so a person sees where a change was made
// and what else is there. The page's name comes from the catalogue only.
import { spawn } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { delimiter, join } from "node:path";

// The service's own PATH need not hold the desktop's programs.
const USUAL = ["/run/current-system/sw/bin", "/usr/bin"];

async function program(env) {
  for (const dir of [...(env.PATH || "").split(delimiter), ...USUAL].filter(Boolean)) {
    const file = join(dir, "systemsettings");
    if (await access(file, constants.X_OK).then(() => true, () => false)) return file;
  }
  throw new Error("System Settings is not on this computer");
}

/** `id` is a setting; returns the place it is in. */
export async function openScreen(catalogue, id, { env = process.env, start = spawn } = {}) {
  const place = catalogue.placeOf.get(id);
  if (!place) throw new Error(`no setting called ${id}`);
  if (!place.screen) throw new Error(`${place.name} has no page in System Settings; Virgil's window shows it`);
  const child = start(await program(env), [place.screen], { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
  return place;
}
