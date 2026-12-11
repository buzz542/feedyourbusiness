import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RivalTrendView } from "./rival-trend-view";

describe("Rivals over time", () => {
  it("shows a table of each rival's share per check, and says answers vary", () => {
    const html = renderToStaticMarkup(
      <RivalTrendView
        trend={{
          dates: ["2026-12-01", "2026-12-08"],
          rivals: [
            { name: "Paydrift", percents: [25, 60] },
            { name: "Wavely", percents: [null, 20] },
          ],
        }}
      />,
    );
    expect(html).toContain("Rivals over time");
    expect(html).toContain(">12-01<");
    expect(html).toContain(">60%<");
    expect(html).toContain(">not listed<");
    expect(html).toContain("Answers vary from run to run.");
  });

  it("shows nothing without at least two checks", () => {
    expect(renderToStaticMarkup(<RivalTrendView trend={{ dates: [], rivals: [] }} />)).toBe("");
  });
});
