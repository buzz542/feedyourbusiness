import type { MetadataRoute } from "next";
import { isLaunchOpen } from "@/lib/launch";
import { SITE_URL } from "@/lib/seo";

// Closed: disallow everything. Open (LAUNCH_OPEN=true): the public pages can be crawled, the app,
// admin and API stay out of search results,
// and crawlers are pointed at the sitemap.
export default function robots(): MetadataRoute.Robots {
  if (!isLaunchOpen()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/app", "/admin", "/api", "/go"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
