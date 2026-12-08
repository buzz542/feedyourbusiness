import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ draftAction: vi.fn() }));
const { PasteForm } = await import("./paste-form");

/** After a claimed audit, the form sends the audit's site itself and never asks for it again. */
describe("PasteForm", () => {
  it("asks for the website when there is no claimed audit", () => {
    const html = renderToStaticMarkup(<PasteForm />);
    expect(html).toContain("<textarea");
    expect(html).toContain("Paste your website.");
    expect(html).toContain("Read my product");
  });

  it("with a claimed audit's site, carries it in the form and shows no field to type it again", () => {
    const html = renderToStaticMarkup(
      <PasteForm auto={{ url: "https://ledgerly.example/", domain: "ledgerly.example" }} />,
    );
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Paste your website.");
    expect(html).toMatch(
      /<input type="hidden"[^>]*name="input" value="https:\/\/ledgerly.example\/"/,
    );
    expect(html).toContain("Read my site");
  });
});
