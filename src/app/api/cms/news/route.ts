import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldPath, FieldValue, Filter } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { richHtmlToText, sanitizeNewsHtml } from "@/lib/news-rich-content";
import { applyCmsCursor, CMS_PAGE_SIZE, cmsCreatedAtCursor, cmsOrderByCreatedAt, decodeCmsCursor } from "@/lib/cms-pagination";
import { CMS_CACHE_TAGS, invalidateCmsCache, revalidateWebsiteContent } from "@/lib/cms-cache";
import { deletePublicNewsIndex, isPubliclyPublished, syncPublicNewsIndex } from "@/lib/public-news-index";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const REPORTER_BIO = "शाह टाइम्स के वरिष्ठ संवाददाता। स्थानीय, राजनीतिक, अपराध, शिक्षा एवं सामाजिक विषयों पर नियमित रिपोर्टिंग।";

function makeSlug(value: string) {
  return value.trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function isActive(data: { active?: boolean; status?: string } | undefined) {
  return data?.active !== false && data?.status !== "inactive";
}

function dateValue(value: unknown) {
  const timestamp = value as { toDate?: () => Date } | null;
  return timestamp?.toDate?.()?.toISOString?.() ?? null;
}

async function currentUser() {
  const user = await getCmsUser();
  if (!user) {
    return { user: null, response: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }) };
  }
  return { user, response: null };
}

async function readTags(tagIds: string[]) {
  const uniqueIds = [...new Set(tagIds)];
  const byId = new Map<string, { id: string; name: string }>();
  for (let index = 0; index < uniqueIds.length; index += 30) {
    const chunk = uniqueIds.slice(index, index + 30);
    if (!chunk.length) continue;
    const snapshot = await adminDb.collection("tags")
      .where(FieldPath.documentId(), "in", chunk)
      .select("name", "active", "status")
      .get();
    for (const doc of snapshot.docs) {
      const data = doc.data();
      const name = String(data.name ?? "").trim();
      if (isActive(data) && name) byId.set(doc.id, { id: doc.id, name });
    }
  }
  if (byId.size !== uniqueIds.length) return null;
  return uniqueIds.map((id) => byId.get(id)!);
}

async function parseArticleForm(form: FormData) {
  const rawTitleHtml = String(form.get("titleHtml") ?? "");
  const titleHtml = rawTitleHtml ? sanitizeNewsHtml(rawTitleHtml) : "";
  const title = (titleHtml ? richHtmlToText(titleHtml) : String(form.get("title") ?? "").trim()).trim();
  const slug = makeSlug(String(form.get("slug") ?? ""));
  const categoryId = String(form.get("categoryId") ?? "").trim();
  const rawSummaryHtml = String(form.get("summaryHtml") ?? "");
  const summaryHtml = rawSummaryHtml ? sanitizeNewsHtml(rawSummaryHtml) : "";
  const summary = (summaryHtml ? richHtmlToText(summaryHtml) : String(form.get("summary") ?? "").trim()).trim();
  const reporterName = String(form.get("reporterName") ?? "").trim();
  const location = String(form.get("location") ?? "").trim();
  const rawHtml = String(form.get("contentHtml") ?? "");
  const contentHtml = rawHtml ? sanitizeNewsHtml(rawHtml) : "";
  const content = contentHtml ? richHtmlToText(contentHtml) : String(form.get("content") ?? "").trim();
  const seoTitle = String(form.get("seoTitle") ?? "").trim();
  const metaDescription = String(form.get("metaDescription") ?? "").trim();
  const focusKeyword = String(form.get("focusKeyword") ?? "").trim();
  const ogTitle = String(form.get("ogTitle") ?? "").trim();
  const ogDescription = String(form.get("ogDescription") ?? "").trim();

  let tagIds: string[];
  try {
    const raw = JSON.parse(String(form.get("tags") ?? "[]"));
    if (!Array.isArray(raw) || !raw.every((item) => typeof item === "string")) throw new Error("Invalid tags");
    tagIds = [...new Set(raw)].slice(0, 15);
  } catch {
    return { error: "Invalid tag selection." } as const;
  }

  if (!title || !slug || !categoryId || !summary || !content || !reporterName) {
    return { error: "Please complete the headline, reporter, category, summary and article content." } as const;
  }
  if (!["Wasi Siddiqui", "Asif Khan", "Shah Times Reporter"].includes(reporterName)) {
    return { error: "Please select a valid reporter." } as const;
  }
  if (location.length > 160) {
    return { error: "Location must be 160 characters or fewer." } as const;
  }
  if (
    title.length > 180 ||
    titleHtml.length > 12000 ||
    slug.length > 120 ||
    summary.length > 500 ||
    summaryHtml.length > 30000 ||
    content.length > 50000 ||
    contentHtml.length > 120000
  ) {
    return { error: "One or more article fields exceed the allowed length." } as const;
  }
  if (seoTitle.length > 180 || metaDescription.length > 300 || focusKeyword.length > 100 || ogTitle.length > 180 || ogDescription.length > 300) {
    return { error: "One or more SEO fields exceed the allowed length." } as const;
  }

  const categorySnapshot = await adminDb.collection("categories")
    .where(FieldPath.documentId(), "==", categoryId)
    .select("name", "active", "status")
    .limit(1)
    .get();
  const categoryData = categorySnapshot.docs[0]?.data();
  if (!categoryData || !isActive(categoryData)) {
    return { error: "The selected category is unavailable. Refresh and select another." } as const;
  }

  const category = String(categoryData.name ?? "").trim();
  const tags = await readTags(tagIds);
  if (!tags) return { error: "One or more selected tags are unavailable. Refresh and try again." } as const;

  return {
    value: {
      title, titleHtml, slug, categoryId, category, summary, summaryHtml,
      content, contentHtml, reporterName, location,
      tags, tagIds,
      seo: {
        title: seoTitle || title,
        metaDescription,
        focusKeyword,
        ogTitle: ogTitle || seoTitle || title,
        ogDescription: ogDescription || metaDescription || summary,
      },
    },
  } as const;
}

type NewsListScope = "all" | "published" | "drafts";

const NEWS_LIST_FIELDS = [
  "title", "slug", "category", "categoryId", "summary", "imageUrl", "imagePath",
  "reporterName", "reporterProfile.name", "location", "viewCount", "authorUid",
  "authorName", "status", "isPublished", "published", "createdAt", "updatedAt",
];
const PUBLISHED_NEWS_FILTER = Filter.or(
  Filter.where("status", "in", ["published", "approved", "live"]),
  Filter.where("isPublished", "==", true),
  Filter.where("published", "==", true),
);

function matchesNewsScope(data: Record<string, any>, role: string, uid: string, scope: NewsListScope) {
  const published = isPubliclyPublished(data);
  if (role === "reporter") return data.authorUid === uid && !published;
  if (scope === "published") return published;
  if (scope === "drafts") return !published;
  return true;
}

function matchesNewsSearch(data: Record<string, any>, queryText: string) {
  if (!queryText) return true;
  return [
    data.title, data.summary, data.category, data.authorName,
    data.reporterName, data.reporterProfile?.name, data.location, data.slug,
  ].map((value) => String(value ?? "")).join(" ").toLocaleLowerCase("hi-IN").includes(queryText);
}

function serializeNewsListItem(doc: FirebaseFirestore.QueryDocumentSnapshot) {
  const data = doc.data();
  return {
    id: doc.id,
    title: String(data.title ?? ""),
    slug: String(data.slug ?? ""),
    category: String(data.category ?? ""),
    categoryId: String(data.categoryId ?? ""),
    summary: String(data.summary ?? ""),
    content: "",
    contentHtml: "",
    tags: [],
    tagIds: [],
    imageUrl: String(data.imageUrl ?? ""),
    imagePath: String(data.imagePath ?? ""),
    seo: {},
    reporterProfile: data.reporterProfile?.name ? { name: String(data.reporterProfile.name) } : null,
    reporterName: String(data.reporterName ?? data.reporterProfile?.name ?? ""),
    location: String(data.location ?? ""),
    viewCount: Number.isSafeInteger(data.viewCount) && data.viewCount >= 0 ? data.viewCount : 0,
    authorUid: String(data.authorUid ?? ""),
    authorName: String(data.authorName ?? ""),
    status: String(data.status ?? (isPubliclyPublished(data) ? "published" : "draft")),
    createdAt: dateValue(data.createdAt),
    updatedAt: dateValue(data.updatedAt),
  };
}

async function fetchNewsListPage(
  role: string,
  uid: string,
  scope: NewsListScope,
  cursorValue: string,
  rawQuery: string,
) {
  const collection = adminDb.collection("news");
  const cursor = decodeCmsCursor(cursorValue || null);
  let query = collection.select(...NEWS_LIST_FIELDS);

  if (scope === "published" && role !== "reporter") {
    query = query.where(PUBLISHED_NEWS_FILTER);
  }
  if (role === "reporter") {
    query = query.where("authorUid", "==", uid);
  }

  query = applyCmsCursor(cmsOrderByCreatedAt(query), cursor);

  // Each request reads at most ten lightweight documents. Scope/search
  // filtering is applied to this page and the cursor advances past every
  // scanned document, so Load more continues without repeating or skipping.
  const snapshot = await query.limit(CMS_PAGE_SIZE).get();
  const items = snapshot.docs
    .filter((doc) => matchesNewsScope(doc.data(), role, uid, scope))
    .filter((doc) => matchesNewsSearch(doc.data(), rawQuery))
    .map(serializeNewsListItem);
  const lastDoc = snapshot.docs[snapshot.docs.length - 1];
  const hasMore = snapshot.size === CMS_PAGE_SIZE;

  return {
    items,
    nextCursor: hasMore && lastDoc ? cmsCreatedAtCursor(lastDoc) : null,
    hasMore: Boolean(hasMore && lastDoc),
  };
}

const getCachedNewsListPage = unstable_cache(
  async (role: string, uid: string, scope: NewsListScope, cursor: string, queryText: string) =>
    fetchNewsListPage(role, uid, scope, cursor, queryText),
  ["shah-times-cms-news-list-page-v2"],
  { revalidate: 30, tags: [CMS_CACHE_TAGS.news] },
);

function serializeFullNews(doc: FirebaseFirestore.DocumentSnapshot) {
  const data = doc.data() ?? {};
  return {
    id: doc.id,
    title: String(data.title ?? ""),
    titleHtml: String(data.titleHtml ?? ""),
    slug: String(data.slug ?? ""),
    category: String(data.category ?? ""),
    categoryId: String(data.categoryId ?? ""),
    summary: String(data.summary ?? ""),
    summaryHtml: String(data.summaryHtml ?? ""),
    content: String(data.content ?? ""),
    contentHtml: String(data.contentHtml ?? ""),
    tags: Array.isArray(data.tags) ? data.tags : [],
    tagIds: Array.isArray(data.tagIds) ? data.tagIds : [],
    imageUrl: String(data.imageUrl ?? ""),
    imagePath: String(data.imagePath ?? ""),
    seo: data.seo ?? {},
    reporterProfile: data.reporterProfile ?? null,
    reporterName: String(data.reporterName ?? data.reporterProfile?.name ?? ""),
    location: String(data.location ?? ""),
    viewCount: Number.isSafeInteger(data.viewCount) && data.viewCount >= 0 ? data.viewCount : 0,
    authorUid: String(data.authorUid ?? ""),
    authorName: String(data.authorName ?? ""),
    status: String(data.status ?? (isPubliclyPublished(data) ? "published" : "draft")),
    createdAt: dateValue(data.createdAt),
    updatedAt: dateValue(data.updatedAt),
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (id) {
      if (id.includes("/")) return NextResponse.json({ error: "Invalid news article." }, { status: 400 });
      const snapshot = await adminDb.collection("news").doc(id).get();
      if (!snapshot.exists) return NextResponse.json({ error: "News article not found." }, { status: 404 });
      const data = snapshot.data() ?? {};
      if (auth.user.role === "reporter" && (data.authorUid !== auth.user.uid || isPubliclyPublished(data))) {
        return NextResponse.json({ error: "You can only edit your own unpublished drafts." }, { status: 403 });
      }
      if (auth.user.role !== "reporter" && auth.user.role !== "admin" && auth.user.role !== "verifier") {
        return NextResponse.json({ error: "You are not authorized to view this article." }, { status: 403 });
      }
      return NextResponse.json({ item: serializeFullNews(snapshot) }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const scopeValue = request.nextUrl.searchParams.get("scope") ?? "all";
    if (!["all", "published", "drafts"].includes(scopeValue)) {
      return NextResponse.json({ error: "Invalid news filter." }, { status: 400 });
    }
    const scope = scopeValue as NewsListScope;
    if (auth.user.role === "reporter" && scope !== "drafts") {
      return NextResponse.json({ error: "You can only view your own drafts here." }, { status: 403 });
    }

    const cursor = request.nextUrl.searchParams.get("cursor") ?? "";
    const queryText = (request.nextUrl.searchParams.get("q") ?? "").trim().toLocaleLowerCase("hi-IN").slice(0, 120);
    const result = await getCachedNewsListPage(auth.user.role, auth.user.uid, scope, cursor, queryText);

    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("News list loading failed:", error);
    return NextResponse.json({ error: "Unable to load news articles." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let newImagePath: string | null = null;
  let oldImagePath: string | null = null;

  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      if (auth.user.role !== "admin" && auth.user.role !== "verifier") {
        return NextResponse.json({ error: "Only an administrator or verifier can change publication status." }, { status: 403 });
      }
      const body = await request.json().catch(() => null);
      const id = typeof body?.id === "string" ? body.id.trim() : "";
      if (!id || id.includes("/")) {
        return NextResponse.json({ error: "Invalid news article." }, { status: 400 });
      }

      const ref = adminDb.collection("news").doc(id);
      const existingSnapshot = await adminDb.collection("news")
        .where(FieldPath.documentId(), "==", id)
        .select(
          "title", "titleHtml", "slug", "category", "categoryId", "categorySlug",
          "summary", "summaryHtml", "tags", "tagIds", "imageUrl", "location",
          "reporterName", "reporterProfile.name", "authorName", "authorUid", "status",
          "isPublished", "published", "viewCount", "createdAt", "publishedAt", "updatedAt", "readTime",
        )
        .limit(1)
        .get();
      const existing = existingSnapshot.docs[0];
      if (!existing) return NextResponse.json({ error: "News article not found." }, { status: 404 });

      // All News can update the website's manually maintained view count.
      // Keep this separate from publication-status changes so the existing
      // status workflow and permissions remain unchanged.
      if (Object.prototype.hasOwnProperty.call(body ?? {}, "viewCount")) {
        const viewCount = body.viewCount;
        if (!Number.isSafeInteger(viewCount) || viewCount < 0 || viewCount > 2_147_483_647) {
          return NextResponse.json({ error: "View count must be a whole number between 0 and 2,147,483,647." }, { status: 400 });
        }

        await ref.update({
          viewCount,
          viewCountUpdatedAt: FieldValue.serverTimestamp(),
          viewCountUpdatedBy: auth.user.uid,
          updatedBy: auth.user.uid,
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (isPubliclyPublished(existing.data() ?? {})) {
          await syncPublicNewsIndex(id, { ...(existing.data() ?? {}), viewCount });
          await revalidateWebsiteContent("news");
        }
        invalidateCmsCache(CMS_CACHE_TAGS.news, CMS_CACHE_TAGS.dashboard);

        return NextResponse.json({
          success: true,
          id,
          viewCount,
          message: "View count updated successfully.",
        });
      }

      const status = typeof body?.status === "string" ? body.status.trim().toLowerCase() : "";
      if (!["published", "draft"].includes(status)) {
        return NextResponse.json({ error: "Invalid publication status." }, { status: 400 });
      }

      const publishedAt = status === "published" ? FieldValue.serverTimestamp() : undefined;
      await ref.update({
        status,
        isPublished: status === "published",
        published: status === "published",
        ...(status === "published" ? {
          publishedAt,
          publishedBy: auth.user.uid,
          publishedByName: auth.user.name || auth.user.email,
        } : {}),
        updatedBy: auth.user.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      await syncPublicNewsIndex(id, {
        ...(existing.data() ?? {}),
        status,
        isPublished: status === "published",
        published: status === "published",
        ...(publishedAt ? { publishedAt } : {}),
      });
      invalidateCmsCache(CMS_CACHE_TAGS.news, CMS_CACHE_TAGS.dashboard, CMS_CACHE_TAGS.specialCoverage);
      const websiteRevalidated = await revalidateWebsiteContent("news");
      return NextResponse.json({
        success: true,
        id,
        status,
        websiteRevalidated,
        message: status === "published" ? "News published successfully." : "News moved back to drafts.",
      });
    }

    const form = await request.formData();
    const id = String(form.get("id") ?? "").trim();
    if (!id || id.includes("/")) {
      return NextResponse.json({ error: "Invalid news article." }, { status: 400 });
    }

    const newsRef = adminDb.collection("news").doc(id);
    const existing = await newsRef.get();
    if (!existing.exists) return NextResponse.json({ error: "News article not found." }, { status: 404 });

    const existingData = existing.data()!;
    if (auth.user.role === "reporter") {
      if (existingData.authorUid !== auth.user.uid || existingData.status !== "draft") {
        return NextResponse.json({ error: "You can only edit your own draft articles." }, { status: 403 });
      }
    } else if (auth.user.role !== "admin" && auth.user.role !== "verifier") {
      return NextResponse.json({ error: "You are not authorized to edit news." }, { status: 403 });
    }

    const parsed = await parseArticleForm(form);
    if ("error" in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const article = parsed.value;
    const duplicate = await adminDb.collection("news").where("slug", "==", article.slug).select("slug").limit(5).get();
    if (duplicate.docs.some((doc) => doc.id !== id)) {
      return NextResponse.json({ error: "This article URL already exists. Use a different slug." }, { status: 409 });
    }

    let imageUrl = String(existingData.imageUrl ?? "");
    let imagePath = String(existingData.imagePath ?? "");
    const image = form.get("image");

    if (image instanceof File && image.size > 0) {
      if (!ALLOWED_IMAGE_TYPES.has(image.type) || image.size > MAX_IMAGE_SIZE) {
        return NextResponse.json({ error: "Featured image must be JPG, PNG or WEBP and no larger than 4 MB." }, { status: 400 });
      }

      const extension = image.type === "image/jpeg" ? "jpg" : image.type.split("/")[1];
      newImagePath = `news/${auth.user.uid}/${randomUUID()}.${extension}`;
      const token = randomUUID();

      await adminStorage.bucket().file(newImagePath).save(
        Buffer.from(await image.arrayBuffer()),
        {
          resumable: false,
          metadata: {
            contentType: image.type,
            metadata: { firebaseStorageDownloadTokens: token },
          },
        }
      );

      imagePath = newImagePath;
      imageUrl =
        `https://firebasestorage.googleapis.com/v0/b/${adminStorage.bucket().name}/o/` +
        `${encodeURIComponent(imagePath)}?alt=media&token=${token}`;
      oldImagePath = String(existingData.imagePath ?? "");
    }

    const previousReporterProfile = existingData.reporterProfile ?? {};
    const reporterProfile = {
      ...previousReporterProfile,
      uid: previousReporterProfile.uid ?? existingData.authorUid ?? auth.user.uid,
      name: article.reporterName,
      designation: previousReporterProfile.designation ?? auth.user.reporterDesignation ?? "Shah Times Reporter",
      bio: previousReporterProfile.bio ?? auth.user.reporterBio ?? REPORTER_BIO,
    };

    await newsRef.update({
      ...article,
      reporterName: article.reporterName,
      location: article.location,
      imageUrl,
      imagePath,
      seo: { ...article.seo, ogImage: imageUrl },
      reporterProfile,
      updatedBy: auth.user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedArticle = { ...existingData, ...article, imageUrl, imagePath, reporterProfile, updatedAt: new Date() };
    let websiteRevalidated = false;
    if (isPubliclyPublished(updatedArticle)) {
      await syncPublicNewsIndex(id, updatedArticle);
      websiteRevalidated = await revalidateWebsiteContent("news");
    }
    invalidateCmsCache(CMS_CACHE_TAGS.news, CMS_CACHE_TAGS.dashboard, CMS_CACHE_TAGS.specialCoverage);

    if (oldImagePath && oldImagePath !== imagePath) {
      try { await adminStorage.bucket().file(oldImagePath).delete(); } catch {}
    }

    return NextResponse.json({
      success: true,
      message: "News article updated successfully.",
      id,
      status: existingData.status ?? "draft",
      websiteRevalidated,
    });
  } catch (error) {
    console.error("News update failed:", error);
    if (newImagePath) {
      try { await adminStorage.bucket().file(newImagePath).delete(); } catch {}
    }
    return NextResponse.json({ error: "Unable to update this news article." }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;
    if (auth.user.role !== "admin" && auth.user.role !== "verifier") {
      return NextResponse.json({ error: "Only an administrator or verifier can delete news." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id || id.includes("/")) {
      return NextResponse.json({ error: "Invalid news article." }, { status: 400 });
    }

    const matches = await adminDb.collection("news")
      .where(FieldPath.documentId(), "==", id)
      .select("imagePath", "contentHtml")
      .limit(1)
      .get();
    const snapshot = matches.docs[0];
    if (!snapshot) {
      return NextResponse.json({ error: "News article not found." }, { status: 404 });
    }

    const data = snapshot.data() ?? {};
    await snapshot.ref.delete();
    await deletePublicNewsIndex(id);

    // Remove references from special-coverage groups so the website cannot
    // retain a dangling link to a deleted story.
    const coverages = await adminDb.collection("specialCoverage")
      .where("newsIds", "array-contains", id)
      .select("newsIds")
      .get();
    if (!coverages.empty) {
      const batch = adminDb.batch();
      for (const coverage of coverages.docs) {
        const currentIds = Array.isArray(coverage.data().newsIds) ? coverage.data().newsIds : [];
        batch.update(coverage.ref, {
          newsIds: currentIds.filter((newsId: unknown) => newsId !== id),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }
    invalidateCmsCache(CMS_CACHE_TAGS.news, CMS_CACHE_TAGS.dashboard, CMS_CACHE_TAGS.specialCoverage);
    await revalidateWebsiteContent("news");
    await revalidateWebsiteContent("specialCoverage");

    const imagePaths = new Set<string>();
    const featuredPath = typeof data.imagePath === "string" ? data.imagePath : "";
    if (featuredPath) imagePaths.add(featuredPath);

    // Inline editor images are stored below news/{uid}/inline/. Recover their
    // object paths from the saved HTML so deleting an article also removes
    // the uploaded inline images rather than leaving orphaned Storage files.
    const html = String(data.contentHtml ?? "");
    const storageUrlPattern = /https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?"'\s)]+)/g;
    for (const match of html.matchAll(storageUrlPattern)) {
      try {
        const objectPath = decodeURIComponent(match[1]);
        if (objectPath.startsWith("news/") && !objectPath.includes("..")) {
          imagePaths.add(objectPath);
        }
      } catch {
        // Ignore malformed image URLs; the article and other files still delete.
      }
    }

    for (const imagePath of imagePaths) {
      try {
        await adminStorage.bucket().file(imagePath).delete();
      } catch (error) {
        console.warn("Deleted news image cleanup failed:", imagePath, error);
      }
    }

    return NextResponse.json({ success: true, message: "News article and its uploaded images deleted from Firebase." });
  } catch (error) {
    console.error("News deletion failed:", error);
    return NextResponse.json({ error: "Unable to delete this news article." }, { status: 500 });
  }
}
