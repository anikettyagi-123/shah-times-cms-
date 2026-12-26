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

/**
 * Convert both legacy string tags and CMS tag objects ({ id, name }) into
 * the plain names consumed by the public website's tag pages.
 */
function normalizeTagNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const names = value
    .map((item: unknown) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && "name" in item) {
        const name = (item as { name?: unknown }).name;
        return typeof name === "string" ? name.trim() : "";
      }
      return "";
    })
    .filter((name): name is string => Boolean(name));

  return names.filter((name, index, all) =>
    all.findIndex((other) =>
      other.toLocaleLowerCase("hi-IN") === name.toLocaleLowerCase("hi-IN")
    ) === index
  );
}

/**
 * Keep tag IDs as strings while tolerating either string IDs or { id, name }
 * objects. This avoids dropping IDs if an older/newer CMS path uses objects.
 */
function normalizeTagIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  const ids = value
    .map((item: unknown) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && "id" in item) {
        const id = (item as { id?: unknown }).id;
        return typeof id === "string" ? id.trim() : "";
      }
      return "";
    })
    .filter((id): id is string => Boolean(id));

  return [...new Set(ids)];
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
  const storedTagIds = normalizeTagIds(data.tagIds);
  const tagIds = storedTagIds.length > 0 ? storedTagIds : normalizeTagIds(data.tags);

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
    tags: normalizeTagNames(data.tags),
    tagIds,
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
