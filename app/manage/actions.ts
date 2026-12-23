"use server";

import { accessForms } from "@bitbaum/adminkit";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { access, caller, signedIn } from "@/lib/manage/access";

/**
 * The back office's form actions. Each reads who is asking again: an action
 * is an address anybody can post to, whatever page showed the form.
 */
const PEOPLE = "/manage/people";

export async function invite(form: FormData) {
  const token = await accessForms(access, await caller()).invite(form);
  // Shown once, on the next screen; only its hash is stored.
  if (token) redirect(`${PEOPLE}?invite=${encodeURIComponent(token)}`);
}

export async function revoke(form: FormData) {
  await accessForms(access, await caller()).revoke(form);
  revalidatePath(PEOPLE);
}

export async function remove(form: FormData) {
  await accessForms(access, await caller()).remove(form);
  revalidatePath(PEOPLE);
}

/** Accept an invitation for the account that is signed in now. */
export async function accept(token: string) {
  const here = `/manage/join?t=${encodeURIComponent(token)}`;
  const me = await signedIn();
  if (!me) redirect(`/sign-in?next=${encodeURIComponent(here)}`);
  redirect((await access.accept(token, me.id)) ? "/manage?welcome=1" : here);
}
