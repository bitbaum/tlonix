import { describe, expect, it } from "vitest";
import { suggestTlonixScreens } from "./screens";

describe("suggestTlonixScreens", () => {
  it("suggests relevant pages and skips the currently open page", () => {
    const res = suggestTlonixScreens("How do I install Tlonix on a laptop?", "/index.html");
    expect(res.length).toBeGreaterThan(0);
    expect(res.some((s) => s.id === "install")).toBe(true);

    const onInstall = suggestTlonixScreens("How do I install Tlonix?", "/install.html");
    expect(onInstall.some((s) => s.id === "install")).toBe(false);
  });

  it("preserves locale prefix for translated pages", () => {
    const res = suggestTlonixScreens("install guide", "/de/index.html");
    const install = res.find((s) => s.id === "install");
    expect(install?.href).toBe("/de/install.html");
  });

  it("suggests apps, sovereignty, and music pages for relevant queries", () => {
    const apps = suggestTlonixScreens("How do I run Photoshop or Kitty and Zellij?", "/index.html");
    expect(apps.some((s) => s.id === "apps")).toBe(true);

    const sov = suggestTlonixScreens(
      "Where are my backups kept if my laptop is lost, and what about SimpleX or IPFS?",
      "/index.html",
    );
    expect(sov.some((s) => s.id === "sovereignty")).toBe(true);

    const music = suggestTlonixScreens("Where is the free music listening room?", "/index.html");
    expect(music.some((s) => s.id === "music")).toBe(true);
  });
});
