// Where Qt's own tools are, for the tools that exercise the desktop path (qml-parity.mjs, qt-render.mjs).
// Nothing is installed: a tool is taken from $WORLDS_QT_BIN (a directory, or several separated by ":"),
// else from PATH, else built with nix from the flake in $WORLDS_QT_FLAKE (default "nixpkgs"; point it
// at the system's own package set, e.g. "/etc/nixos#nixosConfigurations.<host>.pkgs", to test the
// very Qt the desktop runs).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const PKG = { qml: "kdePackages.qtdeclarative", qsb: "kdePackages.qtshadertools" };
const cache = new Map();
const nixOut = (attr) => {
  if (!cache.has(attr)) {
    const flake = process.env.WORLDS_QT_FLAKE || "nixpkgs";
    try { cache.set(attr, execFileSync("nix", ["build", "--no-link", "--print-out-paths", flake.includes("#") ? `${flake}.${attr}` : `${flake}#${attr}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n")[0]); } catch { cache.set(attr, null); }
  }
  return cache.get(attr);
};
// the path of a Qt tool ("qml", "qsb"), or null
export function qtTool(name) {
  for (const dir of (process.env.WORLDS_QT_BIN || "").split(":").filter(Boolean)) if (existsSync(join(dir, name))) return join(dir, name);
  const which = spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout.trim();
  if (which) return which;
  const out = nixOut(PKG[name]);
  return out && existsSync(join(out, "bin", name)) ? join(out, "bin", name) : null;
}
// a store path of another package from the same flake (xvfb, mesa), or null
export const nixPackage = (attr) => nixOut(attr);
