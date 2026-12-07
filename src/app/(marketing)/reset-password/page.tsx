import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { LINK_ERROR_PATH } from "@/server/auth/sign-in";
import { confirmResetAction } from "./actions";

export const metadata: Metadata = {
  title: "Set a new password",
  robots: { index: false, follow: false },
};

/**
 * Where a password reset email opens (the founder, 3 Dec 2026). It works in any browser or app,
 * and nothing is spent until the button is pressed, so a mail scanner opening the link first
 * does no harm. The token goes back in a hidden field; the server checks it.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tokenHash = typeof params.token_hash === "string" ? params.token_hash.slice(0, 200) : "";
  if (!tokenHash) redirect(LINK_ERROR_PATH);

  return (
    <>
      <h1 className="text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">
        Set a new password
      </h1>
      <p className="mt-4 max-w-prose text-muted">
        Press the button to continue. You will choose a new password and type it twice, then you are
        signed in.
      </p>
      <form action={confirmResetAction} className="mt-8 max-w-sm">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <Button type="submit" className="w-full">
          Set a new password
        </Button>
      </form>
    </>
  );
}
