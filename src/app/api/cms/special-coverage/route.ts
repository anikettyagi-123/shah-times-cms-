import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { applyCmsCursor, CMS_PAGE_SIZE, cmsCreatedAtCursor, cmsOrderByCreatedAt, decodeCmsCursor } from "@/lib/cms-pagination";
import { CMS_CACHE_TAGS, invalidateCmsCache, revalidateWebsiteContent } from "@/lib/cms-cache";

export const runtime = "nodejs";

const MAX_COVER_IMAGE_SIZE = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function requireEditorialUser() {
  const user = await getCmsUser();
  if (!user) {
    return { user: null, response: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }) };
  }
  if (user.role !== "admin" && user.role !== "verifier") {
    return { user: null, response: NextResponse.json({ error: "You are not authorized to manage special coverage." }, { status: 403 }) };
  }
  return { user, response: null };
}

function serializeDate(value: unknown) {
  const timestamp = value as { toDate?: () => Date } | null;
  return timestamp?.toDate?.()?.toISOString?.() ?? null;
}

type SpecialCoverageSection = "all" | "coverages" | "news";

function matchesNewsPickerSearch(data: Record<string, unknown>, query: string) {
  if (!query) return true;
  return [data.title, data.slug, data.summary, data.category]
    .map((value) => String(value ?? ""))
    .join(" ")
    .toLocaleLowerCase("hi-IN")
    .includes(query);
}

async function fetchSpecialNewsPage(newsCursorValue: string, rawQuery: string) {
  const fields = [
    "title", "slug", "summary", "imageUrl", "status", "isPublished", "published", "category", "createdAt",
  ];
  const collection = adminDb.collection("news");
  let query = cmsOrderByCreatedAt(collection.select(...fields));
  query = applyCmsCursor(query, decodeCmsCursor(newsCursorValue || null));
  const search = rawQuery.trim().toLocaleLowerCase("hi-IN").slice(0, 120);
  const snapshot = await query.limit(CMS_PAGE_SIZE).get();
  const news = snapshot.docs
    .filter((doc) => matchesNewsPickerSearch(doc.data(), search))
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title ?? ""),
        slug: String(data.slug ?? ""),
        summary: String(data.summary ?? ""),
        imageUrl: String(data.imageUrl ?? ""),
        status: String(data.status ?? (data.isPublished === true || data.published === true ? "published" : "draft")),
        category: String(data.category ?? ""),
        createdAt: serializeDate(data.createdAt),
      };
    });
  const lastDoc = snapshot.docs[snapshot.docs.length - 1];
  const hasMore = snapshot.size === CMS_PAGE_SIZE;

  return {
    news,
    newsNextCursor: hasMore && lastDoc ? cmsCreatedAtCursor(lastDoc) : null,
    newsHasMore: Boolean(hasMore && lastDoc),
  };
}

async function fetchSpecialCoveragePage(
  section: SpecialCoverageSection,
  coverageCursorValue: string,
  newsCursorValue: string,
  newsQuery: string,
) {
  let coverages: Array<{ id: string; title: string; coverImageUrl: string; newsIds: string[]; active: boolean; createdAt: string | null }> = [];
  let news: Array<{ id: string; title: string; slug: string; summary: string; imageUrl: string; status: string; category: string; createdAt: string | null }> = [];
  let coverageNextCursor: string | null = null;
  let newsNextCursor: string | null = null;
  let coverageHasMore = false;
  let newsHasMore = false;

  if (section === "all" || section === "coverages") {
    let query = cmsOrderByCreatedAt(adminDb.collection("specialCoverage").select(
      "title", "coverImageUrl", "newsIds", "active", "createdAt",
    ));
    query = applyCmsCursor(query, decodeCmsCursor(coverageCursorValue || null));
    const snapshot = await query.limit(CMS_PAGE_SIZE).get();
    coverageHasMore = snapshot.size === CMS_PAGE_SIZE;
    const pageDocs = snapshot.docs;
    coverages = pageDocs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title ?? ""),
        coverImageUrl: String(data.coverImageUrl ?? ""),
        newsIds: Array.isArray(data.newsIds) ? data.newsIds.filter((id): id is string => typeof id === "string") : [],
        active: data.active !== false,
        createdAt: serializeDate(data.createdAt),
      };
    });
    coverageNextCursor = coverageHasMore && pageDocs.length ? cmsCreatedAtCursor(pageDocs[pageDocs.length - 1]) : null;
  }

  if (section === "all" || section === "news") {
    const newsPage = await fetchSpecialNewsPage(newsCursorValue, newsQuery);
    news = newsPage.news;
    newsNextCursor = newsPage.newsNextCursor;
    newsHasMore = newsPage.newsHasMore;
  }

  return { coverages, news, coverageNextCursor, newsNextCursor, coverageHasMore, newsHasMore };
}

const getCachedSpecialCoveragePage = unstable_cache(
  async (section: SpecialCoverageSection, coverageCursor: string, newsCursor: string, newsQuery: string) =>
    fetchSpecialCoveragePage(section, coverageCursor, newsCursor, newsQuery),
  ["shah-times-cms-special-coverage-page-v1"],
  { revalidate: 45, tags: [CMS_CACHE_TAGS.specialCoverage, CMS_CACHE_TAGS.news] },
);

export async function GET(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;
    const requestedSection = request.nextUrl.searchParams.get("section") ?? "all";
    if (!["all", "coverages", "news"].includes(requestedSection)) {
      return NextResponse.json({ error: "Invalid special coverage section." }, { status: 400 });
    }
    const result = await getCachedSpecialCoveragePage(
      requestedSection as SpecialCoverageSection,
      request.nextUrl.searchParams.get("coverageCursor") ?? "",
      request.nextUrl.searchParams.get("newsCursor") ?? "",
      request.nextUrl.searchParams.get("q") ?? "",
    );
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Special coverage loading failed:", error);
    return NextResponse.json({ error: "Unable to load special coverage." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let uploadedPath: string | null = null;

  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const form = await request.formData();
    const title = String(form.get("title") ?? "").trim();
    const coverImage = form.get("coverImage");

    if (!title || title.length > 180) {
      return NextResponse.json({ error: "Enter a title of up to 180 characters." }, { status: 400 });
    }
    if (!(coverImage instanceof File) || coverImage.size === 0) {
      return NextResponse.json({ error: "Please choose a cover image." }, { status: 400 });
    }
    if (!ALLOWED_IMAGE_TYPES.has(coverImage.type) || coverImage.size > MAX_COVER_IMAGE_SIZE) {
      return NextResponse.json({ error: "Cover image must be JPG, PNG or WEBP and no larger than 4 MB." }, { status: 400 });
    }

    const extension = coverImage.type === "image/jpeg" ? "jpg" : coverImage.type.split("/")[1];
    const path = `special-coverage/${auth.user.uid}/${randomUUID()}.${extension}`;
    const token = randomUUID();

    await adminStorage.bucket().file(path).save(
      Buffer.from(await coverImage.arrayBuffer()),
      {
        resumable: false,
        metadata: {
          contentType: coverImage.type,
          metadata: { firebaseStorageDownloadTokens: token },
        },
      }
    );
    uploadedPath = path;

    const coverImageUrl =
      `https://firebasestorage.googleapis.com/v0/b/${adminStorage.bucket().name}/o/` +
      `${encodeURIComponent(path)}?alt=media&token=${token}`;

    const ref = adminDb.collection("specialCoverage").doc();
    await ref.set({
      id: ref.id,
      title,
      coverImageUrl,
      coverImagePath: path,
      newsIds: [],
      active: true,
      createdBy: auth.user.uid,
      createdByName: auth.user.name || auth.user.email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    invalidateCmsCache(CMS_CACHE_TAGS.specialCoverage);
    await revalidateWebsiteContent("specialCoverage");
    return NextResponse.json({
      success: true,
      coverage: { id: ref.id, title, coverImageUrl, newsIds: [], active: true },
      message: "Special coverage created. You can now add news articles.",
    });
  } catch (error) {
    console.error("Special coverage creation failed:", error);
    if (uploadedPath) {
      try { await adminStorage.bucket().file(uploadedPath).delete(); } catch {}
    }
    return NextResponse.json({ error: "Unable to create special coverage." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const title = typeof body?.title === "string" ? body.title.trim() : undefined;
    const newsIds = Array.isArray(body?.newsIds) ? body.newsIds : undefined;
    const active = typeof body?.active === "boolean" ? body.active : undefined;

    if (!id || id.includes("/") || (title === undefined && newsIds === undefined && active === undefined)) {
      return NextResponse.json({ error: "No valid changes were provided." }, { status: 400 });
    }
    if (title !== undefined && (!title || title.length > 180)) {
      return NextResponse.json({ error: "Title must be 1–180 characters." }, { status: 400 });
    }
    if (newsIds !== undefined && (
      !newsIds.every((value: unknown) => typeof value === "string" && value.length > 0 && !value.includes("/")) ||
      newsIds.length > 100
    )) {
      return NextResponse.json({ error: "Choose up to 100 valid news articles." }, { status: 400 });
    }

    if (newsIds !== undefined) {
      const uniqueIds = [...new Set(newsIds as string[])];
      const foundIds = new Set<string>();
      // Firestore `in` queries support up to 30 values. Read only the title
      // field instead of downloading each complete article document.
      for (let index = 0; index < uniqueIds.length; index += 30) {
        const chunk = uniqueIds.slice(index, index + 30);
        if (!chunk.length) continue;
        const snapshot = await adminDb.collection("news")
          .where(FieldPath.documentId(), "in", chunk)
          .select("title")
          .get();
        for (const doc of snapshot.docs) foundIds.add(doc.id);
      }
      if (foundIds.size !== uniqueIds.length) {
        return NextResponse.json({ error: "One or more selected news articles no longer exist." }, { status: 400 });
      }
    }

    const ref = adminDb.collection("specialCoverage").doc(id);
    const existing = await adminDb.collection("specialCoverage")
      .where(FieldPath.documentId(), "==", id)
      .select("title")
      .limit(1)
      .get();
    if (existing.empty) return NextResponse.json({ error: "Special coverage not found." }, { status: 404 });

    const updates: Record<string, unknown> = {
      updatedBy: auth.user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (title !== undefined) updates.title = title;
    if (newsIds !== undefined) updates.newsIds = [...new Set(newsIds as string[])];
    if (active !== undefined) updates.active = active;

    await ref.update(updates);
    invalidateCmsCache(CMS_CACHE_TAGS.specialCoverage);
    await revalidateWebsiteContent("specialCoverage");
    return NextResponse.json({ success: true, message: "Special coverage updated." });
  } catch (error) {
    console.error("Special coverage update failed:", error);
    return NextResponse.json({ error: "Unable to update special coverage." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id || id.includes("/")) return NextResponse.json({ error: "Invalid special coverage." }, { status: 400 });

    const ref = adminDb.collection("specialCoverage").doc(id);
    const doc = await adminDb.collection("specialCoverage")
      .where(FieldPath.documentId(), "==", id)
      .select("coverImagePath")
      .limit(1)
      .get();
    if (doc.empty) return NextResponse.json({ error: "Special coverage not found." }, { status: 404 });

    const imagePath = doc.docs[0].get("coverImagePath");
    await ref.delete();
    if (imagePath) {
      try { await adminStorage.bucket().file(String(imagePath)).delete(); } catch {}
    }
    invalidateCmsCache(CMS_CACHE_TAGS.specialCoverage);
    await revalidateWebsiteContent("specialCoverage");
    return NextResponse.json({ success: true, message: "Special coverage deleted." });
  } catch (error) {
    console.error("Special coverage deletion failed:", error);
    return NextResponse.json({ error: "Unable to delete special coverage." }, { status: 500 });
  }
}
