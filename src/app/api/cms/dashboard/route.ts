
import { NextResponse } from "next/server";
import type {
  DocumentData,
  QueryDocumentSnapshot,
} from "firebase-admin/firestore";

import { getCmsUser } from "@/lib/firebase/session";
import { adminDb } from "@/lib/firebase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function timestampValue(value: unknown): number {
  if (
    value &&
    typeof value === "object" &&
    "toMillis" in value &&
    typeof (value as { toMillis?: unknown }).toMillis === "function"
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }

  if (value instanceof Date) return value.getTime();

  return 0;
}

function getStatus(data: DocumentData): string {
  return String(data.status ?? "").trim().toLowerCase();
}

function isPublished(data: DocumentData): boolean {
  const status = getStatus(data);

  return (
    ["published", "approved", "live"].includes(status) ||
    data.isPublished === true ||
    data.published === true
  );
}

function isPendingVerification(data: DocumentData): boolean {
  const status = getStatus(data);

  return [
    "pending",
    "pending_verification",
    "pending_review",
    "submitted",
    "under_review",
  ].includes(status);
}

function serializeNews(doc: QueryDocumentSnapshot) {
  const data = doc.data();

  return {
    id: doc.id,
    title: String(data.title ?? "Untitled"),
    slug: String(data.slug ?? ""),
    category: String(data.category ?? ""),
    status: String(
      data.status ?? (isPublished(data) ? "published" : "draft")
    ),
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
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const [newsSnapshot, usersSnapshot] = await Promise.all([
      adminDb.collection("news").get(),

      user.role === "reporter"
        ? Promise.resolve(null)
        : adminDb.collection("users").get(),
    ]);

    let newsDocs = newsSnapshot.docs;

    // Reporters see only their own news statistics.
    if (user.role === "reporter") {
      newsDocs = newsDocs.filter(
        (doc) => doc.data().authorUid === user.uid
      );
    }

    const publishedDocs = newsDocs.filter((doc) =>
      isPublished(doc.data())
    );

    const pendingDocs = newsDocs.filter((doc) =>
      isPendingVerification(doc.data())
    );

    const activeReporters = usersSnapshot
      ? usersSnapshot.docs.filter((doc) => {
          const data = doc.data();

          return (
            data.role === "reporter" &&
            data.status === "active" &&
            data.active !== false
          );
        }).length
      : 0;

    const recentNews = [...newsDocs]
      .sort(
        (a, b) =>
          timestampValue(b.data().createdAt) -
          timestampValue(a.data().createdAt)
      )
      .slice(0, 8)
      .map(serializeNews);

    const publishedNews = [...publishedDocs]
      .sort(
        (a, b) =>
          timestampValue(b.data().publishedAt) -
          timestampValue(a.data().publishedAt)
      )
      .slice(0, 8)
      .map(serializeNews);

    return NextResponse.json(
      {
        totals: {
          totalNews: newsDocs.length,
          pendingVerification: pendingDocs.length,
          publishedNews: publishedDocs.length,
          activeReporters,
        },
        recentNews,
        publishedNews,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("Dashboard data request failed:", error);

    return NextResponse.json(
      { error: "Unable to load dashboard data." },
      { status: 500 }
    );
  }
}
