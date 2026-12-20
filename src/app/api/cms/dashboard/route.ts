import { NextResponse } from "next/server";
import { Filter, type DocumentData, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb } from "@/lib/firebase/admin";
import { CMS_CACHE_TAGS } from "@/lib/cms-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PUBLISHED_FILTER = Filter.or(
  Filter.where("status", "in", ["published", "approved", "live"]),
  Filter.where("isPublished", "==", true),
  Filter.where("published", "==", true),
);
const PENDING_STATUSES = ["pending", "pending_verification", "pending_review", "submitted", "under_review"];

function timestampValue(value: unknown): number {
  if (value && typeof value === "object" && "toMillis" in value && typeof (value as { toMillis?: unknown }).toMillis === "function") {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  return 0;
}

function isPublished(data: DocumentData): boolean {
  const status = String(data.status ?? "").trim().toLowerCase();
  return ["published", "approved", "live"].includes(status) || data.isPublished === true || data.published === true;
}

function serializeNews(doc: QueryDocumentSnapshot) {
  const data = doc.data();
  return {
    id: doc.id,
    title: String(data.title ?? "Untitled"),
    slug: String(data.slug ?? ""),
    category: String(data.category ?? ""),
    status: String(data.status ?? (isPublished(data) ? "published" : "draft")),
    authorName: String(data.authorName ?? ""),
    reporterName: String(data.reporterProfile?.name ?? data.reporter?.name ?? data.reporterName ?? ""),
    location: String(data.location ?? ""),
    createdAt: timestampValue(data.createdAt),
    publishedAt: timestampValue(data.publishedAt),
  };
}

async function fetchDashboard(role: string, uid: string) {
  const news = adminDb.collection("news");
  const baseQuery = role === "reporter" ? news.where("authorUid", "==", uid) : news;
  const publishedQuery = baseQuery.where(PUBLISHED_FILTER);
  const pendingQuery = baseQuery.where("status", "in", PENDING_STATUSES);

  const [totalCountSnapshot, publishedCountSnapshot, pendingCountSnapshot, recentSnapshot, publishedSnapshot, reporterSnapshot] = await Promise.all([
    baseQuery.count().get(),
    publishedQuery.count().get(),
    pendingQuery.count().get(),
    baseQuery.orderBy("createdAt", "desc").limit(8).select(
      "title", "slug", "category", "status", "isPublished", "published", "authorName", "reporterName", "reporterProfile.name", "reporter.name", "location", "createdAt", "publishedAt",
    ).get(),
    publishedQuery.orderBy("publishedAt", "desc").limit(8).select(
      "title", "slug", "category", "status", "isPublished", "published", "authorName", "reporterName", "reporterProfile.name", "reporter.name", "location", "createdAt", "publishedAt",
    ).get(),
    role === "reporter"
      ? Promise.resolve(null)
      : Promise.all([
          adminDb.collection("users").where("role", "==", "reporter").where("status", "==", "active").count().get(),
          adminDb.collection("users").where("role", "==", "reporter").where("status", "==", "active").where("active", "==", false).count().get(),
        ]),
  ]);

  const recentNews = recentSnapshot.docs.map(serializeNews);
  const publishedNews = publishedSnapshot.docs.filter((doc) => isPublished(doc.data())).slice(0, 8).map(serializeNews);
  const activeReporters = reporterSnapshot
    ? Math.max(0, reporterSnapshot[0].data().count - reporterSnapshot[1].data().count)
    : 0;

  return {
    totals: {
      totalNews: totalCountSnapshot.data().count,
      pendingVerification: pendingCountSnapshot.data().count,
      publishedNews: publishedCountSnapshot.data().count,
      activeReporters,
    },
    recentNews,
    publishedNews,
  };
}

const getCachedDashboard = unstable_cache(
  async (role: string, uid: string) => fetchDashboard(role, uid),
  ["shah-times-cms-dashboard-v2"],
  { revalidate: 20, tags: [CMS_CACHE_TAGS.dashboard, CMS_CACHE_TAGS.news] },
);

export async function GET() {
  try {
    const user = await getCmsUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }

    const result = await getCachedDashboard(user.role, user.uid);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    console.error("Dashboard data request failed:", error);
    return NextResponse.json({ error: "Unable to load dashboard data." }, { status: 500 });
  }
}
