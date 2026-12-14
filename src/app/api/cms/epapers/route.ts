import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requireCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

const MAX_PDF_SIZE = 50 * 1024 * 1024;


export async function GET() {
  try {
    await requireCmsUser();
    const snapshot = await adminDb.collection("epapers").orderBy("createdAt", "desc").limit(50).get();
    const epapers = snapshot.docs.map((doc) => {
      const data = doc.data();
      const createdAt = data.createdAt?.toDate?.();
      return {
        id: doc.id,
        title: String(data.title ?? "Untitled E-Paper"),
        pdfUrl: String(data.pdfUrl ?? ""),
        status: String(data.status ?? "unknown"),
        mode: String(data.mode ?? "upload"),
        originalFileName: String(data.originalFileName ?? ""),
        createdAt: createdAt ? createdAt.toISOString() : null,
      };
    }).filter((item) => item.status === "published" && item.pdfUrl);
    return NextResponse.json({ epapers });
  } catch (error) {
    console.error("E-paper list error:", error);
    return NextResponse.json({ error: "Unable to load previous e-papers." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireCmsUser();
    const body = await request.json();

    const title = String(body.title ?? "").trim();
    const mode = String(body.mode ?? "upload");
    const originalFileName = String(body.originalFileName ?? "").trim();
    const fileSize = Number(body.fileSize);
    const contentType = String(body.contentType ?? "");

    if (!title) {
      return NextResponse.json({ error: "Please enter the e-paper title." }, { status: 400 });
    }
    if (mode !== "upload" && mode !== "clipping") {
      return NextResponse.json({ error: "Invalid e-paper mode." }, { status: 400 });
    }
    if (
      contentType !== "application/pdf" ||
      !originalFileName.toLowerCase().endsWith(".pdf") ||
      !Number.isFinite(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_PDF_SIZE
    ) {
      return NextResponse.json({ error: "Please select a valid PDF smaller than 50 MB." }, { status: 400 });
    }

    const epaperRef = adminDb.collection("epapers").doc();
    const storagePath = `epapers/${epaperRef.id}/${epaperRef.id}.pdf`;

    await epaperRef.set({
      title,
      storagePath,
      originalFileName,
      mode,
      status: "uploading",
      createdBy: user.uid,
      createdByName: user.name,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      epaper: { id: epaperRef.id, title, storagePath, mode },
    });
  } catch (error) {
    console.error("E-paper preparation error:", error);
    return NextResponse.json({ error: "Unable to prepare e-paper upload." }, { status: 500 });
  }
}

// Called after the browser has uploaded the PDF directly to Firebase Storage.
export async function PUT(request: NextRequest) {
  try {
    const user = await requireCmsUser();
    const body = await request.json();
    const epaperId = String(body.epaperId ?? "");
    const storagePath = String(body.storagePath ?? "");
    const pdfUrl = String(body.pdfUrl ?? "");

    if (!/^[A-Za-z0-9_-]{1,150}$/.test(epaperId) ||
        storagePath !== `epapers/${epaperId}/${epaperId}.pdf` ||
        !pdfUrl.startsWith("https://firebasestorage.googleapis.com/") ||
        !pdfUrl.includes(encodeURIComponent(storagePath))) {
      return NextResponse.json({ error: "Invalid uploaded e-paper details." }, { status: 400 });
    }

    const epaperRef = adminDb.collection("epapers").doc(epaperId);
    const snapshot = await epaperRef.get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "E-paper upload session not found." }, { status: 404 });
    }

    const existing = snapshot.data()!;
    if (existing.createdBy !== user.uid && user.role !== "admin") {
      return NextResponse.json({ error: "You cannot complete this e-paper upload." }, { status: 403 });
    }
    if (existing.storagePath !== storagePath) {
      return NextResponse.json({ error: "Storage path mismatch." }, { status: 400 });
    }

    const [metadata] = await adminStorage.bucket().file(storagePath).getMetadata();
    const uploadedSize = Number(metadata.size ?? 0);
    if (
      metadata.contentType !== "application/pdf" ||
      uploadedSize <= 0 ||
      uploadedSize > MAX_PDF_SIZE
    ) {
      return NextResponse.json({ error: "Uploaded PDF is invalid or exceeds 50 MB." }, { status: 400 });
    }

    await epaperRef.update({
      pdfUrl,
      status: "published",
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      epaper: { id: epaperId, title: existing.title, pdfUrl, mode: existing.mode },
    });
  } catch (error) {
    console.error("E-paper completion error:", error);
    return NextResponse.json({ error: "Unable to finish e-paper upload." }, { status: 500 });
  }
}
