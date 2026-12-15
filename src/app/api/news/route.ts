import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import {
  plainTextToNewsHtml,
  richHtmlToText,
  sanitizeNewsHtml,
} from "@/lib/news-rich-content";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const REPORTER_NAMES = new Set([
  "Wasi Siddiqui",
  "Asif Khan",
  "Shah Times Reporter",
]);
const REPORTER_BIO =
  "शाह टाइम्स के वरिष्ठ संवाददाता। स्थानीय, राजनीतिक, अपराध, शिक्षा एवं सामाजिक विषयों पर नियमित रिपोर्टिंग।";

function makeSlug(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function isActive(
  data: { active?: boolean; status?: string } | undefined
) {
  return data?.active !== false && data?.status !== "inactive";
}

const IMPORTANT_DEFAULT_TAGS = [
  "ब्रेकिंग न्यूज़",
  "ताज़ा खबर",
  "मुख्य खबर",
  "मुख्य समाचार",
  "बड़ी खबर",
  "ताज़ा अपडेट",
  "विशेष रिपोर्ट",
  "एक्सक्लूसिव",
  "लाइव अपडेट",
];

async function getTagsWithDefaults() {
  const collection = adminDb.collection("tags");
  const snapshot = await collection.get();
  const existing = new Set(
    snapshot.docs.map((doc) =>
      String(doc.data().name ?? "").trim().toLocaleLowerCase()
    )
  );
  const existingIds = new Set(snapshot.docs.map((doc) => doc.id));
  const batch = adminDb.batch();
  let changed = false;

  for (const name of IMPORTANT_DEFAULT_TAGS) {
    if (existing.has(name.toLocaleLowerCase())) continue;

    let id = `default-${Buffer.from(name).toString("base64url")}`;
    if (existingIds.has(id)) {
      id = `${id}-${randomUUID().slice(0, 8)}`;
    }
    existingIds.add(id);

    batch.set(collection.doc(id), {
      name,
      active: true,
      isBuiltIn: true,
      createdBy: "system",
      updatedBy: "system",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    existing.add(name.toLocaleLowerCase());
    changed = true;
  }

  if (!changed) return snapshot;
  await batch.commit();
  return collection.get();
}

export async function GET() {
  try {
    const user = await getCmsUser();

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const [categorySnapshot, tagSnapshot] = await Promise.all([
      adminDb.collection("categories").get(),
      getTagsWithDefaults(),
    ]);

    const categories = categorySnapshot.docs
      .filter((doc) => isActive(doc.data()))
      .map((doc) => ({
        id: doc.id,
        name: String(doc.data().name ?? "").trim(),
      }))
      .filter((item) => item.name)
      .sort((a, b) => a.name.localeCompare(b.name));

    const tags = tagSnapshot.docs
      .filter((doc) => isActive(doc.data()))
      .map((doc) => ({
        id: doc.id,
        name: String(doc.data().name ?? "").trim(),
      }))
      .filter((item) => item.name)
      .sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({ categories, tags });
  } catch (error) {
    console.error("Loading news options failed:", error);

    return NextResponse.json(
      { error: "Unable to load categories and tags." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  let uploadedFilePath: string | null = null;

  try {
    const user = await getCmsUser();

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const formData = await request.formData();

    // Keep a plain-text representation for search, previews and older clients,
    // while also storing sanitized HTML so the public site can render formatting.
    const submittedTitle = String(formData.get("title") ?? "").trim();
    const rawTitleHtml = String(formData.get("titleHtml") ?? "");
    const sanitizedTitleHtml = rawTitleHtml
      ? sanitizeNewsHtml(rawTitleHtml)
      : "";
    const title = (
      sanitizedTitleHtml
        ? richHtmlToText(sanitizedTitleHtml)
        : submittedTitle
    ).trim();
    const titleHtml = sanitizedTitleHtml || plainTextToNewsHtml(title);

    const slug = makeSlug(String(formData.get("slug") ?? ""));
    const categoryId = String(formData.get("categoryId") ?? "").trim();

    const submittedSummary = String(formData.get("summary") ?? "").trim();
    const rawSummaryHtml = String(formData.get("summaryHtml") ?? "");
    const sanitizedSummaryHtml = rawSummaryHtml
      ? sanitizeNewsHtml(rawSummaryHtml)
      : "";
    const summary = (
      sanitizedSummaryHtml
        ? richHtmlToText(sanitizedSummaryHtml)
        : submittedSummary
    ).trim();
    const summaryHtml = sanitizedSummaryHtml || plainTextToNewsHtml(summary);

    const reporterName = String(formData.get("reporterName") ?? "").trim();
    const location = String(formData.get("location") ?? "").trim();

    const submittedContent = String(formData.get("content") ?? "").trim();
    const rawContentHtml = String(formData.get("contentHtml") ?? "");
    const sanitizedContentHtml = rawContentHtml
      ? sanitizeNewsHtml(rawContentHtml)
      : "";
    const content = (
      sanitizedContentHtml
        ? richHtmlToText(sanitizedContentHtml)
        : submittedContent
    ).trim();
    const contentHtml =
      sanitizedContentHtml || plainTextToNewsHtml(content);

    const seoTitle = String(formData.get("seoTitle") ?? "").trim();
    const metaDescription = String(
      formData.get("metaDescription") ?? ""
    ).trim();
    const focusKeyword = String(
      formData.get("focusKeyword") ?? ""
    ).trim();
    const ogTitle = String(formData.get("ogTitle") ?? "").trim();
    const ogDescription = String(
      formData.get("ogDescription") ?? ""
    ).trim();

    const action = String(formData.get("action") ?? "draft");
    const image = formData.get("image");

    if (!title || !slug || !categoryId || !summary || !content || !reporterName) {
      return NextResponse.json(
        {
          error:
            "Please complete the headline, reporter, category, summary and article content.",
        },
        { status: 400 }
      );
    }

    if (!REPORTER_NAMES.has(reporterName)) {
      return NextResponse.json(
        { error: "Please select a valid reporter." },
        { status: 400 }
      );
    }

    if (location.length > 160) {
      return NextResponse.json(
        { error: "Location must be 160 characters or fewer." },
        { status: 400 }
      );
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
      return NextResponse.json(
        { error: "One or more article fields exceed the allowed length." },
        { status: 400 }
      );
    }

    if (
      seoTitle.length > 180 ||
      metaDescription.length > 300 ||
      focusKeyword.length > 100 ||
      ogTitle.length > 180 ||
      ogDescription.length > 300
    ) {
      return NextResponse.json(
        { error: "One or more SEO fields exceed the allowed length." },
        { status: 400 }
      );
    }

    if (action !== "draft" && action !== "submit") {
      return NextResponse.json(
        { error: "Invalid submission action." },
        { status: 400 }
      );
    }

    if (!(image instanceof File) || image.size === 0) {
      return NextResponse.json(
        { error: "A featured image is required." },
        { status: 400 }
      );
    }

    if (!ALLOWED_IMAGE_TYPES.has(image.type)) {
      return NextResponse.json(
        { error: "Featured image must be JPG, PNG or WEBP." },
        { status: 400 }
      );
    }

    if (image.size > MAX_IMAGE_SIZE) {
      return NextResponse.json(
        { error: "Featured image size must be 4 MB or less." },
        { status: 400 }
      );
    }

    let selectedTagIds: string[];

    try {
      const rawTags = JSON.parse(String(formData.get("tags") ?? "[]"));

      if (
        !Array.isArray(rawTags) ||
        !rawTags.every((tag) => typeof tag === "string")
      ) {
        throw new Error("Invalid tags");
      }

      selectedTagIds = [...new Set(rawTags)].slice(0, 15);
    } catch {
      return NextResponse.json(
        { error: "Invalid tag selection." },
        { status: 400 }
      );
    }

    const categoryRef = adminDb.collection("categories").doc(categoryId);
    const categorySnapshot = await categoryRef.get();

    if (!categorySnapshot.exists || !isActive(categorySnapshot.data()!)) {
      return NextResponse.json(
        {
          error:
            "The selected category is unavailable. Please refresh and select another.",
        },
        { status: 400 }
      );
    }

    const categoryName = String(categorySnapshot.data()?.name ?? "").trim();

    if (!categoryName) {
      return NextResponse.json(
        { error: "The selected category is invalid." },
        { status: 400 }
      );
    }

    const tagDocs = await Promise.all(
      selectedTagIds.map((id) => adminDb.collection("tags").doc(id).get())
    );

    const selectedTags = tagDocs
      .filter((doc) => doc.exists && isActive(doc.data()!))
      .map((doc) => ({
        id: doc.id,
        name: String(doc.data()?.name ?? "").trim(),
      }))
      .filter((tag) => tag.name);

    if (selectedTags.length !== selectedTagIds.length) {
      return NextResponse.json(
        {
          error:
            "One or more selected tags are no longer available. Refresh and try again.",
        },
        { status: 400 }
      );
    }

    const duplicateSlug = await adminDb
      .collection("news")
      .where("slug", "==", slug)
      .limit(1)
      .get();

    if (!duplicateSlug.empty) {
      return NextResponse.json(
        {
          error:
            "This article URL already exists. Please use a different slug.",
        },
        { status: 409 }
      );
    }

    const extension =
      image.type === "image/jpeg"
        ? "jpg"
        : image.type === "image/png"
          ? "png"
          : "webp";

    const filePath = `news/${user.uid}/${randomUUID()}.${extension}`;
    uploadedFilePath = filePath;

    const file = adminStorage.bucket().file(filePath);
    const downloadToken = randomUUID();
    const buffer = Buffer.from(await image.arrayBuffer());

    await file.save(buffer, {
      resumable: false,
      metadata: {
        contentType: image.type,
        metadata: {
          firebaseStorageDownloadTokens: downloadToken,
        },
      },
    });

    const bucketName = adminStorage.bucket().name;
    const imageUrl =
      `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/` +
      `${encodeURIComponent(filePath)}?alt=media&token=${downloadToken}`;

    const status =
      action === "submit"
        ? user.role === "admin"
          ? "published"
          : "pending_verification"
        : "draft";

    const newsRef = adminDb.collection("news").doc();
    const reporterProfile = {
      uid: user.uid,
      name: reporterName,
      designation: "Shah Times Reporter",
      bio: REPORTER_BIO,
    };

    await newsRef.set({
      id: newsRef.id,
      title,
      titleHtml,
      slug,
      category: categoryName,
      categoryId,
      tags: selectedTags.map((tag) => tag.name),
      tagIds: selectedTags.map((tag) => tag.id),
      summary,
      summaryHtml,
      content,
      contentHtml,
      reporterName,
      reporterProfile,
      location,
      imageUrl,
      imagePath: filePath,
      viewCount: 0,

      seo: {
        title: seoTitle || title,
        metaDescription,
        focusKeyword,
        ogTitle: ogTitle || seoTitle || title,
        ogDescription: ogDescription || metaDescription || summary,
        ogImage: imageUrl,
      },

      status,
      isPublished: status === "published",
      published: status === "published",
      authorUid: user.uid,
      authorName: user.name || user.email,
      authorEmail: user.email,

      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),

      ...(status === "published"
        ? {
            publishedAt: FieldValue.serverTimestamp(),
            publishedBy: user.uid,
            publishedByName: user.name || user.email,
          }
        : action === "submit"
          ? { submittedAt: FieldValue.serverTimestamp() }
          : {}),
    });

    return NextResponse.json({
      success: true,
      id: newsRef.id,
      status,
      message:
        status === "draft"
          ? "News saved as draft."
          : status === "published"
            ? "News published successfully."
            : "News submitted for verification.",
    });
  } catch (error) {
    console.error("News creation failed:", error);

    if (uploadedFilePath) {
      try {
        await adminStorage.bucket().file(uploadedFilePath).delete();
      } catch (cleanupError) {
        console.error("Uploaded image cleanup failed:", cleanupError);
      }
    }

    return NextResponse.json(
      { error: "Unable to save news. Please try again." },
      { status: 500 }
    );
  }
}
