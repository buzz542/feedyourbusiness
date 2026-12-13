import { describe, expect, it } from "vitest";
import { metadata as login } from "./login/page";
import { metadata as signup } from "./signup/page";

// Sign-in and sign-up are for people who already know the site: they stay out of search results.
describe("account pages", () => {
  it.each([
    ["login", login],
    ["signup", signup],
  ])("%s asks search engines not to index it", (_name, meta) => {
    expect(meta.robots).toMatchObject({ index: false });
  });
});
