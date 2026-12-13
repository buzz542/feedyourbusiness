import { describe, expect, it } from "vitest";
import { googleThreadsEnabled } from "./wiring";

describe("googleThreadsEnabled", () => {
  const on = {
    GOOGLE_THREADS_ENABLED: "1",
    BRIGHTDATA_SERP_ZONE: "serp_api1",
    BRIGHTDATA_API_TOKEN: "tok",
    SOURCE_REDDIT_ENABLED: "true",
    VERCEL_ENV: "production",
  };
  it("is on only with the switch, a SERP zone, the vendor token and Reddit on", () => {
    expect(googleThreadsEnabled(on)).toBe(true);
    for (const off of [
      { GOOGLE_THREADS_ENABLED: "true" },
      { BRIGHTDATA_SERP_ZONE: "" },
      { BRIGHTDATA_SERP_ZONE: "bad zone!" },
      { BRIGHTDATA_API_TOKEN: "" },
      { SOURCE_REDDIT_ENABLED: "false" },
    ])
      expect(googleThreadsEnabled({ ...on, ...off }), JSON.stringify(off)).toBe(false);
  });
});
