import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { richHtmlToText, sanitizeNewsHtml } from "@/lib/news-rich-content";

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
  const docs = await Promise.all(tagIds.map((id) => adminDb.collection("tags").doc(id).get()));
  const tags = docs.filter((doc) => doc.exists && isActive(doc.data())).map((doc) => ({
    id: doc.id,
    name: String(doc.data()?.name ?? "").trim(),
  })).filter((tag) => tag.name);
  if (tags.length !== tagIds.length) return null;
  return tags;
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

  const categoryRef = adminDb.collection("categories").doc(categoryId);
  const categoryDoc = await categoryRef.get();
  if (!categoryDoc.exists || !isActive(categoryDoc.data())) {
    return { error: "The selected category is unavailable. Refresh and select another." } as const;
  }

  const category = String(categoryDoc.data()?.name ?? "").trim();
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

export async function GET(request: NextRequest) {
  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const scope = request.nextUrl.searchParams.get("scope") ?? "all";
    if (!["all", "published", "drafts"].includes(scope)) {
      return NextResponse.json({ error: "Invalid news filter." }, { status: 400 });
    }

    if (auth.user.role === "reporter" && scope !== "drafts") {
      return NextResponse.json({ error: "You can only view your own drafts here." }, { status: 403 });
    }

    // Read the collection without orderBy so legacy documents that predate
    // createdAt are not silently excluded from All News / Published News.
    const snapshot = await adminDb.collection("news").limit(1000).get();
    let docs = [...snapshot.docs].sort((a, b) => {
      const left = a.data().createdAt?.toMillis?.() ?? 0;
      const right = b.data().createdAt?.toMillis?.() ?? 0;
      return right - left;
    });

    const publishedStatuses = new Set(["published", "approved", "live"]);
    const isPublishedDocument = (data: { status?: unknown; isPublished?: boolean; published?: boolean }) =>
      publishedStatuses.has(String(data.status ?? "").toLowerCase())
      || data.isPublished === true
      || data.published === true;

    if (auth.user.role === "reporter") {
      docs = docs.filter((doc) =>
        doc.data().authorUid === auth.user!.uid
        && !isPublishedDocument(doc.data())
      );
    } else if (scope === "published") {
      docs = docs.filter((doc) => isPublishedDocument(doc.data()));
    } else if (scope === "drafts") {
      // Legacy records may use pending_verification, submitted, rejected or
      // pending_review rather than the newer exact "draft" status.
      docs = docs.filter((doc) => !isPublishedDocument(doc.data()));
    }

    const items = docs.map((doc) => {
      const data = doc.data();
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
        viewCount: Number.isSafeInteger(data.viewCount) && data.viewCount >= 0
          ? data.viewCount
          : 0,
        authorUid: String(data.authorUid ?? ""),
        authorName: String(data.authorName ?? ""),
        status: String(
          data.status
          ?? (data.isPublished === true || data.published === true ? "published" : "draft")
        ),
        createdAt: dateValue(data.createdAt),
        updatedAt: dateValue(data.updatedAt),
      };
    });

    return NextResponse.json({ items });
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
      const existing = await ref.get();
      if (!existing.exists) return NextResponse.json({ error: "News article not found." }, { status: 404 });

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

      await ref.update({
        status,
        isPublished: status === "published",
        published: status === "published",
        ...(status === "published" ? {
          publishedAt: FieldValue.serverTimestamp(),
          publishedBy: auth.user.uid,
          publishedByName: auth.user.name || auth.user.email,
        } : {}),
        updatedBy: auth.user.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return NextResponse.json({
        success: true,
        id,
        status,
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
    const duplicate = await adminDb.collection("news").where("slug", "==", article.slug).limit(5).get();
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

    if (oldImagePath && oldImagePath !== imagePath) {
      try { await adminStorage.bucket().file(oldImagePath).delete(); } catch {}
    }

    return NextResponse.json({
      success: true,
      message: "News article updated successfully.",
      id,
      status: existingData.status ?? "draft",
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

    const ref = adminDb.collection("news").doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "News article not found." }, { status: 404 });
    }

    const data = snapshot.data() ?? {};
    await ref.delete();

    // Remove references from special-coverage groups so the website cannot
    // retain a dangling link to a deleted story.
    const coverages = await adminDb.collection("specialCoverage").get();
    const batch = adminDb.batch();
    let changed = false;
    for (const coverage of coverages.docs) {
      const currentIds = Array.isArray(coverage.data().newsIds) ? coverage.data().newsIds : [];
      if (currentIds.includes(id)) {
        batch.update(coverage.ref, {
          newsIds: currentIds.filter((newsId: unknown) => newsId !== id),
          updatedAt: FieldValue.serverTimestamp(),
        });
        changed = true;
      }
    }
    if (changed) await batch.commit();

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
