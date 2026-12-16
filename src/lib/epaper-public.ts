
"use client";

import {
  collection, getDocs, limit, query, where
} from "firebase/firestore";
import { publicDb } from "@/lib/firebase-public";

export type PublicEpaper = {
  id: string;
  title: string;
  pdfUrl: string;
  publishedAt: string;
  coverUrl: string | null;
};

export type PublicClipping = {
  id: string;
  title: string;
  imageUrl: string;
  updatedAt: string;
};

export type PublicEpaperBundle = {
  latest: PublicEpaper | null;
  archive: PublicEpaper[];
  clippings: PublicClipping[];
};

function toDate(value: unknown): Date {
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate();
  }

  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return new Date(0);
}

function dateToIso(value: unknown): string {
  return toDate(value).toISOString();
}

function sortNewest<T extends { publishedAt: string }>(items: T[]) {
  return [...items].sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() -
      new Date(a.publishedAt).getTime()
  );
}

let cachedBundle: Promise<PublicEpaperBundle> | null = null;

async function loadPublicEpaperBundle(): Promise<PublicEpaperBundle> {
  // Keep this filter in every top-level epapers query.
  // Sorting happens in code to avoid a composite index requirement.
  const editionsSnapshot = await getDocs(
    query(
      collection(publicDb, "epapers"),
      where("status", "==", "published")
    )
  );

  const editions: PublicEpaper[] = sortNewest(
    editionsSnapshot.docs.map((item) => {
      const data = item.data();

      return {
        id: item.id,
        title:
          typeof data.title === "string"
            ? data.title
            : "शाह टाइम्स ई-पेपर",
        pdfUrl: typeof data.pdfUrl === "string" ? data.pdfUrl : "",
        publishedAt: dateToIso(data.createdAt),
        coverUrl: null
      };
    })
  ).filter((item) => item.pdfUrl);

  const latest = editions[0] ?? null;

  if (!latest) {
    return { latest: null, archive: [], clippings: [] };
  }

  let pages: {
    id: string;
    pageNumber: number;
    data: Record<string, unknown>;
  }[] = [];

  try {
    const pagesSnapshot = await getDocs(
      query(
        collection(publicDb, "epapers", latest.id, "pages"),
        limit(40)
      )
    );

    pages = pagesSnapshot.docs
      .map((page) => {
        const data = page.data() as Record<string, unknown>;
        const suffix = Number(
          String(page.id).match(/(\d+)$/)?.[1] ?? 9999
        );
        const pageNumber = Number(data.pageNumber ?? suffix);

        return {
          id: page.id,
          pageNumber: Number.isFinite(pageNumber) ? pageNumber : 9999,
          data
        };
      })
      .sort((a, b) => a.pageNumber - b.pageNumber);
  } catch (error) {
    console.warn(
      "E-paper page previews are not publicly readable yet.",
      error
    );
  }

  // First try the existing page preview image.
  let latestWithCover = latest;
  const firstPage = pages[0];

  if (firstPage) {
    const candidate =
      firstPage.data.pageImageUrl ??
      firstPage.data.pageImage ??
      firstPage.data.previewImageUrl ??
      firstPage.data.previewUrl ??
      firstPage.data.imageUrl ??
      firstPage.data.image ??
      firstPage.data.pageUrl;

    if (
      typeof candidate === "string" &&
      candidate.startsWith("http")
    ) {
      latestWithCover = {
        ...latest,
        coverUrl: candidate
      };
    }
  }

  const clippingResults = await Promise.all(
    pages.slice(0, 16).map(async (page) => {
      try {
        const clipSnapshot = await getDocs(
          query(
            collection(
              publicDb,
              "epapers",
              latest.id,
              "pages",
              page.id,
              "clippings"
            ),
            limit(12)
          )
        );

        return clipSnapshot.docs
          .map((item) => {
            const data = item.data();
            const imageUrl =
              data.imageUrl ??
              data.clippingUrl ??
              data.previewUrl;

            return {
              id: `${page.id}-${item.id}`,
              title:
                typeof data.title === "string"
                  ? data.title
                  : "अखबार की प्रमुख कटिंग",
              imageUrl:
                typeof imageUrl === "string" ? imageUrl : "",
              updatedAt: dateToIso(
                data.updatedAt ?? data.createdAt
              )
            };
          })
          .filter((item) => item.imageUrl.startsWith("http"));
      } catch (error) {
        console.warn(
          `Clippings for page ${page.id} could not be read. Check the nested Firestore read rule.`,
          error
        );
        return [];
      }
    })
  );

  const clippings = clippingResults
    .flat()
    .sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() -
        new Date(a.updatedAt).getTime()
    )
    .slice(0, 12);

  // If there is no page preview, use the first clipping as the cover.
  const finalLatest: PublicEpaper = latestWithCover.coverUrl
    ? latestWithCover
    : {
        ...latest,
        coverUrl: clippings[0]?.imageUrl ?? null
      };

  return {
    latest: finalLatest,
    archive: editions.slice(1, 8),
    clippings
  };
}

export function getPublicEpaperBundle(): Promise<PublicEpaperBundle> {
  if (!cachedBundle) {
    cachedBundle = loadPublicEpaperBundle().catch((error) => {
      console.error(
        "Could not load published E-paper data. Check Firestore public-read rules.",
        error
      );

      cachedBundle = null;

      return {
        latest: null,
        archive: [],
        clippings: []
      };
    });
  }

  return cachedBundle;
}
