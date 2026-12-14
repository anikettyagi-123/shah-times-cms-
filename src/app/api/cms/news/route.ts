import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { richHtmlToText, sanitizeNewsHtml } from "@/lib/news-rich-content";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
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
  const title = String(form.get("title") ?? "").trim();
  const slug = makeSlug(String(form.get("slug") ?? ""));
  const categoryId = String(form.get("categoryId") ?? "").trim();
  const summary = String(form.get("summary") ?? "").trim();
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

  if (!title || !slug || !categoryId || !summary || !content) {
    return { error: "Please complete the headline, category, summary and article content." } as const;
  }
  if (title.length > 180 || slug.length > 120 || summary.length > 500 || content.length > 50000 || contentHtml.length > 120000) {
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
      title, slug, categoryId, category, summary, content, contentHtml,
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

    const snapshot = await adminDb.collection("news").orderBy("createdAt", "desc").limit(250).get();
    let docs = snapshot.docs;

    if (auth.user.role === "reporter") {
      docs = docs.filter((doc) => doc.data().authorUid === auth.user!.uid && doc.data().status === "draft");
    } else if (scope === "published") {
      docs = docs.filter((doc) => doc.data().status === "published");
    } else if (scope === "drafts") {
      docs = docs.filter((doc) => doc.data().status === "draft");
    }

    const items = docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title ?? ""),
        slug: String(data.slug ?? ""),
        category: String(data.category ?? ""),
        categoryId: String(data.categoryId ?? ""),
        summary: String(data.summary ?? ""),
        content: String(data.content ?? ""),
        contentHtml: String(data.contentHtml ?? ""),
        tags: Array.isArray(data.tags) ? data.tags : [],
        tagIds: Array.isArray(data.tagIds) ? data.tagIds : [],
        imageUrl: String(data.imageUrl ?? ""),
        imagePath: String(data.imagePath ?? ""),
        seo: data.seo ?? {},
        reporterProfile: data.reporterProfile ?? null,
        authorUid: String(data.authorUid ?? ""),
        authorName: String(data.authorName ?? ""),
        status: String(data.status ?? "draft"),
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
        return NextResponse.json({ error: "Featured image must be JPG, PNG or WEBP and no larger than 5 MB." }, { status: 400 });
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

    const reporterProfile = existingData.reporterProfile ?? {
      uid: existingData.authorUid ?? auth.user.uid,
      name: existingData.authorName ?? auth.user.name ?? auth.user.email,
      designation: auth.user.reporterDesignation || "Shah Times Reporter",
      bio: auth.user.reporterBio || REPORTER_BIO,
    };

    await newsRef.update({
      ...article,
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
