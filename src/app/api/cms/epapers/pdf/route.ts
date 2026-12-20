import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { FieldPath } from "firebase-admin/firestore";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

function parseByteRange(header: string | null, size: number): { start: number; end: number } | null | "invalid" {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return "invalid";

  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return "invalid";
    return { start: Math.max(0, size - suffixLength), end: size - 1 };
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd) || start < 0 || requestedEnd < start || start >= size) {
    return "invalid";
  }
  return { start, end: Math.min(requestedEnd, size - 1) };
}

export async function GET(request: NextRequest) {
  try {
    const user = await getCmsUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }

    const epaperId = request.nextUrl.searchParams.get("epaperId")?.trim() ?? "";
    if (!/^[A-Za-z0-9_-]{1,150}$/.test(epaperId)) {
      return NextResponse.json({ error: "Invalid e-paper ID." }, { status: 400 });
    }

    const snapshot = await adminDb.collection("epapers")
      .where(FieldPath.documentId(), "==", epaperId)
      .select("createdBy", "storagePath")
      .limit(1)
      .get();
    const epaper = snapshot.docs[0]?.data();
    if (!epaper) {
      return NextResponse.json({ error: "E-paper not found." }, { status: 404 });
    }

    const elevated = user.role === "admin" || user.role === "verifier";
    if (epaper.createdBy !== user.uid && !elevated) {
      return NextResponse.json({ error: "You cannot access this e-paper." }, { status: 403 });
    }

    const storagePath = typeof epaper.storagePath === "string" ? epaper.storagePath : "";
    if (!storagePath || !storagePath.startsWith(`epapers/${epaperId}/`) || storagePath.includes("..")) {
      return NextResponse.json({ error: "Invalid PDF storage path." }, { status: 400 });
    }

    const file = adminStorage.bucket().file(storagePath);
    let metadata;
    try {
      [metadata] = await file.getMetadata();
    } catch (error) {
      const code = (error as { code?: number | string })?.code;
      if (code === 404 || code === "404") {
        return NextResponse.json({ error: "Original PDF was not found in Firebase Storage." }, { status: 404 });
      }
      throw error;
    }

    const size = Number(metadata.size ?? 0);
    if (!Number.isSafeInteger(size) || size <= 0 || metadata.contentType !== "application/pdf") {
      return NextResponse.json({ error: "Original PDF is invalid." }, { status: 415 });
    }

    const range = parseByteRange(request.headers.get("range"), size);
    if (range === "invalid") {
      return new NextResponse(null, {
        status: 416,
        headers: {
          "Content-Range": `bytes */${size}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, no-store",
        },
      });
    }

    const isPartial = Boolean(range);
    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    const stream = file.createReadStream(isPartial ? { start, end } : undefined);
    const body = Readable.toWeb(stream) as ReadableStream<Uint8Array>;
    const headers = new Headers({
      "Content-Type": "application/pdf",
      "Content-Length": String(end - start + 1),
      "Content-Disposition": `inline; filename="epaper-${epaperId}.pdf"`,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff",
    });
    if (isPartial) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);

    return new NextResponse(body, { status: isPartial ? 206 : 200, headers });
  } catch (error) {
    console.error("E-paper PDF proxy error:", error);
    return NextResponse.json({ error: "Unable to load the original PDF." }, { status: 500 });
  }
}
