import nextEnv from "@next/env";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { FieldPath, FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd());

const credentials = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_BASE64;
if (!credentials) throw new Error("FIREBASE_ADMIN_SERVICE_ACCOUNT_BASE64 is required.");

const serviceAccount = JSON.parse(Buffer.from(credentials, "base64").toString("utf8"));
const app = getApps()[0] || initializeApp({
  credential: cert(serviceAccount),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
});
const db = getFirestore(app);

const PAGE_SIZE = 200;
const PAGINATED_COLLECTIONS = ["videos", "shorts", "liveNews", "specialCoverage", "epapers"];
const PUBLIC_FIELDS = [
  "title", "titleHtml", "slug", "category", "categoryId", "categorySlug",
  "summary", "summaryHtml", "tags", "tagIds", "imageUrl", "location",
  "reporterName", "reporterProfile.name", "authorName", "status",
  "isPublished", "published", "viewCount", "createdAt", "publishedAt",
  "updatedAt", "readTime",
];

function isPublished(data) {
  const status = String(data.status ?? "").trim().toLowerCase();
  return ["published", "approved", "live"].includes(status)
    || data.isPublished === true
    || data.published === true;
}

function slugify(value) {
  return String(value ?? "").trim().toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function toTimestamp(value) {
  if (value instanceof Timestamp) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return Timestamp.fromDate(value);
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    if (Number.isFinite(date.getTime())) return Timestamp.fromDate(date);
  }
  return null;
}

function resolveCreatedAt(data) {
  return toTimestamp(data.createdAt)
    || toTimestamp(data.publishedAt)
    || toTimestamp(data.updatedAt)
    || Timestamp.fromMillis(1);
}

function buildIndexData(id, data, createdAt) {
  const title = String(data.title ?? "शीर्षक उपलब्ध नहीं");
  const category = String(data.category ?? "");
  const publishedAt = toTimestamp(data.publishedAt) || createdAt;
  const tags = Array.isArray(data.tags) ? data.tags.filter((v) => typeof v === "string") : [];
  const tagIds = Array.isArray(data.tagIds) ? data.tagIds.filter((v) => typeof v === "string") : [];
  return {
    id,
    title,
    titleHtml: String(data.titleHtml ?? ""),
    slug: String(data.slug ?? id),
    category,
    categoryId: String(data.categoryId ?? ""),
    categorySlug: String(data.categorySlug ?? slugify(category)),
    summary: String(data.summary ?? ""),
    summaryHtml: String(data.summaryHtml ?? ""),
    tags,
    tagIds,
    imageUrl: String(data.imageUrl ?? ""),
    location: String(data.location ?? ""),
    reporterName: String(data.reporterName ?? data.reporterProfile?.name ?? ""),
    authorName: String(data.authorName ?? ""),
    status: "published",
    viewCount: Number.isSafeInteger(data.viewCount) && data.viewCount >= 0 ? data.viewCount : 0,
    createdAt,
    publishedAt,
    updatedAt: toTimestamp(data.updatedAt) || createdAt,
    readTime: String(data.readTime ?? ""),
  };
}

async function backfillCreatedAtForCollection(collectionName) {
  const collection = db.collection(collectionName);
  let lastId = "";
  let processed = 0;
  let updated = 0;

  while (true) {
    let query = collection.orderBy(FieldPath.documentId())
      .select("createdAt", "publishedAt", "updatedAt")
      .limit(300);
    if (lastId) query = query.startAfter(lastId);
    const snapshot = await query.get();
    if (snapshot.empty) break;

    const batch = db.batch();
    let writes = 0;
    for (const doc of snapshot.docs) {
      processed += 1;
      const data = doc.data();
      if (!toTimestamp(data.createdAt)) {
        batch.update(doc.ref, { createdAt: resolveCreatedAt(data) });
        writes += 1;
        updated += 1;
      }
    }
    if (writes) await batch.commit();
    lastId = snapshot.docs[snapshot.docs.length - 1].id;
    if (snapshot.size < 300) break;
  }
  console.log(`${collectionName}: checked ${processed}; filled missing createdAt on ${updated}.`);
}


async function backfillEpaperClippingMetadata() {
  const epapers = db.collection("epapers");
  let lastEpaperId = "";
  let migratedPages = 0;
  let pagesChecked = 0;

  while (true) {
    let query = epapers.orderBy(FieldPath.documentId()).select("createdAt").limit(100);
    if (lastEpaperId) query = query.startAfter(lastEpaperId);
    const snapshot = await query.get();
    if (snapshot.empty) break;

    for (const epaperDoc of snapshot.docs) {
      const pages = await epaperDoc.ref.collection("pages")
        .select("pageNumber", "publicClippings", "clippingCount")
        .get();
      let batch = db.batch();
      let writes = 0;

      for (const pageDoc of pages.docs) {
        pagesChecked += 1;
        if (Array.isArray(pageDoc.get("publicClippings"))) continue;

        const clippingSnapshot = await pageDoc.ref.collection("clippings")
          .select("x", "y", "width", "height", "imageUrl", "storagePath")
          .get();
        const publicClippings = clippingSnapshot.docs.map((clipDoc) => {
          const data = clipDoc.data();
          return {
            id: clipDoc.id,
            x: Number(data.x ?? 0),
            y: Number(data.y ?? 0),
            width: Number(data.width ?? 0),
            height: Number(data.height ?? 0),
            imageUrl: String(data.imageUrl ?? ""),
            storagePath: String(data.storagePath ?? ""),
          };
        });

        batch.update(pageDoc.ref, {
          publicClippings,
          clippingCount: publicClippings.length,
        });
        writes += 1;
        migratedPages += 1;

        if (writes >= 450) {
          await batch.commit();
          batch = db.batch();
          writes = 0;
        }
      }

      if (writes) await batch.commit();
    }

    lastEpaperId = snapshot.docs[snapshot.docs.length - 1].id;
    if (snapshot.size < 100) break;
  }

  console.log(`E-paper clipping metadata: checked ${pagesChecked} pages; migrated ${migratedPages} pages.`);
}

async function revalidateWebsite(kind) {
  const baseUrl = (process.env.SHAH_TIMES_WEBSITE_URL || process.env.PUBLIC_WEBSITE_URL || "").trim().replace(/\/+$/, "");
  const secret = process.env.PUBLIC_CONTENT_REVALIDATE_SECRET?.trim();
  if (!baseUrl || !secret) {
    console.warn("Index backfill completed, but website revalidation was not run. Set SHAH_TIMES_WEBSITE_URL and PUBLIC_CONTENT_REVALIDATE_SECRET.");
    return;
  }
  const response = await fetch(`${baseUrl}/api/revalidate/public-content`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ kind }),
  });
  if (!response.ok) throw new Error(`Website revalidation failed (${response.status}).`);
  console.log(`Website ${kind} cache revalidated.`);
}

async function main() {
  const news = db.collection("news");
  let lastId = "";
  let total = 0;
  let published = 0;

  // Keep the public site on its legacy, compatible news query until the
  // index is complete. It is switched over only after all pages are written.
  await db.collection("publicConfig").doc("newsIndex").set({
    ready: false,
    startedAt: FieldValue.serverTimestamp(),
  }, { merge: true });

  console.log("Starting publicNewsIndex backfill. News source documents are read in batches of", PAGE_SIZE);

  while (true) {
    let query = news.orderBy(FieldPath.documentId()).select(...PUBLIC_FIELDS).limit(PAGE_SIZE);
    if (lastId) query = query.startAfter(lastId);
    const snapshot = await query.get();
    if (snapshot.empty) break;

    const batch = db.batch();
    for (const doc of snapshot.docs) {
      const data = doc.data();
      const createdAt = resolveCreatedAt(data);
      const sourceUpdates = {};
      if (!toTimestamp(data.createdAt)) {
        // Pagination relies on a stable createdAt field. Backfill it once for
        // legacy articles so no old article disappears from the 10-item pages.
        sourceUpdates.createdAt = createdAt;
      }
      if (isPublished(data) && !toTimestamp(data.publishedAt)) {
        sourceUpdates.publishedAt = createdAt;
      }
      if (Object.keys(sourceUpdates).length) batch.update(doc.ref, sourceUpdates);
      const indexRef = db.collection("publicNewsIndex").doc(doc.id);
      if (isPublished(data)) {
        batch.set(indexRef, buildIndexData(doc.id, data, createdAt), { merge: false });
        published += 1;
      } else {
        batch.delete(indexRef);
      }
    }
    await batch.commit();
    total += snapshot.size;
    lastId = snapshot.docs[snapshot.docs.length - 1].id;
    console.log(`Processed ${total} news documents; ${published} published index docs.`);
    if (snapshot.size < PAGE_SIZE) break;
  }

  // Other paginated collections also need a timestamp on older documents.
  // This is a one-time migration and uses field masks to avoid downloading
  // article bodies, PDF URLs or other unrelated fields.
  for (const collectionName of PAGINATED_COLLECTIONS) {
    await backfillCreatedAtForCollection(collectionName);
  }
  await backfillEpaperClippingMetadata();

  // Publish readiness only after every source and pagination timestamp is ready.
  await db.collection("publicConfig").doc("newsIndex").set({
    ready: true,
    completedAt: FieldValue.serverTimestamp(),
    sourceCollection: "news",
    processedDocuments: total,
    publishedDocuments: published,
  }, { merge: true });

  await revalidateWebsite("news");
  await revalidateWebsite("epaper");
  console.log(`Backfill complete: ${total} news docs processed, ${published} published indexes created.`);
}

main().catch((error) => {
  console.error("Public news index backfill failed:", error);
  process.exitCode = 1;
});
