import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { getCmsUser } from "@/lib/firebase/session";
import { adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(request: NextRequest) {
  let uploadedPath: string | null = null;

  try {
    const user = await getCmsUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to upload images." }, { status: 401 });
    }

    const form = await request.formData();
    const image = form.get("image");

    if (!(image instanceof File) || image.size === 0) {
      return NextResponse.json({ error: "Choose an image to insert into the article." }, { status: 400 });
    }
    if (!TYPES[image.type] || image.size > MAX_IMAGE_SIZE) {
      return NextResponse.json({ error: "Inline images must be JPG, PNG or WEBP and no larger than 4 MB." }, { status: 400 });
    }

    const path = `news/${user.uid}/inline/${randomUUID()}.${TYPES[image.type]}`;
    const token = randomUUID();

    await adminStorage.bucket().file(path).save(
      Buffer.from(await image.arrayBuffer()),
      {
        resumable: false,
        metadata: {
          contentType: image.type,
          metadata: { firebaseStorageDownloadTokens: token },
        },
      }
    );
    uploadedPath = path;

    const url =
      `https://firebasestorage.googleapis.com/v0/b/${adminStorage.bucket().name}/o/` +
      `${encodeURIComponent(path)}?alt=media&token=${token}`;

    return NextResponse.json({ success: true, url, storagePath: path });
  } catch (error) {
    console.error("Inline article image upload failed:", error);
    if (uploadedPath) {
      try { await adminStorage.bucket().file(uploadedPath).delete(); } catch {}
    }
    return NextResponse.json({ error: "Unable to upload the inline image." }, { status: 500 });
  }
}
