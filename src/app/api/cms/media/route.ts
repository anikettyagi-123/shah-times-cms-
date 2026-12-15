import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

type MediaKind = "video" | "short";
const MAX_THUMBNAIL_SIZE = 4 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function getKind(value: string | null): MediaKind | null {
  return value === "video" || value === "short" ? value : null;
}

function youtubeId(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let id = "";

    if (host === "youtu.be") {
      id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    } else if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
      else {
        const parts = url.pathname.split("/").filter(Boolean);
        if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) {
          id = parts[1] ?? "";
        }
      }
    }

    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function serialize(doc: FirebaseFirestore.QueryDocumentSnapshot) {
  const data = doc.data();
  return {
    id: doc.id,
    kind: data.kind ?? "video",
    title: data.title ?? "",
    youtubeUrl: data.youtubeUrl ?? "",
    youtubeVideoId: data.youtubeVideoId ?? "",
    thumbnailUrl: data.thumbnailUrl ?? "",
    thumbnailSource: data.thumbnailSource ?? "youtube",
    status: data.status ?? "published",
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
  };
}

async function currentUser() {
  const user = await getCmsUser();
  if (!user) {
    return {
      user: null,
      response: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }),
    };
  }
  return { user, response: null };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const kind = getKind(request.nextUrl.searchParams.get("kind"));
    if (!kind) {
      return NextResponse.json({ error: "Choose Videos or YouTube Shorts." }, { status: 400 });
    }

    const snapshot = await adminDb
      .collection(kind === "video" ? "videos" : "shorts")
      .limit(500)
      .get();

    const items = snapshot.docs.map(serialize).sort((a, b) => {
      const left = a.createdAt ? Date.parse(a.createdAt) : 0;
      const right = b.createdAt ? Date.parse(b.createdAt) : 0;
      return right - left;
    });

    return NextResponse.json({ items });
  } catch (error) {
    console.error("Media loading failed:", error);
    return NextResponse.json({ error: "Unable to load media." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let uploadedPath: string | null = null;

  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const form = await request.formData();
    const kind = getKind(String(form.get("kind") ?? ""));
    const title = String(form.get("title") ?? "").trim();
    const youtubeUrl = String(form.get("youtubeUrl") ?? "").trim();
    const thumbnail = form.get("thumbnail");
    const videoId = youtubeId(youtubeUrl);

    if (!kind || !title || title.length > 160 || !videoId) {
      return NextResponse.json(
        { error: "Enter a title (up to 160 characters) and a valid YouTube video link." },
        { status: 400 }
      );
    }

    let thumbnailUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
    let thumbnailPath: string | null = null;
    let thumbnailSource: "youtube" | "upload" = "youtube";

    if (thumbnail instanceof File && thumbnail.size > 0) {
      if (!ALLOWED_TYPES.has(thumbnail.type) || thumbnail.size > MAX_THUMBNAIL_SIZE) {
        return NextResponse.json(
          { error: "Thumbnail must be JPG, PNG or WEBP and no larger than 4 MB." },
          { status: 400 }
        );
      }

      const extension = thumbnail.type === "image/jpeg" ? "jpg" : thumbnail.type.split("/")[1];
      const path = `media/${kind}/${auth.user.uid}/${randomUUID()}.${extension}`;
      const token = randomUUID();

      await adminStorage.bucket().file(path).save(
        Buffer.from(await thumbnail.arrayBuffer()),
        {
          resumable: false,
          metadata: {
            contentType: thumbnail.type,
            metadata: { firebaseStorageDownloadTokens: token },
          },
        }
      );

      uploadedPath = path;
      thumbnailPath = path;
      thumbnailUrl =
        `https://firebasestorage.googleapis.com/v0/b/${adminStorage.bucket().name}/o/` +
        `${encodeURIComponent(path)}?alt=media&token=${token}`;
      thumbnailSource = "upload";
    }

    const collectionName = kind === "video" ? "videos" : "shorts";
    const ref = adminDb.collection(collectionName).doc();

    await ref.set({
      id: ref.id,
      kind,
      title,
      youtubeUrl,
      youtubeVideoId: videoId,
      thumbnailUrl,
      thumbnailPath,
      thumbnailSource,
      status: "published",
      createdBy: auth.user.uid,
      createdByName: auth.user.name || auth.user.email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      item: {
        id: ref.id,
        kind,
        title,
        youtubeUrl,
        youtubeVideoId: videoId,
        thumbnailUrl,
        thumbnailSource,
        status: "published",
      },
      message: `${kind === "video" ? "Video" : "YouTube Short"} added successfully.`,
    });
  } catch (error) {
    console.error("Media creation failed:", error);
    if (uploadedPath) {
      try { await adminStorage.bucket().file(uploadedPath).delete(); } catch {}
    }
    return NextResponse.json({ error: "Unable to save this media item." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let uploadedPath: string | null = null;

  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const form = await request.formData();
    const kind = getKind(String(form.get("kind") ?? ""));
    const id = String(form.get("id") ?? "").trim();
    const title = String(form.get("title") ?? "").trim();
    const youtubeUrl = String(form.get("youtubeUrl") ?? "").trim();
    const thumbnail = form.get("thumbnail");
    const videoId = youtubeId(youtubeUrl);

    if (!kind || !id || id.includes("/") || !title || title.length > 160 || !videoId) {
      return NextResponse.json({ error: "Check the title and YouTube link." }, { status: 400 });
    }

    const ref = adminDb.collection(kind === "video" ? "videos" : "shorts").doc(id);
    const existing = await ref.get();
    if (!existing.exists) return NextResponse.json({ error: "Media item not found." }, { status: 404 });

    const current = existing.data()!;
    const updates: Record<string, unknown> = {
      title,
      youtubeUrl,
      youtubeVideoId: videoId,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (thumbnail instanceof File && thumbnail.size > 0) {
      if (!ALLOWED_TYPES.has(thumbnail.type) || thumbnail.size > MAX_THUMBNAIL_SIZE) {
        return NextResponse.json(
          { error: "Thumbnail must be JPG, PNG or WEBP and no larger than 4 MB." },
          { status: 400 }
        );
      }

      const extension = thumbnail.type === "image/jpeg" ? "jpg" : thumbnail.type.split("/")[1];
      const path = `media/${kind}/${auth.user.uid}/${randomUUID()}.${extension}`;
      const token = randomUUID();

      await adminStorage.bucket().file(path).save(
        Buffer.from(await thumbnail.arrayBuffer()),
        {
          resumable: false,
          metadata: {
            contentType: thumbnail.type,
            metadata: { firebaseStorageDownloadTokens: token },
          },
        }
      );

      uploadedPath = path;
      updates.thumbnailPath = path;
      updates.thumbnailUrl =
        `https://firebasestorage.googleapis.com/v0/b/${adminStorage.bucket().name}/o/` +
        `${encodeURIComponent(path)}?alt=media&token=${token}`;
      updates.thumbnailSource = "upload";
    } else if (current.thumbnailSource !== "upload" || current.youtubeVideoId !== videoId) {
      updates.thumbnailPath = null;
      updates.thumbnailUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
      updates.thumbnailSource = "youtube";
    }

    await ref.update(updates);

    if (uploadedPath && current.thumbnailPath) {
      try { await adminStorage.bucket().file(String(current.thumbnailPath)).delete(); } catch {}
    } else if (current.thumbnailPath && current.thumbnailSource === "upload" && current.youtubeVideoId !== videoId) {
      try { await adminStorage.bucket().file(String(current.thumbnailPath)).delete(); } catch {}
    }

    return NextResponse.json({ success: true, message: "Media item updated." });
  } catch (error) {
    console.error("Media update failed:", error);
    if (uploadedPath) {
      try { await adminStorage.bucket().file(uploadedPath).delete(); } catch {}
    }
    return NextResponse.json({ error: "Unable to update this media item." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await currentUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const kind = getKind(body?.kind ?? null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!kind || !id || id.includes("/")) {
      return NextResponse.json({ error: "Invalid media item." }, { status: 400 });
    }

    const ref = adminDb.collection(kind === "video" ? "videos" : "shorts").doc(id);
    const doc = await ref.get();
    if (!doc.exists) return NextResponse.json({ error: "Media item not found." }, { status: 404 });

    const path = doc.data()?.thumbnailPath;
    await ref.delete();
    if (path) {
      try { await adminStorage.bucket().file(String(path)).delete(); } catch {}
    }

    return NextResponse.json({ success: true, message: "Media item deleted." });
  } catch (error) {
    console.error("Media deletion failed:", error);
    return NextResponse.json({ error: "Unable to delete this media item." }, { status: 500 });
  }
}
