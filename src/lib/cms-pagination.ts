import "server-only";

import { FieldPath, Timestamp, type Query, type QueryDocumentSnapshot } from "firebase-admin/firestore";

export const CMS_PAGE_SIZE = 10;

export type CmsPageCursor = { createdAtMs: number; id: string };

export function encodeCmsCursor(snapshot: QueryDocumentSnapshot): string | null {
  const value: unknown = snapshot.get("createdAt");
  const createdAtMs = value && typeof value === "object" && "toMillis" in value
    && typeof (value as { toMillis?: unknown }).toMillis === "function"
    ? (value as { toMillis: () => number }).toMillis()
    : 0;
  if (!createdAtMs) return null;
  return Buffer.from(JSON.stringify({ createdAtMs, id: snapshot.id }), "utf8").toString("base64url");
}

export function decodeCmsCursor(value: string | null): CmsPageCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<CmsPageCursor>;
    if (!Number.isFinite(parsed.createdAtMs) || Number(parsed.createdAtMs) <= 0) return null;
    if (typeof parsed.id !== "string" || !/^([^/]){1,150}$/.test(parsed.id)) return null;
    return { createdAtMs: Number(parsed.createdAtMs), id: parsed.id };
  } catch {
    return null;
  }
}

export function applyCmsCursor<T extends Query>(query: T, cursor: CmsPageCursor | null): T {
  if (!cursor) return query;
  return query.startAfter(Timestamp.fromMillis(cursor.createdAtMs), cursor.id) as T;
}

export function cmsCreatedAtCursor(snapshot: QueryDocumentSnapshot): string | null {
  return encodeCmsCursor(snapshot);
}

export function cmsOrderByCreatedAt<T extends Query>(query: T): T {
  return query.orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc") as T;
}

export function timestampToIso(value: unknown): string | null {
  if (value && typeof value === "object" && "toDate" in value && typeof (value as { toDate?: unknown }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return null;
}
