import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

type ClippingInput = {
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

function isSafeImagePath(path: string, epaperId: string, pageNumber: number, clippingId?: string) {
  const prefix = `epapers/${epaperId}/pages/${pageNumber}/`;
  if (!path.startsWith(prefix) || path.includes("..") || path.startsWith("/")) return false;

  if (clippingId) {
    return new RegExp(
      `^epapers/${epaperId}/pages/${pageNumber}/clippings/[A-Za-z0-9_-]{1,180}-${clippingId}\\.jpg$`
    ).test(path);
  }

  return new RegExp(
    `^epapers/${epaperId}/pages/${pageNumber}/[A-Za-z0-9_-]{1,180}-preview\\.jpg$`
  ).test(path);
}

function isValidDownloadUrl(urlValue: string, bucketName: string, path: string) {
  try {
    const url = new URL(urlValue);
    return (
      url.protocol === "https:" &&
      url.hostname === "firebasestorage.googleapis.com" &&
      url.pathname === `/v0/b/${bucketName}/o/${encodeURIComponent(path)}` &&
      url.searchParams.get("alt") === "media" &&
      Boolean(url.searchParams.get("token"))
    );
  } catch {
    return false;
  }
}

async function verifyUploadedImage(path: string) {
  const [metadata] = await adminStorage.bucket().file(path).getMetadata();
  const size = Number(metadata.size ?? 0);
  if (metadata.contentType !== "image/jpeg" || size <= 0 || size > MAX_IMAGE_SIZE) {
    throw new Error("An uploaded page or clipping image is missing, invalid, or exceeds 10 MB.");
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCmsUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const epaperId = typeof body?.epaperId === "string" ? body.epaperId.trim() : "";
    const pageNumber = Number(body?.pageNumber);
    const pagePath = typeof body?.pagePath === "string" ? body.pagePath : "";
    const pageUrl = typeof body?.pageUrl === "string" ? body.pageUrl : "";
    const rawClippings = Array.isArray(body?.clippings) ? body.clippings : [];

    if (
      !/^[A-Za-z0-9_-]{1,150}$/.test(epaperId) ||
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      pageNumber > 5000
    ) {
      return NextResponse.json({ error: "Invalid e-paper or page number." }, { status: 400 });
    }

    if (
      !isSafeImagePath(pagePath, epaperId, pageNumber) ||
      !isValidDownloadUrl(pageUrl, adminStorage.bucket().name, pagePath)
    ) {
      return NextResponse.json({ error: "Invalid page preview upload details." }, { status: 400 });
    }

    if (rawClippings.length > MAX_CLIPPINGS) {
      return NextResponse.json({ error: `Maximum ${MAX_CLIPPINGS} clippings per page.` }, { status: 400 });
    }

    const clippings: ClippingInput[] = [];
    const seenIds = new Set<string>();

    for (const item of rawClippings) {
      const id = typeof item?.id === "string" ? item.id : "";
      const x = Number(item?.x);
      const y = Number(item?.y);
      const width = Number(item?.width);
      const height = Number(item?.height);
      const imageUrl = typeof item?.imageUrl === "string" ? item.imageUrl : "";
      const storagePath = typeof item?.storagePath === "string" ? item.storagePath : "";

      if (
        !/^[A-Za-z0-9_-]{1,80}$/.test(id) ||
        seenIds.has(id) ||
        ![x, y, width, height].every(Number.isFinite) ||
        x < 0 || y < 0 || width <= 0 || height <= 0 ||
        x + width > 1.001 || y + height > 1.001 ||
        !isSafeImagePath(storagePath, epaperId, pageNumber, id) ||
        !isValidDownloadUrl(imageUrl, adminStorage.bucket().name, storagePath)
      ) {
        return NextResponse.json({ error: "Invalid clipping coordinates or upload details." }, { status: 400 });
      }

      seenIds.add(id);
      clippings.push({ id, x, y, width, height, imageUrl, storagePath });
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const epaperSnapshot = await epaperRef.get();
    if (!epaperSnapshot.exists) {
      return NextResponse.json({ error: "E-paper not found." }, { status: 404 });
    }

    const epaper = epaperSnapshot.data() ?? {};
    if (
      epaper.createdBy !== user.uid &&
      user.role !== "admin" &&
      user.role !== "verifier"
    ) {
      return NextResponse.json({ error: "You cannot add clippings to this e-paper." }, { status: 403 });
    }

    if (epaper.status !== "published") {
      return NextResponse.json({ error: "The e-paper PDF must finish uploading before pages can be saved." }, { status: 409 });
    }

    // Verify every direct browser upload on the server before writing its URL
    // into Firestore. This prevents missing or forged object links.
    await verifyUploadedImage(pagePath);
    await Promise.all(clippings.map((item) => verifyUploadedImage(item.storagePath)));

    const pageRef = epaperRef.collection("pages").doc(`page-${pageNumber}`);
    const [oldPage, oldClippings] = await Promise.all([
      pageRef.get(),
      pageRef.collection("clippings").get(),
    ]);

    const oldPaths = new Set<string>();
    const oldPagePath = oldPage.data()?.storagePath;
    if (typeof oldPagePath === "string" && oldPagePath) oldPaths.add(oldPagePath);
    oldClippings.docs.forEach((doc) => {
      const path = doc.data().storagePath;
      if (typeof path === "string" && path) oldPaths.add(path);
    });

    const batch = adminDb.batch();
    batch.set(
      pageRef,
      {
        pageNumber,
        previewUrl: pageUrl,
        storagePath: pagePath,
        clippingCount: clippings.length,
        updatedBy: user.uid,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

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
        updatedBy: user.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    batch.update(epaperRef, { updatedAt: FieldValue.serverTimestamp() });
    await batch.commit();

    // Only remove the previous assets after the new metadata has committed.
    await Promise.all([...oldPaths].map(async (path) => {
      try { await adminStorage.bucket().file(path).delete(); } catch {
        // Ignore already-removed files so the metadata replacement remains successful.
      }
    }));

    return NextResponse.json({
      success: true,
      pageNumber,
      clippingCount: clippings.length,
      message: "Page preview and clippings saved successfully.",
    });
  } catch (error) {
    console.error("E-paper page save error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to save page." },
      { status: 500 }
    );
  }
}
