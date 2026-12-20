import { NextRequest, NextResponse } from "next/server";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb } from "@/lib/firebase/admin";
import { applyCmsCursor, CMS_PAGE_SIZE, cmsCreatedAtCursor, cmsOrderByCreatedAt, decodeCmsCursor } from "@/lib/cms-pagination";
import { CMS_CACHE_TAGS, invalidateCmsCache, revalidateWebsiteContent } from "@/lib/cms-cache";

export const runtime = "nodejs";

async function requireEditorialUser() {
  const user = await getCmsUser();
  if (!user) {
    return { user: null, response: NextResponse.json({ error: "Please sign in to continue." }, { status: 401 }) };
  }
  if (user.role !== "admin" && user.role !== "verifier") {
    return { user: null, response: NextResponse.json({ error: "You are not authorized to manage live news." }, { status: 403 }) };
  }
  return { user, response: null };
}

function serialize(doc: FirebaseFirestore.QueryDocumentSnapshot) {
  const data = doc.data();
  return {
    id: doc.id,
    text: String(data.text ?? ""),
    active: data.active !== false,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
  };
}

async function fetchLiveNewsPage(cursorValue: string) {
  let query = cmsOrderByCreatedAt(adminDb.collection("liveNews").select("text", "active", "createdAt"));
  query = applyCmsCursor(query, decodeCmsCursor(cursorValue || null));
  const snapshot = await query.limit(CMS_PAGE_SIZE).get();
  const hasMore = snapshot.size === CMS_PAGE_SIZE;
  const pageDocs = snapshot.docs;
  const items = pageDocs.map(serialize);
  const lastDoc = pageDocs[pageDocs.length - 1];
  return { items, nextCursor: hasMore && lastDoc ? cmsCreatedAtCursor(lastDoc) : null, hasMore };
}

const getCachedLiveNewsPage = unstable_cache(
  async (cursor: string) => fetchLiveNewsPage(cursor),
  ["shah-times-cms-live-news-page-v1"],
  { revalidate: 20, tags: [CMS_CACHE_TAGS.liveNews] },
);

export async function GET(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;
    const result = await getCachedLiveNewsPage(request.nextUrl.searchParams.get("cursor") ?? "");
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Live news loading failed:", error);
    return NextResponse.json({ error: "Unable to load live news updates." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text.trim() : "";

    if (!text || text.length > 500) {
      return NextResponse.json({ error: "Enter a live update of up to 500 characters." }, { status: 400 });
    }

    const ref = adminDb.collection("liveNews").doc();
    await ref.set({
      id: ref.id,
      text,
      active: true,
      createdBy: auth.user.uid,
      createdByName: auth.user.name || auth.user.email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    invalidateCmsCache(CMS_CACHE_TAGS.liveNews);
    await revalidateWebsiteContent("news");
    return NextResponse.json({ success: true, message: "Live update published.", id: ref.id });
  } catch (error) {
    console.error("Live news creation failed:", error);
    return NextResponse.json({ error: "Unable to publish this live update." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    const active = typeof body?.active === "boolean" ? body.active : undefined;

    if (!id || id.includes("/") || active === undefined) {
      return NextResponse.json({ error: "Invalid live update details." }, { status: 400 });
    }

    const collection = adminDb.collection("liveNews");
    const ref = collection.doc(id);
    const doc = await collection.where(FieldPath.documentId(), "==", id)
      .select("active")
      .limit(1)
      .get();
    if (doc.empty) return NextResponse.json({ error: "Live update not found." }, { status: 404 });

    await ref.update({ active, updatedAt: FieldValue.serverTimestamp(), updatedBy: auth.user.uid });
    invalidateCmsCache(CMS_CACHE_TAGS.liveNews);
    await revalidateWebsiteContent("news");
    return NextResponse.json({ success: true, message: active ? "Live update is active." : "Live update hidden." });
  } catch (error) {
    console.error("Live news update failed:", error);
    return NextResponse.json({ error: "Unable to update this live update." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireEditorialUser();
    if (!auth.user) return auth.response;

    const body = await request.json().catch(() => null);
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id || id.includes("/")) return NextResponse.json({ error: "Invalid live update." }, { status: 400 });

    await adminDb.collection("liveNews").doc(id).delete();
    invalidateCmsCache(CMS_CACHE_TAGS.liveNews);
    await revalidateWebsiteContent("news");
    return NextResponse.json({ success: true, message: "Live update deleted." });
  } catch (error) {
    console.error("Live news deletion failed:", error);
    return NextResponse.json({ error: "Unable to delete this live update." }, { status: 500 });
  }
}
