"use client";

import { authLabelsFor, type SignInMethods } from "@bitbaum/accountkit/auth";
import { AccountPanel, SignInForm } from "@bitbaum/accountkit/auth/react";
import { authClient } from "@/lib/auth-client";

/**
 * accountkit's own screens, with Tlonix's words and no password anywhere
 * (`methods` comes from portalMethods(): passwords off). Their look is
 * accountkit's `acct-auth-*` classes on the --acct-* variables that
 * app/globals.css maps onto the site's tokens.
 */
const labels = authLabelsFor("en");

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
    />
  );
}

export function PortalAccountPanel({
  methods,
  user,
  linked,
}: {
  methods: SignInMethods;
  user: {
    name: string;
    email: string | null;
    emailVerified: boolean;
    role: string;
    twoFactorEnabled: boolean;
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
      accountPath="/me"
      homePath="/"
      deletedPath="/sign-in?deleted=1"
      // The name is edited in the profile above, so one person has one name.
      ownProfile
    />
  );
}
