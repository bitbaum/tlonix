import { HomeLink, Notice } from "@/components/notice";

/** Any address that is neither a file of the site nor a route here. */
export default function NotFound() {
  return (
    <Notice
      title="That page does not exist."
      actions={
        <>
          <HomeLink primary />
          <a className="tx-button" href="/manual.html">
            The manual
          </a>
        </>
      }
    >
      <p>
        The address may be old, or mistyped. Everything on this site is one step from the start.
      </p>
    </Notice>
  );
}
