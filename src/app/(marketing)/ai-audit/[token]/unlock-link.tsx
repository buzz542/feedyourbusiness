"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { recordUnlockClick } from "../actions";

/**
 * A "Start free trial" button on the free report. Records fix_unlock_clicked with which button it
 * was, through a server action (no cookie, no third party), and never blocks the click.
 */
export function UnlockLink({
  href,
  placement,
  className,
  children,
}: {
  href: string;
  placement: "report" | "locked" | "sticky" | "customers" | "top";
  className: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      data-audit-fix=""
      className={className}
      onClick={() => {
        recordUnlockClick(placement).catch(() => undefined);
      }}
    >
      {children}
    </Link>
  );
}
