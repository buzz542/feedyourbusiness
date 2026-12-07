import { signOutAction } from "@/app/auth/actions";
import { CONTACT_EMAIL } from "@/lib/contact";

/**
 * The account: your email, a way to reach a person, and Sign out. "menu" is a native disclosure for the narrow top bar, so it
 * works by keyboard with no script; "inline" sits at the foot of the side panel.
 */
export function AccountMenu({
  email,
  variant = "menu",
}: {
  email: string | null;
  variant?: "menu" | "inline";
}) {
  const body = (
    <>
      {email ? (
        <p className="truncate text-muted" title={email}>
          {email}
        </p>
      ) : null}
      <a
        href={`mailto:${CONTACT_EMAIL}`}
        className="mt-1.5 block text-ink underline underline-offset-4 hover:text-accent"
      >
        Get help
      </a>
      <form action={signOutAction} className="mt-1.5">
        <button type="submit" className="text-ink underline underline-offset-4 hover:text-accent">
          Sign out
        </button>
      </form>
    </>
  );
  if (variant === "inline") return <div className="min-w-0 text-sm">{body}</div>;
  return (
    <details className="relative">
      <summary className="inline-flex min-h-11 sm:min-h-9 cursor-pointer list-none items-center rounded-xl px-2 text-sm text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        Account
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-control bg-surface p-3 text-sm">
        {body}
      </div>
    </details>
  );
}
