import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requireCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

type Clipping = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  imageUrl: string;
  storagePath: string;
};

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_CLIPPINGS = 30;
const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

function isDownloadUrl(value: unknown): value is string {
  return typeof value === "string" &&
    value.startsWith("https://firebasestorage.googleapis.com/");
}

async function verifyUploadedImage(path: string, epaperId: string, pageNumber: number) {
  const expectedPrefix = `epapers/${epaperId}/pages/${pageNumber}/`;
  if (!path.startsWith(expectedPrefix) || path.includes("..")) {
    throw new Error("Invalid Storage path for page image.");
  }

  const [metadata] = await adminStorage.bucket().file(path).getMetadata();
  const size = Number(metadata.size ?? 0);
  if (!ALLOWED_IMAGE_TYPES.includes(String(metadata.contentType ?? "")) ||
      size <= 0 || size > MAX_IMAGE_SIZE) {
    throw new Error("An uploaded image is invalid or exceeds 10 MB.");
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireCmsUser();
    const body = await request.json();

    const epaperId = String(body.epaperId ?? "");
    const pageNumber = Number(body.pageNumber);
    const pagePath = String(body.pagePath ?? "");
    const pageUrl = body.pageUrl;
    const clippings = body.clippings as Clipping[];

    if (!/^[A-Za-z0-9_-]{1,150}$/.test(epaperId) ||
        !Number.isInteger(pageNumber) || pageNumber < 1 ||
        !pagePath || !isDownloadUrl(pageUrl) ||
        !pageUrl.includes(encodeURIComponent(pagePath))) {
      return NextResponse.json({ error: "Invalid e-paper or page information." }, { status: 400 });
    }

    if (!Array.isArray(clippings) || clippings.length > MAX_CLIPPINGS) {
      return NextResponse.json({ error: `Maximum ${MAX_CLIPPINGS} clippings per page.` }, { status: 400 });
    }

    const ids = new Set<string>();
    for (const item of clippings) {
      if (
        !item ||
        typeof item.id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id) ||
        ids.has(item.id) ||
        ![item.x, item.y, item.width, item.height].every(
          (value) => typeof value === "number" && Number.isFinite(value)
        ) ||
        item.x < 0 || item.y < 0 || item.width <= 0 || item.height <= 0 ||
        item.x + item.width > 1.001 || item.y + item.height > 1.001 ||
        !item.storagePath || !isDownloadUrl(item.imageUrl) ||
        !item.imageUrl.includes(encodeURIComponent(item.storagePath))
      ) {
        return NextResponse.json({ error: "Invalid clipping details." }, { status: 400 });
      }
      ids.add(item.id);
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const epaperSnapshot = await epaperRef.get();
    if (!epaperSnapshot.exists) {
      return NextResponse.json({ error: "E-paper not found." }, { status: 404 });
    }
    const epaper = epaperSnapshot.data()!;
    if (epaper.createdBy !== user.uid && user.role !== "admin" && user.role !== "verifier") {
      return NextResponse.json({ error: "You cannot edit this e-paper." }, { status: 403 });
    }

    await verifyUploadedImage(pagePath, epaperId, pageNumber);
    for (const item of clippings) {
      const expectedPrefix = `epapers/${epaperId}/pages/${pageNumber}/clippings/`;
      if (!item.storagePath.startsWith(expectedPrefix) || item.storagePath.includes("..")) {
        return NextResponse.json({ error: "Invalid clipping Storage path." }, { status: 400 });
      }
      await verifyUploadedImage(item.storagePath, epaperId, pageNumber);
    }

    const pageRef = epaperRef.collection("pages").doc(`page-${pageNumber}`);
    const oldPage = await pageRef.get();
    const oldClippings = await pageRef.collection("clippings").get();
    const oldPaths: string[] = [];

    if (oldPage.exists && oldPage.data()?.storagePath) {
      oldPaths.push(String(oldPage.data()!.storagePath));
    }
    oldClippings.docs.forEach((doc) => {
      const path = doc.data().storagePath;
      if (path) oldPaths.push(String(path));
    });

    const batch = adminDb.batch();
    batch.set(pageRef, {
      pageNumber,
      previewUrl: pageUrl,
      storagePath: pagePath,
      clippingCount: clippings.length,
      updatedBy: user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    oldClippings.docs.forEach((doc) => batch.delete(doc.ref));
    for (const item of clippings) {
      batch.set(pageRef.collection("clippings").doc(item.id), {
        id: item.id,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        imageUrl: item.imageUrl,
        storagePath: item.storagePath,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    batch.update(epaperRef, { updatedAt: FieldValue.serverTimestamp() });
    await batch.commit();

    await Promise.all(oldPaths.map(async (path) => {
      try { await adminStorage.bucket().file(path).delete(); } catch { /* Ignore stale files. */ }
    }));

    return NextResponse.json({
      success: true,
      pageNumber,
      clippingCount: clippings.length,
      message: "Page and clippings saved successfully.",
    });
  } catch (error) {
    console.error("E-paper page metadata save error:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Unable to save page.",
    }, { status: 500 });
  }
}
