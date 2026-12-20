
import { NextRequest, NextResponse } from "next/server";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { CMS_CACHE_TAGS, invalidateCmsCache, revalidateWebsiteContent } from "@/lib/cms-cache";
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

function isElevated(user: { role: string }) {
  return user.role === "admin" || user.role === "verifier";
}

function canAccessEpaper(
  user: { uid: string; role: string },
  epaper: Record<string, unknown>
) {
  return epaper.createdBy === user.uid || isElevated(user);
}

function isSafeImagePath(
  path: string,
  epaperId: string,
  pageNumber: number,
  clippingId?: string
) {
  const prefix = `epapers/${epaperId}/pages/${pageNumber}/`;

  if (
    !path.startsWith(prefix) ||
    path.includes("..") ||
    path.startsWith("/")
  ) {
    return false;
  }

  if (clippingId) {
    return new RegExp(
      `^epapers/${epaperId}/pages/${pageNumber}/clippings/[A-Za-z0-9_-]{1,180}-${clippingId}\\.jpg$`
    ).test(path);
  }

  return new RegExp(
    `^epapers/${epaperId}/pages/${pageNumber}/[A-Za-z0-9_-]{1,180}-preview\\.jpg$`
  ).test(path);
}

function isValidDownloadUrl(
  urlValue: string,
  bucketName: string,
  path: string
) {
  try {
    const url = new URL(urlValue);

    return (
      url.protocol === "https:" &&
      url.hostname === "firebasestorage.googleapis.com" &&
      url.pathname ===
        `/v0/b/${bucketName}/o/${encodeURIComponent(path)}` &&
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

  if (
    metadata.contentType !== "image/jpeg" ||
    size <= 0 ||
    size > MAX_IMAGE_SIZE
  ) {
    throw new Error(
      "An uploaded clipping image is missing, invalid, or exceeds 10 MB."
    );
  }
}

/**
 * GET /api/cms/epapers/pages?epaperId=...
 *
 * Returns saved pages and clipping coordinates for the CMS editor.
 */
export async function GET(request: NextRequest) {
  try {
    const user = await getCmsUser();

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const epaperId = request.nextUrl.searchParams.get("epaperId")?.trim() ?? "";

    if (!/^[A-Za-z0-9_-]{1,150}$/.test(epaperId)) {
      return NextResponse.json(
        { error: "Invalid e-paper ID." },
        { status: 400 }
      );
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const epaperSnapshot = await adminDb.collection("epapers")
      .where(FieldPath.documentId(), "==", epaperId)
      .select("title", "pdfUrl", "storagePath", "status", "createdBy")
      .limit(1)
      .get();

    if (epaperSnapshot.empty) {
      return NextResponse.json(
        { error: "E-paper not found." },
        { status: 404 }
      );
    }

    const epaper = epaperSnapshot.docs[0].data() ?? {};

    if (!canAccessEpaper(user, epaper)) {
      return NextResponse.json(
        { error: "You cannot access this e-paper." },
        { status: 403 }
      );
    }

    const pagesSnapshot = await epaperRef
      .collection("pages")
      .orderBy("pageNumber", "asc")
      .select("pageNumber", "previewUrl", "storagePath", "clippingCount", "publicClippings")
      .get();

    // New pages keep a compact clipping summary on the page document. This
    // avoids one subcollection read per page. Older pages transparently fall
    // back to their existing clippings subcollection until they are re-saved.
    const pages = await Promise.all(pagesSnapshot.docs.map(async (pageDoc) => {
      const pageData = pageDoc.data();
      let clippings: ClippingInput[];

      if (Array.isArray(pageData.publicClippings)) {
        clippings = pageData.publicClippings.map((clip: Record<string, unknown>, index: number) => ({
          id: String(clip.id ?? `legacy-${index}`),
          x: Number(clip.x ?? 0),
          y: Number(clip.y ?? 0),
          width: Number(clip.width ?? 0),
          height: Number(clip.height ?? 0),
          imageUrl: String(clip.imageUrl ?? ""),
          storagePath: String(clip.storagePath ?? ""),
        }));
      } else {
        const clippingSnapshot = await pageDoc.ref.collection("clippings")
          .select("x", "y", "width", "height", "imageUrl", "storagePath")
          .get();
        clippings = clippingSnapshot.docs.map((clippingDoc) => {
          const data = clippingDoc.data();
          return {
            id: clippingDoc.id,
            x: Number(data.x ?? 0),
            y: Number(data.y ?? 0),
            width: Number(data.width ?? 0),
            height: Number(data.height ?? 0),
            imageUrl: String(data.imageUrl ?? ""),
            storagePath: String(data.storagePath ?? ""),
          };
        });
      }

      return {
        pageNumber: Number(pageData.pageNumber ?? 0),
        previewUrl: String(pageData.previewUrl ?? ""),
        storagePath: String(pageData.storagePath ?? ""),
        clippingCount: Number(pageData.clippingCount ?? clippings.length),
        clippings,
      };
    }));

    return NextResponse.json({
      success: true,
      epaper: {
        id: epaperId,
        title: String(epaper.title ?? ""),
        pdfUrl: String(epaper.pdfUrl ?? ""),
        storagePath: String(epaper.storagePath ?? ""),
        status: String(epaper.status ?? ""),
      },
      pages,
    });
  } catch (error) {
    console.error("E-paper page loading error:", error);

    return NextResponse.json(
      { error: "Unable to load e-paper pages and clippings." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/cms/epapers/pages
 *
 * Saves clipping metadata for one PDF page.
 *
 * Page preview uploads are optional. The original PDF remains untouched.
 * Sending an empty clippings array removes all clippings from that page.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getCmsUser();

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);

    const epaperId =
      typeof body?.epaperId === "string" ? body.epaperId.trim() : "";

    const pageNumber = Number(body?.pageNumber);

    const pagePath =
      typeof body?.pagePath === "string" ? body.pagePath : "";

    const pageUrl =
      typeof body?.pageUrl === "string" ? body.pageUrl : "";

    if (!Array.isArray(body?.clippings)) {
      return NextResponse.json(
        { error: "Clipping data must be provided as an array." },
        { status: 400 }
      );
    }

    const rawClippings = body.clippings;

    if (
      !/^[A-Za-z0-9_-]{1,150}$/.test(epaperId) ||
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      pageNumber > 5000
    ) {
      return NextResponse.json(
        { error: "Invalid e-paper or page number." },
        { status: 400 }
      );
    }

    // Preview is optional. If supplied, both its path and URL are required.
    const hasPreview = Boolean(pagePath || pageUrl);

    if (
      hasPreview &&
      (
        !pagePath ||
        !pageUrl ||
        !isSafeImagePath(pagePath, epaperId, pageNumber) ||
        !isValidDownloadUrl(
          pageUrl,
          adminStorage.bucket().name,
          pagePath
        )
      )
    ) {
      return NextResponse.json(
        { error: "Invalid page preview upload details." },
        { status: 400 }
      );
    }

    if (rawClippings.length > MAX_CLIPPINGS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_CLIPPINGS} clippings per page.` },
        { status: 400 }
      );
    }

    const clippings: ClippingInput[] = [];
    const seenIds = new Set<string>();

    for (const item of rawClippings) {
      const id = typeof item?.id === "string" ? item.id : "";

      const x = Number(item?.x);
      const y = Number(item?.y);
      const width = Number(item?.width);
      const height = Number(item?.height);

      const imageUrl =
        typeof item?.imageUrl === "string" ? item.imageUrl : "";

      const storagePath =
        typeof item?.storagePath === "string" ? item.storagePath : "";

      if (
        !/^[A-Za-z0-9_-]{1,80}$/.test(id) ||
        seenIds.has(id) ||
        ![x, y, width, height].every(Number.isFinite) ||
        x < 0 ||
        y < 0 ||
        width <= 0 ||
        height <= 0 ||
        x + width > 1.001 ||
        y + height > 1.001 ||
        !isSafeImagePath(storagePath, epaperId, pageNumber, id) ||
        !isValidDownloadUrl(
          imageUrl,
          adminStorage.bucket().name,
          storagePath
        )
      ) {
        return NextResponse.json(
          { error: "Invalid clipping coordinates or upload details." },
          { status: 400 }
        );
      }

      seenIds.add(id);

      clippings.push({
        id,
        x,
        y,
        width,
        height,
        imageUrl,
        storagePath,
      });
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const epaperSnapshot = await adminDb.collection("epapers")
      .where(FieldPath.documentId(), "==", epaperId)
      .select("status", "createdBy")
      .limit(1)
      .get();

    if (epaperSnapshot.empty) {
      return NextResponse.json(
        { error: "E-paper not found." },
        { status: 404 }
      );
    }

    const epaper = epaperSnapshot.docs[0].data() ?? {};

    if (!canAccessEpaper(user, epaper)) {
      return NextResponse.json(
        { error: "You cannot edit clippings for this e-paper." },
        { status: 403 }
      );
    }

    if (epaper.status !== "published") {
      return NextResponse.json(
        {
          error:
            "The e-paper PDF must finish uploading before clippings can be saved.",
        },
        { status: 409 }
      );
    }

    // Verify every newly uploaded image before saving its URL.
    if (hasPreview) {
      await verifyUploadedImage(pagePath);
    }

    await Promise.all(
      clippings.map((item) => verifyUploadedImage(item.storagePath))
    );

    const pageRef = epaperRef
      .collection("pages")
      .doc(`page-${pageNumber}`);

    const [oldPageSnapshot, oldClippings] = await Promise.all([
      epaperRef.collection("pages")
        .where(FieldPath.documentId(), "==", pageRef.id)
        .select("storagePath")
        .limit(1)
        .get(),
      pageRef.collection("clippings").select("storagePath").get(),
    ]);
    const oldPage = oldPageSnapshot.docs[0] ?? null;

    const oldClippingPaths = new Set<string>();

    oldClippings.docs.forEach((doc) => {
      const path = doc.data().storagePath;

      if (typeof path === "string" && path) {
        oldClippingPaths.add(path);
      }
    });

    const oldPagePath = oldPage?.get("storagePath");

    const batch = adminDb.batch();

    const pageUpdate: Record<string, unknown> = {
      pageNumber,
      clippingCount: clippings.length,
      publicClippings: clippings.map((item) => ({
        id: item.id,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        imageUrl: item.imageUrl,
        storagePath: item.storagePath,
        updatedAt: new Date().toISOString(),
      })),
      updatedBy: user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };

    // Only update preview metadata if a new preview was actually uploaded.
    if (hasPreview) {
      pageUpdate.previewUrl = pageUrl;
      pageUpdate.storagePath = pagePath;
    }

    batch.set(pageRef, pageUpdate, { merge: true });

    // Replace the clipping records with the latest editor state.
    oldClippings.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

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

    batch.update(epaperRef, {
      updatedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();
    invalidateCmsCache(CMS_CACHE_TAGS.epapers);
    const websiteRevalidated = await revalidateWebsiteContent("epaper");

    // Clean up old clipping images after the Firestore update succeeds.
    // Keep the original PDF and any unchanged page preview.
    const pathsToDelete = new Set(oldClippingPaths);

    if (
      hasPreview &&
      typeof oldPagePath === "string" &&
      oldPagePath &&
      oldPagePath !== pagePath
    ) {
      pathsToDelete.add(oldPagePath);
    }

    // Do not delete a path that is also used by the newly saved data.
    const newPaths = new Set<string>([
      ...(hasPreview ? [pagePath] : []),
      ...clippings.map((item) => item.storagePath),
    ]);

    await Promise.all(
      [...pathsToDelete].map(async (path) => {
        if (newPaths.has(path)) return;

        try {
          await adminStorage.bucket().file(path).delete();
        } catch {
          // Ignore already deleted files.
        }
      })
    );

    return NextResponse.json({
      success: true,
      websiteRevalidated,
      pageNumber,
      clippingCount: clippings.length,
      message:
        clippings.length > 0
          ? `Page ${pageNumber} saved with ${clippings.length} clipping(s).`
          : `Page ${pageNumber} saved without clippings.`,
    });
  } catch (error) {
    console.error("E-paper page save error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to save page clippings.",
      },
      { status: 500 }
    );
  }
}
