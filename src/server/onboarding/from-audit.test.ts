import { describe, expect, it } from "vitest";
import { onboardingStart } from "./from-audit";

/**
 * After a claimed audit, setup never asks for the website again (the founder, 8 Dec 2026): the
 * read starts on its own, once, from the audit's site. Anything else falls back to the usual form.
 */

const audit = (url: string, domain = new URL(url).hostname) => ({ url, domain });
const draft = (terms: number, url: string | null = null) => ({
  product: { url, status: "draft" },
  terms: Array.from({ length: terms }, (_, i) => `term ${i}`),
});

describe("onboardingStart", () => {
  it("starts the read on its own from the newest claimed audit when there is no product yet", () => {
    expect(
      onboardingStart(
        null,
        [audit("https://ledgerly.example/"), audit("https://old.example/")],
        false,
      ),
    ).toEqual({
      kind: "auto",
      url: "https://ledgerly.example/",
      domain: "ledgerly.example",
    });
  });

  it("shows what we found once the draft has search terms, whatever the audit says", () => {
    expect(onboardingStart(draft(3), [audit("https://ledgerly.example/")], false)).toEqual({
      kind: "found",
    });
  });

  it("never starts the read twice: a draft without terms shows the form, prefilled from the audit", () => {
    expect(onboardingStart(draft(0), [audit("https://ledgerly.example/")], false)).toEqual({
      kind: "paste",
      initial: "https://ledgerly.example/",
    });
    expect(
      onboardingStart(
        draft(0, "https://mine.example/"),
        [audit("https://ledgerly.example/")],
        false,
      ),
    ).toEqual({ kind: "paste", initial: "https://mine.example/" });
  });

  it("falls back to the empty form with no claimed audit or no usable site", () => {
    expect(onboardingStart(null, [], false)).toEqual({ kind: "paste", initial: "" });
    expect(onboardingStart(null, [audit("http://insecure.example/")], false)).toEqual({
      kind: "paste",
      initial: "",
    });
    expect(onboardingStart(null, [{ url: "not a url", domain: "x" }], false)).toEqual({
      kind: "paste",
      initial: "",
    });
  });

  it("'Not my product?' asks again, prefilled with the product's own site, never auto", () => {
    expect(
      onboardingStart(
        draft(3, "https://mine.example/"),
        [audit("https://ledgerly.example/")],
        true,
      ),
    ).toEqual({ kind: "paste", initial: "https://mine.example/" });
    expect(onboardingStart(null, [audit("https://ledgerly.example/")], true)).toEqual({
      kind: "paste",
      initial: "",
    });
  });
});
