"use server";

import { redirect } from "next/navigation";
import { getSignInDeps } from "@/server/auth/deps";
import { confirmPasswordReset, LINK_ERROR_PATH } from "@/server/auth/sign-in";

/** The button on /reset-password: spends the one-time token, then goes to set a new password. */
export async function confirmResetAction(form: FormData): Promise<void> {
  let path = LINK_ERROR_PATH;
  try {
    path = await confirmPasswordReset(await getSignInDeps(), form.get("token_hash"));
  } catch (error) {
    console.error(
      `[auth] reset confirm failed: ${error instanceof Error ? error.name : "UnknownError"}`,
    );
  }
  redirect(path);
}
