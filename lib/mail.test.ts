import { describe, expect, it } from "vitest";
import { publicOrigin } from "./http";
import { confirmationMail, listedMail, signupLinks } from "./mail";

const TOKEN = "t".repeat(43);

describe("the confirmation mail", () => {
  const mail = confirmationMail("https://tlonix.example", TOKEN);

  it("links to the page with the button, in both the html and the text", () => {
    const link = `https://tlonix.example/signup/confirm?token=${TOKEN}`;
    expect(mail.html).toContain(link);
    expect(mail.text).toContain(link);
  });
  it("carries a way out a mail program can press by itself (RFC 8058)", () => {
    expect(mail.headers["List-Unsubscribe"]).toContain(
      `<https://tlonix.example/api/signup/unsubscribe?token=${TOKEN}>`,
    );
    expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mail.text).toContain(`https://tlonix.example/signup/unsubscribe?token=${TOKEN}`);
  });
  it("says who it is from and why it came, and names no company", () => {
    expect(mail.subject).toContain("Tlonix");
    expect(mail.text).toContain("tlonix.example");
    expect(`${mail.subject} ${mail.text}`).not.toMatch(/bitbaum|\bAG\b|GmbH/i);
  });
  it("builds its links from one place", () => {
    expect(signupLinks("https://a.example", "x y")).toEqual({
      confirm: "https://a.example/signup/confirm?token=x%20y",
      unsubscribe: "https://a.example/signup/unsubscribe?token=x%20y",
      oneClick: "https://a.example/api/signup/unsubscribe?token=x%20y",
    });
  });
});

describe("the mail for an address that is listed already", () => {
  const mail = listedMail("https://tlonix.example", TOKEN);

  it("asks for nothing and carries the link that removes the address", () => {
    expect(mail.subject).toContain("already");
    expect(mail.text).not.toContain("/signup/confirm");
    expect(mail.text).toContain(`https://tlonix.example/signup/unsubscribe?token=${TOKEN}`);
    expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });
  it("offers no one-click header where there is no https address to press", () => {
    expect(listedMail("http://localhost:3000", TOKEN).headers).toEqual({});
  });
});

describe("publicOrigin", () => {
  it("is the configured address, or the site's own", () => {
    expect(publicOrigin({ APP_URL: "https://tlonix.example/" })).toBe("https://tlonix.example");
    expect(publicOrigin({})).toBe("https://tlonix.orangecat.ch");
  });
  it("ignores a value that is not an origin", () => {
    expect(publicOrigin({ APP_URL: "javascript:alert(1)" })).toBe("https://tlonix.orangecat.ch");
    expect(publicOrigin({ APP_URL: "https://evil.example/path?x=1" })).toBe(
      "https://tlonix.orangecat.ch",
    );
  });
});
