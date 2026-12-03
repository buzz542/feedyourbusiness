import { NextResponse } from "next/server";
import { getSignInDeps } from "@/server/auth/deps";
import { completeSignIn, resetLinkPath } from "@/server/auth/sign-in";
import { guard } from "@/server/http/respond";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PKCE callback for email links and password resets (docs/PLAN.md 12.1). */
export async function GET(request: Request) {
  return guard(async () => {
    const deps = await getSignInDeps();
    const params = new URL(request.url).searchParams;
    // A reset link opens the confirm page first; nothing is verified on this visit.
    const reset = resetLinkPath(params.get("token_hash"), params.get("type"));
    if (reset) return NextResponse.redirect(new URL(reset, deps.siteUrl), 303);
    const path = await completeSignIn(deps, {
      code: params.get("code"),
      next: params.get("next"),
      tokenHash: params.get("token_hash"),
      type: params.get("type"),
    });
    // `path` is always a relative path chosen by completeSignIn, never user input as-is.
    return NextResponse.redirect(new URL(path, deps.siteUrl), 303);
  });
}
