import "server-only";

import { revalidateTag } from "next/cache";

export const CMS_CACHE_TAGS = {
  dashboard: "cms-dashboard",
  news: "cms-news-list",
  media: "cms-media-list",
  epapers: "cms-epaper-list",
  specialCoverage: "cms-special-coverage",
  liveNews: "cms-live-news",
  taxonomy: "cms-taxonomy",
} as const;

export function invalidateCmsCache(...tags: string[]) {
  for (const tag of tags) {
    revalidateTag(tag, { expire: 0 });
  }
}

export type WebsiteContentKind = "news" | "epaper" | "media" | "specialCoverage" | "taxonomy";

/**
 * Revalidates the public Shah Times website after a CMS publish/edit/delete.
 * The CMS remains functional when the endpoint is not configured, but the
 * response reports that automatic website revalidation did not run.
 */
export async function revalidateWebsiteContent(kind: WebsiteContentKind): Promise<boolean> {
  const baseUrl = (
    process.env.SHAH_TIMES_WEBSITE_URL || process.env.PUBLIC_WEBSITE_URL || ""
  ).trim().replace(/\/+$/, "");
  const secret = process.env.PUBLIC_CONTENT_REVALIDATE_SECRET?.trim();

  if (!baseUrl || !secret) {
    console.warn("Website revalidation is not configured. Set SHAH_TIMES_WEBSITE_URL and PUBLIC_CONTENT_REVALIDATE_SECRET in the CMS environment.");
    return false;
  }

  try {
    const response = await fetch(`${baseUrl}/api/revalidate/public-content`, {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ kind }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn(`Website revalidation returned ${response.status} for ${kind}.`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn(`Website revalidation failed for ${kind}:`, error);
    return false;
  }
}
