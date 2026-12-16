
import { NextRequest, NextResponse } from "next/server";
import { getCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const user = await getCmsUser();

    if (!user) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const epaperId =
      request.nextUrl.searchParams.get("epaperId")?.trim() ?? "";

    if (!/^[A-Za-z0-9_-]{1,150}$/.test(epaperId)) {
      return NextResponse.json(
        { error: "Invalid e-paper ID." },
        { status: 400 }
      );
    }

    const snapshot = await adminDb
      .collection("epapers")
      .doc(epaperId)
      .get();

    if (!snapshot.exists) {
      return NextResponse.json(
        { error: "E-paper not found." },
        { status: 404 }
      );
    }

    const epaper = snapshot.data() ?? {};

    const elevated =
      user.role === "admin" || user.role === "verifier";

    if (epaper.createdBy !== user.uid && !elevated) {
      return NextResponse.json(
        { error: "You cannot access this e-paper." },
        { status: 403 }
      );
    }

    const storagePath =
      typeof epaper.storagePath === "string"
        ? epaper.storagePath
        : "";

    if (
      !storagePath ||
      !storagePath.startsWith(`epapers/${epaperId}/`) ||
      storagePath.includes("..")
    ) {
      return NextResponse.json(
        { error: "Invalid PDF storage path." },
        { status: 400 }
      );
    }

    const file = adminStorage.bucket().file(storagePath);
    const [exists] = await file.exists();

    if (!exists) {
      return NextResponse.json(
        { error: "Original PDF was not found in Firebase Storage." },
        { status: 404 }
      );
    }

    const [buffer] = await file.download();

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(buffer.length),
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    console.error("E-paper PDF proxy error:", error);

    return NextResponse.json(
      { error: "Unable to load the original PDF." },
      { status: 500 }
    );
  }
}
