"use client";

import { HomeLink, Notice } from "@/components/notice";

/** A screen that could not be made (the database did not answer, say): said in Tlonix's own words. */
export default function ScreenFailed() {
  return (
    <Notice
      title="That did not work just now."
      actions={
        <>
          <button
            type="button"
            className="tx-button tx-button-primary"
            onClick={() => window.location.reload()}
          >
            Try again
          </button>
          <HomeLink />
        </>
      }
    >
      <p>Nothing of yours was changed. In a minute it may work again.</p>
    </Notice>
  );
}
