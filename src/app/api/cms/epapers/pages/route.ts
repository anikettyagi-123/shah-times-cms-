
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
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
};

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const MAX_CLIPPINGS = 30;

function downloadUrl(bucketName: string, path: string, token: string) {
  return (
    `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/` +
    `${encodeURIComponent(path)}?alt=media&token=${token}`
  );
}

export async function POST(request: NextRequest) {
  const uploadedPaths: string[] = [];

  try {
    const user = await requireCmsUser();
    const form = await request.formData();

    const epaperId = String(form.get("epaperId") ?? "");
    const pageNumber = Number(form.get("pageNumber"));
    const pageImage = form.get("pageImage");
    const rawClippings = String(form.get("clippings") ?? "[]");

    if (!epaperId || !Number.isInteger(pageNumber) || pageNumber < 1) {
      return NextResponse.json(
        { error: "Invalid e-paper or page number." },
        { status: 400 }
      );
    }

    if (!(pageImage instanceof File) || pageImage.size === 0) {
      return NextResponse.json(
        { error: "Page preview image is required." },
        { status: 400 }
      );
    }

    if (
      !["image/png", "image/jpeg", "image/webp"].includes(pageImage.type) ||
      pageImage.size > MAX_IMAGE_SIZE
    ) {
      return NextResponse.json(
        { error: "Invalid page image. Maximum size is 10 MB." },
        { status: 400 }
      );
    }

    let clippings: Clipping[];

    try {
      clippings = JSON.parse(rawClippings);
    } catch {
      return NextResponse.json(
        { error: "Invalid clipping data." },
        { status: 400 }
      );
    }

    if (!Array.isArray(clippings) || clippings.length > MAX_CLIPPINGS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_CLIPPINGS} clippings per page.` },
        { status: 400 }
      );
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
        item.x < 0 ||
        item.y < 0 ||
        item.width <= 0 ||
        item.height <= 0 ||
        item.x + item.width > 1.001 ||
        item.y + item.height > 1.001
      ) {
        return NextResponse.json(
          { error: "Invalid clipping coordinates or IDs." },
          { status: 400 }
        );
      }

      ids.add(item.id);
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const epaperSnapshot = await epaperRef.get();

    if (!epaperSnapshot.exists) {
      return NextResponse.json(
        { error: "E-paper not found." },
        { status: 404 }
      );
    }

    const bucket = adminStorage.bucket();
    const bucketName = bucket.name;
    const pageRef = epaperRef
      .collection("pages")
      .doc(`page-${pageNumber}`);

    const oldPage = await pageRef.get();
    const oldClippings = await pageRef.collection("clippings").get();

    const oldPaths: string[] = [];

    if (oldPage.exists) {
      const oldPath = oldPage.data()?.storagePath;
      if (oldPath) oldPaths.push(oldPath);
    }

    oldClippings.docs.forEach((doc) => {
      const oldPath = doc.data().storagePath;
      if (oldPath) oldPaths.push(oldPath);
    });

    const uploadImage = async (
      file: File,
      path: string
    ): Promise<{ url: string; storagePath: string }> => {
      if (file.size === 0 || file.size > MAX_IMAGE_SIZE) {
        throw new Error("An image is empty or exceeds 10 MB.");
      }

      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type)
      ) {
        throw new Error("Only PNG, JPEG and WebP images are allowed.");
      }

      const token = randomUUID();

      await bucket.file(path).save(Buffer.from(await file.arrayBuffer()), {
        resumable: false,
        metadata: {
          contentType: file.type,
          metadata: {
            firebaseStorageDownloadTokens: token,
          },
        },
      });

      uploadedPaths.push(path);

      return {
        url: downloadUrl(bucketName, path, token),
        storagePath: path,
      };
    };

    const saveId = randomUUID();
    const pagePath =
      `epapers/${epaperId}/pages/${pageNumber}/` +
      `${saveId}-preview.${pageImage.type.split("/")[1]}`;

    const pageUpload = await uploadImage(pageImage, pagePath);

    const clippingUploads: Array<{
      clipping: Clipping;
      url: string;
      storagePath: string;
    }> = [];

    for (const clipping of clippings) {
      const file = form.get(`clipping_${clipping.id}`);

      if (!(file instanceof File)) {
        throw new Error(`Image missing for clipping ${clipping.id}.`);
      }

      const extension = file.type.split("/")[1];

      const path =
        `epapers/${epaperId}/pages/${pageNumber}/clippings/` +
        `${saveId}-${clipping.id}.${extension}`;

      const uploaded = await uploadImage(file, path);

      clippingUploads.push({
        clipping,
        url: uploaded.url,
        storagePath: uploaded.storagePath,
      });
    }

    const batch = adminDb.batch();

    batch.set(
      pageRef,
      {
        pageNumber,
        previewUrl: pageUpload.url,
        storagePath: pageUpload.storagePath,
        clippingCount: clippingUploads.length,
        updatedBy: user.uid,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    oldClippings.docs.forEach((doc) => {
      batch.delete(doc.ref);
    });

    for (const item of clippingUploads) {
      const clippingRef = pageRef
        .collection("clippings")
        .doc(item.clipping.id);

      batch.set(clippingRef, {
        ...item.clipping,
        imageUrl: item.url,
        storagePath: item.storagePath,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    batch.update(epaperRef, {
      updatedAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    // Remove the previous page preview and clipping files after saving.
    await Promise.all(
      oldPaths.map(async (path) => {
        try {
          await bucket.file(path).delete();
        } catch {
          // Ignore missing old files.
        }
      })
    );

    return NextResponse.json({
      success: true,
      pageNumber,
      clippingCount: clippingUploads.length,
      message: "Page and clippings saved successfully.",
    });
  } catch (error) {
    console.error("E-paper page save error:", error);

    await Promise.all(
      uploadedPaths.map(async (path) => {
        try {
          await adminStorage.bucket().file(path).delete();
        } catch {
          // Ignore cleanup errors.
        }
      })
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to save page.",
      },
      { status: 500 }
    );
  }
}
