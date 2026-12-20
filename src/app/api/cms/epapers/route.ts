import { NextRequest, NextResponse } from "next/server";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import type { DocumentReference } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";
import { applyCmsCursor, CMS_PAGE_SIZE, cmsCreatedAtCursor, cmsOrderByCreatedAt, decodeCmsCursor } from "@/lib/cms-pagination";
import { CMS_CACHE_TAGS, invalidateCmsCache, revalidateWebsiteContent } from "@/lib/cms-cache";

export const runtime = "nodejs";

const MAX_PDF_SIZE = 50 * 1024 * 1024;

async function authenticatedUser() {
  const user = await getCmsUser();
  if (!user) {
    return {
      user: null,
      response: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }),
    };
  }
  return { user, response: null };
}

async function fetchEpaperPage(cursorValue: string) {
  let query = cmsOrderByCreatedAt(adminDb.collection("epapers")
    .where("status", "==", "published")
    .select("title", "pdfUrl", "storagePath", "status", "mode", "originalFileName", "createdAt", "createdBy"));
  query = applyCmsCursor(query, decodeCmsCursor(cursorValue || null));
  const snapshot = await query.limit(CMS_PAGE_SIZE).get();
  const hasMore = snapshot.size === CMS_PAGE_SIZE;
  const pageDocs = snapshot.docs;
  const items = pageDocs
    .filter((doc) => Boolean(doc.get("pdfUrl")))
    .map((doc) => {
      const data = doc.data();
      const createdAt = data.createdAt?.toDate?.();
      return {
        id: doc.id,
        title: String(data.title ?? "Untitled E-Paper"),
        pdfUrl: String(data.pdfUrl ?? ""),
        storagePath: String(data.storagePath ?? ""),
        status: String(data.status ?? "published"),
        mode: String(data.mode ?? "upload"),
        originalFileName: String(data.originalFileName ?? ""),
        createdAt: createdAt ? createdAt.toISOString() : null,
      };
    });
  const lastDoc = pageDocs[pageDocs.length - 1];
  return {
    epapers: items,
    nextCursor: hasMore && lastDoc ? cmsCreatedAtCursor(lastDoc) : null,
    hasMore: Boolean(hasMore && lastDoc),
  };
}

const getCachedEpaperPage = unstable_cache(
  async (cursor: string) => fetchEpaperPage(cursor),
  ["shah-times-cms-epaper-page-v1"],
  { revalidate: 45, tags: [CMS_CACHE_TAGS.epapers] },
);

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticatedUser();
    if (!auth.user) return auth.response;
    const cursor = request.nextUrl.searchParams.get("cursor") ?? "";
    const result = await getCachedEpaperPage(cursor);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("E-paper list error:", error);
    return NextResponse.json({ error: "Unable to load previous e-papers." }, { status: 500 });
  }
}

// Prepare a metadata record and server-generated Storage path. The browser then
// uploads directly to Firebase Storage, avoiding the Vercel 4.5 MB body limit.
export async function POST(request: NextRequest) {
  try {
    const auth = await authenticatedUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const title = String(body?.title ?? "").trim();
    const mode = String(body?.mode ?? "upload");
    const originalFileName = String(body?.originalFileName ?? "").trim();
    const fileSize = Number(body?.fileSize);
    const contentType = String(body?.contentType ?? "");

    if (!title || title.length > 180) {
      return NextResponse.json({ error: "Enter an e-paper title of up to 180 characters." }, { status: 400 });
    }
    if (mode !== "upload" && mode !== "clipping") {
      return NextResponse.json({ error: "Invalid e-paper mode." }, { status: 400 });
    }
    if (
      contentType !== "application/pdf" ||
      !originalFileName.toLowerCase().endsWith(".pdf") ||
      !Number.isFinite(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_PDF_SIZE
    ) {
      return NextResponse.json({ error: "Please select a valid PDF smaller than 50 MB." }, { status: 400 });
    }

    const epaperRef = adminDb.collection("epapers").doc();
    const storagePath = `epapers/${epaperRef.id}/${epaperRef.id}.pdf`;

    await epaperRef.set({
      title,
      storagePath,
      originalFileName,
      mode,
      status: "uploading",
      createdBy: auth.user.uid,
      createdByName: auth.user.name || auth.user.email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      epaper: { id: epaperRef.id, title, storagePath, mode },
    });
  } catch (error) {
    console.error("E-paper preparation error:", error);
    return NextResponse.json({ error: "Unable to prepare e-paper upload." }, { status: 500 });
  }
}

// Complete the direct browser upload only after the server verifies the actual
// object exists, is a PDF and is within the configured size limit.
export async function PUT(request: NextRequest) {
  try {
    const auth = await authenticatedUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const epaperId = String(body?.epaperId ?? "");
    const storagePath = String(body?.storagePath ?? "");
    const pdfUrl = String(body?.pdfUrl ?? "");

    if (
      !/^[A-Za-z0-9_-]{1,150}$/.test(epaperId) ||
      storagePath !== `epapers/${epaperId}/${epaperId}.pdf` ||
      !pdfUrl.startsWith("https://firebasestorage.googleapis.com/") ||
      !pdfUrl.includes(encodeURIComponent(storagePath))
    ) {
      return NextResponse.json({ error: "Invalid uploaded e-paper details." }, { status: 400 });
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const snapshot = await adminDb.collection("epapers")
      .where(FieldPath.documentId(), "==", epaperId)
      .select("createdBy", "storagePath", "status", "title", "mode")
      .limit(1)
      .get();
    const existingSnapshot = snapshot.docs[0];
    if (!existingSnapshot) {
      return NextResponse.json({ error: "E-paper upload session not found." }, { status: 404 });
    }

    const existing = existingSnapshot.data();
    if (
      existing.createdBy !== auth.user.uid &&
      auth.user.role !== "admin" &&
      auth.user.role !== "verifier"
    ) {
      return NextResponse.json({ error: "You cannot complete this e-paper upload." }, { status: 403 });
    }
    if (existing.storagePath !== storagePath || existing.status !== "uploading") {
      return NextResponse.json({ error: "This e-paper upload session is no longer valid." }, { status: 409 });
    }

    const [metadata] = await adminStorage.bucket().file(storagePath).getMetadata();
    const uploadedSize = Number(metadata.size ?? 0);
    if (
      metadata.contentType !== "application/pdf" ||
      uploadedSize <= 0 ||
      uploadedSize > MAX_PDF_SIZE
    ) {
      return NextResponse.json({ error: "Uploaded PDF is invalid or exceeds 50 MB." }, { status: 400 });
    }

    await epaperRef.update({
      pdfUrl,
      status: "published",
      publishedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    invalidateCmsCache(CMS_CACHE_TAGS.epapers);
    const websiteRevalidated = await revalidateWebsiteContent("epaper");

    return NextResponse.json({
      websiteRevalidated,
      success: true,
      epaper: { id: epaperId, title: existing.title, pdfUrl, mode: existing.mode },
    });
  } catch (error) {
    console.error("E-paper completion error:", error);
    return NextResponse.json({ error: "Unable to finish e-paper upload." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authenticatedUser();
    if (!auth.user) return auth.response;
    if (auth.user.role !== "admin" && auth.user.role !== "verifier") {
      return NextResponse.json({ error: "Only an administrator or verifier can edit e-papers." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (!id || id.includes("/") || !title || title.length > 180) {
      return NextResponse.json({ error: "Enter a valid e-paper title." }, { status: 400 });
    }

    const ref = adminDb.collection("epapers").doc(id);
    const snapshot = await adminDb.collection("epapers")
      .where(FieldPath.documentId(), "==", id)
      .select("title")
      .limit(1)
      .get();
    if (snapshot.empty) return NextResponse.json({ error: "E-paper not found." }, { status: 404 });

    await ref.update({ title, updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.user.uid });
    invalidateCmsCache(CMS_CACHE_TAGS.epapers);
    const websiteRevalidated = await revalidateWebsiteContent("epaper");
    return NextResponse.json({ success: true, websiteRevalidated, message: "E-paper title updated." });
  } catch (error) {
    console.error("E-paper rename error:", error);
    return NextResponse.json({ error: "Unable to update e-paper title." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await authenticatedUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id || id.includes("/")) {
      return NextResponse.json({ error: "Invalid e-paper." }, { status: 400 });
    }

    const epaperRef = adminDb.collection("epapers").doc(id);
    const snapshot = await adminDb.collection("epapers")
      .where(FieldPath.documentId(), "==", id)
      .select("createdBy", "status")
      .limit(1)
      .get();
    const record = snapshot.docs[0]?.data();
    if (!record) return NextResponse.json({ error: "E-paper not found." }, { status: 404 });
    const elevated = auth.user.role === "admin" || auth.user.role === "verifier";
    const ownerCleanup = record.createdBy === auth.user.uid && record.status === "uploading";
    if (!elevated && !ownerCleanup) {
      return NextResponse.json({ error: "Only an administrator or verifier can delete e-papers." }, { status: 403 });
    }

    // Explicitly remove page and clipping metadata; Firestore does not cascade
    // delete subcollections when the parent e-paper is removed.
    const pages = await epaperRef.collection("pages").select("pageNumber").get();
    const refsToDelete: DocumentReference[] = [];
    for (const page of pages.docs) {
      const clippings = await page.ref.collection("clippings").select("storagePath").get();
      refsToDelete.push(...clippings.docs.map((doc) => doc.ref), page.ref);
    }
    while (refsToDelete.length) {
      const batch = adminDb.batch();
      refsToDelete.splice(0, 450).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    await epaperRef.delete();

    // Remove the original PDF, page previews and clipping images together.
    try {
      await adminStorage.bucket().deleteFiles({ prefix: `epapers/${id}/` });
    } catch (error) {
      console.warn("E-paper Storage cleanup failed:", error);
    }

    invalidateCmsCache(CMS_CACHE_TAGS.epapers);
    const websiteRevalidated = await revalidateWebsiteContent("epaper");
    return NextResponse.json({ success: true, websiteRevalidated, message: "E-paper and its pages/clippings deleted from Firebase." });
  } catch (error) {
    console.error("E-paper deletion error:", error);
    return NextResponse.json({ error: "Unable to delete e-paper." }, { status: 500 });
  }
}
