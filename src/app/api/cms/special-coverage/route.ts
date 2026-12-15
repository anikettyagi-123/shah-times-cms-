import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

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

export async function GET() {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const [coverageSnapshot, newsSnapshot] = await Promise.all([
      adminDb.collection("specialCoverage").limit(300).get(),
      adminDb.collection("news").limit(1000).get(),
    ]);

    const coverages = coverageSnapshot.docs.map((doc) => {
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

    coverages.sort((a, b) => (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0));

    const news = newsSnapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title ?? ""),
        slug: String(data.slug ?? ""),
        summary: String(data.summary ?? ""),
        imageUrl: String(data.imageUrl ?? ""),
        status: String(data.status ?? "draft"),
        category: String(data.category ?? ""),
        createdAt: serializeDate(data.createdAt),
      };
    });

    news.sort((a, b) => (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0));

    return NextResponse.json({ coverages, news });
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
      const snapshots = await Promise.all(uniqueIds.map((newsId) => adminDb.collection("news").doc(newsId).get()));
      if (snapshots.some((snapshot) => !snapshot.exists)) {
        return NextResponse.json({ error: "One or more selected news articles no longer exist." }, { status: 400 });
      }
    }

    const ref = adminDb.collection("specialCoverage").doc(id);
    const existing = await ref.get();
    if (!existing.exists) return NextResponse.json({ error: "Special coverage not found." }, { status: 404 });

    const updates: Record<string, unknown> = {
      updatedBy: auth.user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (title !== undefined) updates.title = title;
    if (newsIds !== undefined) updates.newsIds = [...new Set(newsIds as string[])];
    if (active !== undefined) updates.active = active;

    await ref.update(updates);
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
    const doc = await ref.get();
    if (!doc.exists) return NextResponse.json({ error: "Special coverage not found." }, { status: 404 });

    const imagePath = doc.data()?.coverImagePath;
    await ref.delete();
    if (imagePath) {
      try { await adminStorage.bucket().file(String(imagePath)).delete(); } catch {}
    }
    return NextResponse.json({ success: true, message: "Special coverage deleted." });
  } catch (error) {
    console.error("Special coverage deletion failed:", error);
    return NextResponse.json({ error: "Unable to delete special coverage." }, { status: 500 });
  }
}
