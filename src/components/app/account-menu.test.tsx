import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/auth/actions", () => ({ signOutAction: async () => {} }));

import { AccountMenu } from "./account-menu";
import { CONTACT_EMAIL } from "@/lib/contact";

/**
 * A stuck user can always reach a person (the founder, 1 Dec 2026, after seeing another launch
 * where users could find no support link): every app page shows a help link by the account.
 */
describe("AccountMenu", () => {
  for (const variant of ["menu", "inline"] as const) {
    it(`shows a help email link (${variant})`, () => {
      const html = renderToStaticMarkup(<AccountMenu email="a@example.test" variant={variant} />);
      expect(html).toContain(`href="mailto:${CONTACT_EMAIL}"`);
      expect(html).toContain("Get help");
    });
  }
});
