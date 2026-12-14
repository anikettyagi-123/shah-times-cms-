import { NextResponse } from "next/server";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb } from "@/lib/firebase/admin";

export const runtime = "nodejs";

function timestampValue(value: unknown): number {
  if (value && typeof value === "object" && "toMillis" in value &&
      typeof (value as { toMillis?: unknown }).toMillis === "function") {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  return 0;
}

function serializeNews(doc: QueryDocumentSnapshot) {
  const data = doc.data();
  return {
    id: doc.id,
    title: String(data.title ?? "Untitled"),
    slug: String(data.slug ?? ""),
    category: String(data.category ?? ""),
    status: String(data.status ?? "unknown"),
    authorName: String(data.authorName ?? ""),
    reporterName: String(data.reporter?.name ?? ""),
    location: String(data.location ?? ""),
    createdAt: timestampValue(data.createdAt),
    publishedAt: timestampValue(data.publishedAt),
  };
}

export async function GET() {
  try {
    const user = await getCmsUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }

    const [newsSnapshot, usersSnapshot] = await Promise.all([
      adminDb.collection("news").get(),
      user.role === "reporter"
        ? Promise.resolve(null)
        : adminDb.collection("users").get(),
    ]);

    let newsDocs = newsSnapshot.docs;
    if (user.role === "reporter") {
      newsDocs = newsDocs.filter((doc) => doc.data().authorUid === user.uid);
    }

    newsDocs.sort((a, b) => {
      const dateA = timestampValue(a.data().createdAt);
      const dateB = timestampValue(b.data().createdAt);
      return dateB - dateA;
    });

    const publishedDocs = newsDocs.filter((doc) => doc.data().status === "published");
    const pendingDocs = newsDocs.filter((doc) =>
      ["pending_verification", "pending"].includes(String(doc.data().status))
    );

    const activeReporters = usersSnapshot
      ? usersSnapshot.docs.filter((doc) => {
          const data = doc.data();
          return data.role === "reporter" && data.status === "active";
        }).length
      : 0;

    return NextResponse.json({
      totals: {
        totalNews: newsDocs.length,
        pendingVerification: pendingDocs.length,
        publishedNews: publishedDocs.length,
        activeReporters,
      },
      recentNews: newsDocs.slice(0, 8).map(serializeNews),
      publishedNews: publishedDocs.slice(0, 8).map(serializeNews),
    });
  } catch (error) {
    console.error("Dashboard data request failed:", error);
    return NextResponse.json({ error: "Unable to load dashboard data." }, { status: 500 });
  }
}
