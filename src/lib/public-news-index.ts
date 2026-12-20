import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";

const PUBLISHED_STATUSES = new Set(["published", "approved", "live"]);

function slugify(value: string): string {
  return value.trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export function isPubliclyPublished(data: Record<string, unknown>): boolean {
  const status = String(data.status ?? "").trim().toLowerCase();
  return PUBLISHED_STATUSES.has(status) || data.isPublished === true || data.published === true;
}

/**
 * Maintains the lightweight index consumed by the public website after its
 * readiness flag has been backfilled. The legacy `news` collection remains
 * the compatibility source until the one-time index backfill is completed.
 */
export async function syncPublicNewsIndex(
  newsId: string,
  data: Record<string, any>,
): Promise<void> {
  const indexRef = adminDb.collection("publicNewsIndex").doc(newsId);

  if (!isPubliclyPublished(data)) {
    await indexRef.delete();
    return;
  }

  const category = String(data.category ?? "");
  const title = String(data.title ?? "शीर्षक उपलब्ध नहीं");
  const summary = String(data.summary ?? "");
  const createdAt = data.createdAt ?? FieldValue.serverTimestamp();
  const publishedAt = data.publishedAt ?? createdAt;

  await indexRef.set({
    id: newsId,
    title,
    titleHtml: String(data.titleHtml ?? ""),
    slug: String(data.slug ?? newsId),
    category,
    categoryId: String(data.categoryId ?? ""),
    categorySlug: String(data.categorySlug ?? slugify(category)),
    summary,
    summaryHtml: String(data.summaryHtml ?? ""),
    tags: Array.isArray(data.tags) ? data.tags.filter((value: unknown) => typeof value === "string") : [],
    tagIds: Array.isArray(data.tagIds) ? data.tagIds.filter((value: unknown) => typeof value === "string") : [],
    imageUrl: String(data.imageUrl ?? ""),
    location: String(data.location ?? ""),
    reporterName: String(data.reporterName ?? data.reporterProfile?.name ?? ""),
    authorName: String(data.authorName ?? ""),
    status: "published",
    viewCount: Number.isSafeInteger(data.viewCount) && data.viewCount >= 0 ? data.viewCount : 0,
    createdAt,
    publishedAt,
    updatedAt: data.updatedAt ?? FieldValue.serverTimestamp(),
    readTime: String(data.readTime ?? ""),
  }, { merge: false });
}

export async function deletePublicNewsIndex(newsId: string): Promise<void> {
  await adminDb.collection("publicNewsIndex").doc(newsId).delete();
}
