import { describe, expect, it } from "vitest";
import { fixPrompt } from "./fix-prompt";

describe("fixPrompt", () => {
  const fix = {
    title: "Your page title is too short or too long",
    steps: ["Open your home page's HTML.", "Set the title to 50 to 60 characters."],
  };

  it("hands an AI assistant the problem and the steps, and asks to see the change first", () => {
    const p = fixPrompt(fix, "acme.example");
    expect(p).toContain("acme.example");
    expect(p).toContain(fix.title);
    expect(p).toContain("1. Open your home page's HTML.");
    expect(p).toContain("2. Set the title to 50 to 60 characters.");
    expect(p).toMatch(/show me the change before/i);
  });

  it("promises no ranking and uses no em dash", () => {
    const p = fixPrompt(fix, null);
    expect(p).toMatch(/do not claim that any change will improve my ranking/i);
    expect(p).not.toContain("—");
    expect(p).toContain("my website");
  });

  it("works for a fix with no steps", () => {
    expect(fixPrompt({ title: "Something", steps: [] }, null)).toContain("Something");
  });
});
