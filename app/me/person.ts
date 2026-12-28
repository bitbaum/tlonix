import { isDeliverable } from "@bitbaum/accountkit/auth";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getAuth, sessionFor } from "@/lib/auth";
import { portalMethods, portalOpen } from "@/lib/portal";

/** Who is signed in, or the sign-in page, which leads back to `path`. */
export async function signedIn(path: string) {
  if (!portalOpen()) notFound();
  // Not getSession: that answers "nobody" when the database does not, and a
  // person who is signed in would be asked to sign in (app/error.tsx says it).
  const session = await sessionFor(await headers());
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  return session.user;
}

/** The same person as accountkit's panel wants them. */
export async function me(path: string) {
  const user = await signedIn(path);
  const accounts = await getAuth()
    .api.listUserAccounts({ headers: await headers() })
    .catch(() => [] as { providerId: string }[]);
  return {
    methods: portalMethods(),
    user: {
      name: user.name ?? "",
      email: isDeliverable(user.email) ? user.email : null,
      emailVerified: Boolean(user.emailVerified),
      role: user.role ?? "customer",
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      image: user.image ?? null,
    },
    linked: accounts.map((a) => a.providerId),
  };
}
