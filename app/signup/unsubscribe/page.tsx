import type { Metadata } from "next";
import { HomeLink, Notice } from "@/components/notice";
import { isToken } from "@/lib/signup";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: `Remove your address · ${SITE.name}` };

type Query = Promise<{ token?: string | string[]; done?: string | string[] }>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Where "remove my address" in a mail lands. The button deletes the row. */
export default async function UnsubscribePage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const done = one(query.done);
  const token = one(query.token);

  if (done === "yes") {
    return (
      <Notice title="Your address is removed." actions={<HomeLink primary />}>
        <p>
          It is deleted, not marked: nothing about it is kept, and no further mail will come. You
          can sign up again whenever you like.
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
  if (!isToken(token)) {
    return (
      <Notice title="This link does not match an address." actions={<HomeLink primary />}>
        <p>
          It may have been cut off by a mail program, or the address is already gone. Use the link
          from any mail we sent you; each one removes the address it was sent to.
        </p>
      </Notice>
    );
  }
  return (
    <Notice
      title="Remove your address?"
      actions={
        <>
          <form method="post" action="/api/signup/unsubscribe">
            <input type="hidden" name="token" value={token} />
            <button type="submit" className="tx-button tx-button-primary">
              Remove it
            </button>
          </form>
          <HomeLink />
        </>
      }
    >
      <p>
        This deletes your address from the early-access list of {SITE.name}, along with anything you
        told us about your machine.
      </p>
    </Notice>
  );
}
