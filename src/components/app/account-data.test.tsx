import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountData } from "./account-data";

const del = async () => ({});

describe("Settings, your data", () => {
  it("offers the CSV downloads to Growth and Agency only (GR1)", () => {
    const growth = renderToStaticMarkup(<AccountData deleteMyAccount={del} csvExport />);
    expect(growth).toContain('href="/api/export/csv?kind=feed"');
    expect(growth).toContain('href="/api/export/csv?kind=get-found"');
    const founder = renderToStaticMarkup(<AccountData deleteMyAccount={del} />);
    expect(founder).not.toContain("/api/export/csv");
    expect(founder).toContain('href="/api/export"');
  });
});
