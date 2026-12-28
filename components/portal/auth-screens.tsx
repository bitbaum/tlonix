"use client";

import { authLabelsFor, type SignInMethods } from "@bitbaum/accountkit/auth";
import { AccountPanel, SignInForm, type AccountSection } from "@bitbaum/accountkit/auth/react";
import { authClient } from "@/lib/auth-client";

/**
 * accountkit's own screens, with Tlonix's words and no password anywhere
 * (`methods` comes from portalMethods(): passwords off). Their look is
 * accountkit's `acct-auth-*` classes on the --acct-* variables that
 * app/globals.css maps onto the site's tokens.
 */
const words = authLabelsFor("en");
// Everybody here is the same kind of person, so the line that names a role is left out.
const labels = {
  ...words,
  account: { ...words.account, roles: { ...words.account.roles, customer: "", user: "" } },
};

export function PortalSignIn({
  methods,
  next,
  initialError,
}: {
  methods: SignInMethods;
  next: string;
  initialError: boolean;
}) {
  return (
    <SignInForm
      client={authClient}
      methods={methods}
      labels={labels}
      locale="en"
      next={next}
      signInPath="/sign-in"
      // Passwordless: the link is the sign-up, so the form shows no sign-up link.
      signUpLink={null}
      initialError={initialError}
      // Only the ways that work: no list of ones that are "not connected yet".
      moreWays={false}
    />
  );
}

export function PortalAccountPanel({
  methods,
  user,
  linked,
  path,
  sections,
}: {
  /** The page this stands on: where a way in that leaves it comes back to. */
  path: string;
  sections: AccountSection[];
  methods: SignInMethods;
  user: {
    name: string;
    email: string | null;
    emailVerified: boolean;
    role: string;
    twoFactorEnabled: boolean;
    image: string | null;
  };
  linked: string[];
}) {
  return (
    <AccountPanel
      client={authClient}
      methods={methods}
      labels={labels}
      locale="en"
      user={user}
      linked={linked}
      accountPath={path}
      sections={sections}
      // One person, one way in, and it is said which: nobody has to add a second provider.
      linking={false}
      signInPath="/sign-in"
      homePath="/"
      deletedPath="/sign-in?deleted=1"
      picture
    />
  );
}
