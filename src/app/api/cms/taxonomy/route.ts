
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { randomUUID } from "crypto";
import { unstable_cache } from "next/cache";

import { getCmsUser } from "@/lib/firebase/session";
import { adminDb } from "@/lib/firebase/admin";
import { CMS_CACHE_TAGS, invalidateCmsCache, revalidateWebsiteContent } from "@/lib/cms-cache";

export const runtime = "nodejs";

type TaxonomyType = "category" | "tag";

type AdminAuthResult =
  | {
      user: NonNullable<Awaited<ReturnType<typeof getCmsUser>>>;
      response: null;
    }
  | {
      user: null;
      response: NextResponse;
    };

type BuiltInItem = {
  id: string;
  name: string;
};

const BUILT_IN_CATEGORIES: BuiltInItem[] = [
  // सामान्य समाचार श्रेणियां
  { id: "builtin-category-01", name: "राष्ट्रीय" },
  { id: "builtin-category-02", name: "अंतरराष्ट्रीय" },
  { id: "builtin-category-03", name: "राजनीति" },
  { id: "builtin-category-04", name: "व्यापार" },
  { id: "builtin-category-05", name: "शिक्षा" },
  { id: "builtin-category-06", name: "अपराध" },
  { id: "builtin-category-07", name: "खेल" },
  { id: "builtin-category-08", name: "मनोरंजन" },
  { id: "builtin-category-09", name: "स्वास्थ्य" },
  { id: "builtin-category-10", name: "तकनीक" },
  { id: "builtin-category-11", name: "धर्म एवं संस्कृति" },
  { id: "builtin-category-12", name: "कृषि" },
  { id: "builtin-category-13", name: "रोजगार" },
  { id: "builtin-category-14", name: "मौसम" },
  { id: "builtin-category-15", name: "स्थानीय समाचार" },

  // भारत के 28 राज्य
  { id: "builtin-category-16", name: "आंध्र प्रदेश" },
  { id: "builtin-category-17", name: "अरुणाचल प्रदेश" },
  { id: "builtin-category-18", name: "असम" },
  { id: "builtin-category-19", name: "बिहार" },
  { id: "builtin-category-20", name: "छत्तीसगढ़" },
  { id: "builtin-category-21", name: "गोवा" },
  { id: "builtin-category-22", name: "गुजरात" },
  { id: "builtin-category-23", name: "हरियाणा" },
  { id: "builtin-category-24", name: "हिमाचल प्रदेश" },
  { id: "builtin-category-25", name: "झारखंड" },
  { id: "builtin-category-26", name: "कर्नाटक" },
  { id: "builtin-category-27", name: "केरल" },
  { id: "builtin-category-28", name: "मध्य प्रदेश" },
  { id: "builtin-category-29", name: "महाराष्ट्र" },
  { id: "builtin-category-30", name: "मणिपुर" },
  { id: "builtin-category-31", name: "मेघालय" },
  { id: "builtin-category-32", name: "मिजोरम" },
  { id: "builtin-category-33", name: "नागालैंड" },
  { id: "builtin-category-34", name: "ओडिशा" },
  { id: "builtin-category-35", name: "पंजाब" },
  { id: "builtin-category-36", name: "राजस्थान" },
  { id: "builtin-category-37", name: "सिक्किम" },
  { id: "builtin-category-38", name: "तमिलनाडु" },
  { id: "builtin-category-39", name: "तेलंगाना" },
  { id: "builtin-category-40", name: "त्रिपुरा" },
  { id: "builtin-category-41", name: "उत्तर प्रदेश" },
  { id: "builtin-category-42", name: "उत्तराखंड" },
  { id: "builtin-category-43", name: "पश्चिम बंगाल" },

  // भारत के 8 केंद्र शासित प्रदेश
  { id: "builtin-category-44", name: "अंडमान और निकोबार द्वीपसमूह" },
  { id: "builtin-category-45", name: "चंडीगढ़" },
  {
    id: "builtin-category-46",
    name: "दादरा और नगर हवेली और दमन और दीव",
  },
  { id: "builtin-category-47", name: "दिल्ली" },
  { id: "builtin-category-48", name: "जम्मू और कश्मीर" },
  { id: "builtin-category-49", name: "लद्दाख" },
  { id: "builtin-category-50", name: "लक्षद्वीप" },
  { id: "builtin-category-51", name: "पुडुचेरी" },
];

const BUILT_IN_TAGS: BuiltInItem[] = [
  { id: "builtin-tag-01", name: "ब्रेकिंग न्यूज़" },
  { id: "builtin-tag-02", name: "बड़ी खबर" },
  { id: "builtin-tag-03", name: "ताज़ा अपडेट" },
  { id: "builtin-tag-04", name: "ताज़ा खबर" },
  { id: "builtin-tag-05", name: "मुख्य खबर" },
  { id: "builtin-tag-06", name: "मुख्य समाचार" },
  { id: "builtin-tag-07", name: "विशेष रिपोर्ट" },
  { id: "builtin-tag-08", name: "एक्सक्लूसिव" },
  { id: "builtin-tag-09", name: "लाइव अपडेट" },
  { id: "builtin-tag-10", name: "चुनाव" },
  { id: "builtin-tag-11", name: "सरकार" },
  { id: "builtin-tag-12", name: "पुलिस" },
  { id: "builtin-tag-13", name: "अदालत" },
  { id: "builtin-tag-14", name: "हादसा" },
  { id: "builtin-tag-15", name: "जांच" },
  { id: "builtin-tag-16", name: "विकास" },
  { id: "builtin-tag-17", name: "शिक्षा" },
  { id: "builtin-tag-18", name: "रोजगार" },
];

function isValidType(value: unknown): value is TaxonomyType {
  return value === "category" || value === "tag";
}

function collectionName(type: TaxonomyType) {
  return type === "category" ? "categories" : "tags";
}

function normalizeName(value: string) {
  return value.trim().toLocaleLowerCase();
}

function makeDocumentId(name: string, type: TaxonomyType) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  return `${slug || type}-${randomUUID().slice(0, 8)}`;
}

function getBuiltInItems(type: TaxonomyType) {
  return type === "category" ? BUILT_IN_CATEGORIES : BUILT_IN_TAGS;
}

/**
 * Creates missing built-in records.
 * Existing records are never overwritten.
 * This also prevents duplicate default names if an Admin
 * has already manually created one of them.
 */
const getCachedTaxonomyNames = unstable_cache(
  async (type: TaxonomyType) => {
    const snapshot = await adminDb.collection(collectionName(type)).select("name").get();
    return snapshot.docs.map((doc) => ({ id: doc.id, name: String(doc.data().name ?? "") }));
  },
  ["shah-times-cms-taxonomy-names-v1"],
  { revalidate: 3600, tags: [CMS_CACHE_TAGS.taxonomy] },
);

async function ensureBuiltInItems(type: TaxonomyType) {
  const collection = adminDb.collection(collectionName(type));
  const existingItems = await getCachedTaxonomyNames(type);

  const existingNames = new Set(
    existingItems.map((item) => normalizeName(item.name))
  );

  const batch = adminDb.batch();
  let hasChanges = false;

  for (const item of getBuiltInItems(type)) {
    const normalizedName = normalizeName(item.name);

    if (existingNames.has(normalizedName)) {
      continue;
    }

    let ref = collection.doc(item.id);

    // Avoid overwriting an unrelated record with the same document ID.
    if (existingItems.some((doc) => doc.id === item.id)) {
      ref = collection.doc(
        `${item.id}-${randomUUID().slice(0, 8)}`
      );
    }

    batch.set(ref, {
      name: item.name,
      active: true,
      isBuiltIn: true,
      createdBy: "system",
      updatedBy: "system",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    existingNames.add(normalizedName);
    hasChanges = true;
  }

  if (hasChanges) {
    await batch.commit();
    invalidateCmsCache(CMS_CACHE_TAGS.taxonomy);
  }
}

async function requireAdmin(): Promise<AdminAuthResult> {
  const user = await getCmsUser();

  if (!user) {
    return {
      user: null,
      response: NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      ),
    };
  }

  if (user.role !== "admin") {
    return {
      user: null,
      response: NextResponse.json(
        { error: "You are not authorized to manage this section." },
        { status: 403 }
      ),
    };
  }

  return { user, response: null };
}

async function readJson(
  request: NextRequest
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();

    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }

    return null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin();

    if (!auth.user) return auth.response;

    const type = request.nextUrl.searchParams.get("type");

    if (!isValidType(type)) {
      return NextResponse.json(
        { error: "Invalid management type." },
        { status: 400 }
      );
    }

    // Initialize Hindi defaults before returning records.
    await ensureBuiltInItems(type);

    const items = await getCachedTaxonomyItems(type);

    return NextResponse.json({ items });
  } catch (error) {
    console.error("Taxonomy loading failed:", error);

    return NextResponse.json(
      { error: "Unable to load records." },
      { status: 500 }
    );
  }
}

async function fetchTaxonomyItems(type: TaxonomyType) {
  const snapshot = await adminDb
    .collection(collectionName(type))
    .select("name", "active", "status", "isBuiltIn", "createdAt", "updatedAt")
    .get();

  const items = snapshot.docs
      .map((doc) => {
        const data = doc.data();

        return {
          id: doc.id,
          name: String(data.name ?? ""),
          active: data.active !== false && data.status !== "inactive",
          isBuiltIn: data.isBuiltIn === true,
          createdAt:
            data.createdAt?.toDate?.()?.toISOString?.() ?? null,
          updatedAt:
            data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
        };
      })
      .filter((item) => item.name.trim())
      .sort((a, b) => a.name.localeCompare(b.name, "hi"));

  return items;
}

const getCachedTaxonomyItems = unstable_cache(
  async (type: TaxonomyType) => fetchTaxonomyItems(type),
  ["shah-times-cms-taxonomy-v1"],
  { revalidate: 3600, tags: [CMS_CACHE_TAGS.taxonomy] },
);

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin();

    if (!auth.user) return auth.response;

    const body = await readJson(request);

    if (!body) {
      return NextResponse.json(
        { error: "Invalid request data." },
        { status: 400 }
      );
    }

    const type = body.type;
    const name =
      typeof body.name === "string" ? body.name.trim() : "";

    if (!isValidType(type)) {
      return NextResponse.json(
        { error: "Invalid management type." },
        { status: 400 }
      );
    }

    if (!name || name.length > 60) {
      return NextResponse.json(
        { error: "Name is required and must be 60 characters or fewer." },
        { status: 400 }
      );
    }

    const collection = adminDb.collection(collectionName(type));
    const existing = await collection.select("name").get();

    const duplicate = existing.docs.some(
      (doc) =>
        normalizeName(String(doc.data().name ?? "")) ===
        normalizeName(name)
    );

    if (duplicate) {
      return NextResponse.json(
        { error: `This ${type} already exists.` },
        { status: 409 }
      );
    }

    const id = makeDocumentId(name, type);
    const ref = collection.doc(id);

    await ref.set({
      name,
      active: true,
      isBuiltIn: false,
      createdBy: auth.user.uid,
      updatedBy: auth.user.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    invalidateCmsCache(CMS_CACHE_TAGS.taxonomy);
    await revalidateWebsiteContent("taxonomy");

    return NextResponse.json({
      success: true,
      item: {
        id,
        name,
        active: true,
        isBuiltIn: false,
      },
      message:
        `${type === "category" ? "Category" : "Tag"} created successfully.`,
    });
  } catch (error) {
    console.error("Taxonomy creation failed:", error);

    return NextResponse.json(
      { error: "Unable to create this record." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAdmin();

    if (!auth.user) return auth.response;

    const body = await readJson(request);

    if (!body) {
      return NextResponse.json(
        { error: "Invalid request data." },
        { status: 400 }
      );
    }

    const type = body.type;
    const id = typeof body.id === "string" ? body.id.trim() : "";

    const name =
      typeof body.name === "string" ? body.name.trim() : undefined;

    const active =
      typeof body.active === "boolean" ? body.active : undefined;

    if (
      !isValidType(type) ||
      !id ||
      id.includes("/") ||
      id.length > 1500
    ) {
      return NextResponse.json(
        { error: "Invalid record details." },
        { status: 400 }
      );
    }

    if (name !== undefined && (!name || name.length > 60)) {
      return NextResponse.json(
        { error: "Name is required and must be 60 characters or fewer." },
        { status: 400 }
      );
    }

    if (name === undefined && active === undefined) {
      return NextResponse.json(
        { error: "No changes were provided." },
        { status: 400 }
      );
    }

    const collection = adminDb.collection(collectionName(type));
    const ref = collection.doc(id);
    const current = await ref.get();

    if (!current.exists) {
      return NextResponse.json(
        { error: "Record not found." },
        { status: 404 }
      );
    }

    if (name !== undefined) {
      const existing = await collection.select("name").get();

      const duplicate = existing.docs.some(
        (doc) =>
          doc.id !== id &&
          normalizeName(String(doc.data().name ?? "")) ===
            normalizeName(name)
      );

      if (duplicate) {
        return NextResponse.json(
          { error: `Another ${type} already uses this name.` },
          { status: 409 }
        );
      }
    }

    const updates: Record<string, unknown> = {
      updatedBy: auth.user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (name !== undefined) {
      updates.name = name;
    }

    if (active !== undefined) {
      updates.active = active;
    }

    await ref.update(updates);
    invalidateCmsCache(CMS_CACHE_TAGS.taxonomy);
    await revalidateWebsiteContent("taxonomy");

    return NextResponse.json({
      success: true,
      message:
        `${type === "category" ? "Category" : "Tag"} updated successfully.`,
    });
  } catch (error) {
    console.error("Taxonomy update failed:", error);

    return NextResponse.json(
      { error: "Unable to update this record." },
      { status: 500 }
    );
  }
}
