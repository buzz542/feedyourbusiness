import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/** The sign-in screen and the set-password step, rendered. */

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/server/auth/deps", () => ({ getSignInDeps: vi.fn() }));
vi.mock("@/server/auth/session", () => ({ requireAppUser: vi.fn() }));
vi.mock("@/server/auth/supabase-auth", () => ({ createSupabaseAuthGateway: vi.fn() }));

const tags = (html: string, name: string) => html.match(new RegExp(`<${name}[^>]*>`, "g")) ?? [];

describe("the sign-in form", () => {
  const render = async (next: string | null = null, mode: "signin" | "reset" = "signin") => {
    const { LoginForm } = await import("@/app/(marketing)/login/login-form");
    return renderToStaticMarkup(createElement(LoginForm, { next, initialMode: mode }));
  };

  it("has an email box and a password box, and password managers are told which is which", async () => {
    const html = await render();
    const [email, password] = tags(html, "input");
    expect(email).toContain('name="email"');
    expect(email).toContain('autoComplete="username"');
    expect(password).toContain('type="password"');
    expect(password).toContain('autoComplete="current-password"');
  });

  it("offers sign in, and Forgot your password opens its own screen rather than submitting", async () => {
    const html = await render();
    const buttons = tags(html, "button");
    const intents = buttons.map((b) => /value="(\w+)"/.exec(b)?.[1]).filter(Boolean);
    expect(intents).toEqual(["password"]);
    for (const text of ["Sign in", "Forgot your password?"]) expect(html).toContain(text);
    const forgot = buttons.find((b) => b.includes('data-forgot=""'))!;
    expect(forgot).toContain('type="button"');
    expect(html).not.toContain("Google");
    // The sign-in link is gone: new people create an account instead.
    expect(html).not.toContain("Email me a sign-in link");
  });

  it("offers Create an account as a link to the sign-up page, keeping the next path", async () => {
    expect(await render()).toMatch(/<a[^>]*href="\/signup"[^>]*>Create an account<\/a>/);
    expect(await render("/app/reply")).toMatch(
      /<a[^>]*href="\/signup\?next=%2Fapp%2Freply"[^>]*>Create an account<\/a>/,
    );
  });

  it("shows only the email box on the reset screen, with Send reset link and a way back (3 Dec 2026)", async () => {
    const html = await render(null, "reset");
    const inputs = tags(html, "input").filter((i) => !i.includes('type="hidden"'));
    expect(inputs).toHaveLength(1);
    expect(inputs[0]).toContain('name="email"');
    expect(html).not.toContain('type="password"');
    const buttons = tags(html, "button");
    expect(buttons.map((b) => /value="(\w+)"/.exec(b)?.[1]).filter(Boolean)).toEqual(["reset"]);
    expect(html).toContain("Send reset link");
    expect(html).toContain("Back to sign in");
    expect(html).not.toContain("Create an account");
  });

  it("carries the next path in a hidden field", async () => {
    const html = await render("/app/reply");
    expect(
      tags(html, "input").some((i) => i.includes('name="next"') && i.includes("/app/reply")),
    ).toBe(true);
  });
});

describe("the create-account form", () => {
  const render = async (next: string | null = null) => {
    const { SignupForm } = await import("@/app/(marketing)/signup/signup-form");
    return renderToStaticMarkup(createElement(SignupForm, { next }));
  };

  it("asks for an email, a password and the password again, and tells password managers they are new", async () => {
    const html = await render();
    const inputs = tags(html, "input");
    expect(inputs.map((i) => /name="(\w+)"/.exec(i)?.[1])).toEqual([
      "email",
      "password",
      "confirm",
    ]);
    expect(inputs[0]).toContain('type="email"');
    expect(inputs[0]).toContain('autoComplete="username"');
    for (const i of inputs.slice(1)) {
      expect(i).toContain('type="password"');
      expect(i).toContain('autoComplete="new-password"');
      expect(i).toContain("minLength");
    }
    for (const label of ["Email", "Password", "Confirm password"])
      expect(html).toMatch(new RegExp(`<label[^>]*>${label}</label>`));
  });

  it("says when the email already has an account, and sends the person to sign in", async () => {
    const { SignupForm } = await import("@/app/(marketing)/signup/signup-form");
    const { CREATE_MESSAGES } = await import("@/app/(marketing)/signup/signup-form");
    expect(CREATE_MESSAGES.already_exists).toBe(
      "There is already an account under this email. Sign in instead, or use Forgot your password if you need a new one.",
    );
    expect(SignupForm).toBeTypeOf("function");
  });

  it("has one Create account button, a way back to sign in, and says a verification email is sent", async () => {
    const html = await render("/app/reply");
    expect(tags(html, "button")).toHaveLength(1);
    expect(html).toContain("Create account");
    expect(html).toMatch(/<a[^>]*href="\/login\?next=%2Fapp%2Freply"[^>]*>Sign in<\/a>/);
    expect(html).toContain("We email you a six digit code to verify your address");
    expect(html).not.toContain("link to verify");
    expect(
      tags(html, "input").some((i) => i.includes('name="next"') && i.includes("/app/reply")),
    ).toBe(true);
  });
});

describe("the verification code step", () => {
  const render = async (next: string | null = null) => {
    const { CodeStep } = await import("@/app/(marketing)/signup/signup-form");
    return renderToStaticMarkup(createElement(CodeStep, { email: "maker@example.test", next }));
  };

  it("asks for the six digit code from the email, in one box a phone can fill from the message", async () => {
    const html = await render();
    const code = tags(html, "input").find((i) => i.includes('name="code"'))!;
    expect(code).toContain('inputMode="numeric"');
    expect(code).toContain('autoComplete="one-time-code"');
    // Seven, so "123 456" and "123-456" fit; the server ignores the space and the dash.
    expect(code).toContain('maxLength="7"');
    expect(code).toContain("required");
    expect(html).toMatch(/<label[^>]*>Verification code<\/label>/);
    expect(html).toContain("maker@example.test");
    expect(html).toContain("six digit code");
  });

  it("carries the email and next path, and offers Verify first so Enter verifies, then a new code", async () => {
    const html = await render("/app/reply");
    const inputs = tags(html, "input");
    expect(inputs.some((i) => i.includes('name="email"') && i.includes("maker@example.test"))).toBe(
      true,
    );
    expect(inputs.some((i) => i.includes('name="next"') && i.includes("/app/reply"))).toBe(true);
    const buttons = tags(html, "button");
    expect(buttons.map((b) => /value="(\w+)"/.exec(b)?.[1])).toEqual(["verify", "resend"]);
    expect(buttons[1]).toContain("formNoValidate");
    expect(html).toContain("Verify and continue");
    expect(html).toContain("Send a new code");
  });

  it("has no paragraph about already having an account, and no link to open", async () => {
    const html = await render();
    expect(html).not.toContain("Already have an account");
    expect(html).not.toContain("Forgot your password");
    expect(html).not.toContain("Open it in this browser");
  });
});

describe("the set-password form", () => {
  it("asks twice, tells the browser they are new passwords, and sets the minimum", async () => {
    const { PasswordForm } = await import("@/app/(app)/app/(setup)/password/password-form");
    const html = renderToStaticMarkup(createElement(PasswordForm));
    const inputs = tags(html, "input");
    expect(inputs.map((i) => /name="(\w+)"/.exec(i)?.[1])).toEqual(["password", "confirm"]);
    for (const input of inputs) {
      expect(input).toContain('autoComplete="new-password"');
      expect(input).toContain('minLength="10"');
      expect(input).toContain("required");
    }
    expect(html).toContain("Save password");
  });
});

describe("the set-password form checks what the server checks, and shows it", () => {
  it("turns off the browser's own checks, so a short password shows our message on every phone", async () => {
    const { PasswordForm } = await import("@/app/(app)/app/(setup)/password/password-form");
    const html = renderToStaticMarkup(createElement(PasswordForm));
    expect(html).toMatch(/<form[^>]*noValidate/);
    expect(html).toMatch(/<p[^>]*role="status"[^>]*aria-live="polite"/);
  });
});

describe("the sign-up form checks what the server checks, and shows it", () => {
  it("turns off the browser's own checks there too", async () => {
    const { SignupForm } = await import("@/app/(marketing)/signup/signup-form");
    const html = renderToStaticMarkup(createElement(SignupForm, { next: null }));
    expect(html).toMatch(/<form[^>]*noValidate/);
  });
});

describe("the reset password page (3 Dec 2026)", () => {
  it("shows one button that carries the token, and spends nothing just by opening", async () => {
    const { default: Page } = await import("@/app/(marketing)/reset-password/page");
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ token_hash: "abc123def456abc123" }) }),
    );
    expect(html).toContain("Set a new password");
    expect(html).toMatch(/<input[^>]*name="token_hash"[^>]*value="abc123def456abc123"/);
    expect(tags(html, "button")).toHaveLength(1);
  });

  it("sends a visit without a token to the login page's link error", async () => {
    const { default: Page } = await import("@/app/(marketing)/reset-password/page");
    const { redirect } = await import("next/navigation");
    await Page({ searchParams: Promise.resolve({}) });
    expect(redirect).toHaveBeenCalledWith("/login?error=link");
  });
});
