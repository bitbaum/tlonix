import type { Metadata } from "next";
import { HomeLink, Notice } from "@/components/notice";
import { isToken } from "@/lib/signup";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Confirm your address · ${SITE.name}` };

type Query = Promise<{ token?: string | string[]; done?: string | string[] }>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Where the link in the confirmation mail lands. Opening it confirms nothing:
 * mail scanners open every link, so the confirmation is the button, a POST.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const done = one(query.done);
  const token = one(query.token);

  if (done === "yes") {
    return (
      <Notice title="Your address is confirmed." actions={<HomeLink primary />}>
        <p>
          We write once when there is something to try, then at most once a month about what
          changed. Every mail carries a link that removes your address.
        </p>
      </Notice>
    );
  }
  if (done === "later") {
    return (
      <Notice title="That did not work just now." actions={<HomeLink primary />}>
        <p>
          Nothing was changed. The link in your mail stays valid: open it again in a few minutes.
        </p>
      </Notice>
    );
  }
  if (done === "no" || !isToken(token)) {
    return (
      <Notice title="This link does not match an address." actions={<HomeLink primary />}>
        <p>
          It may have been cut off by a mail program, or the address was removed since. Signing up
          again sends a fresh link.
        </p>
      </Notice>
    );
  }
  return (
    <Notice
      title="Confirm your address"
      actions={
        <form method="post" action="/api/signup/confirm">
          <input type="hidden" name="token" value={token} />
          <button type="submit" className="tx-button tx-button-primary">
            Yes, this address is mine
          </button>
        </form>
      }
    >
      <p>
        One click and you are on the early-access list of {SITE.name}. If you did not ask for this,
        close the page: an address that is not confirmed gets no further mail.
      </p>
    </Notice>
  );
}
