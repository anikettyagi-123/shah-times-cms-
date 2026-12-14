
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { requireCmsUser } from "@/lib/firebase/session";
import { adminDb, adminStorage } from "@/lib/firebase/admin";

export const runtime = "nodejs";

const MAX_PDF_SIZE = 50 * 1024 * 1024; // 50 MB

export async function POST(request: NextRequest) {
  let uploadedPath: string | null = null;

  try {
    const user = await requireCmsUser();
    const formData = await request.formData();

    const title = String(formData.get("title") ?? "").trim();
    const mode = String(formData.get("mode") ?? "upload");
    const pdf = formData.get("pdf");

    if (!title) {
      return NextResponse.json(
        { error: "Please enter the e-paper title." },
        { status: 400 }
      );
    }

    if (mode !== "upload" && mode !== "clipping") {
      return NextResponse.json(
        { error: "Invalid e-paper mode." },
        { status: 400 }
      );
    }

    if (!(pdf instanceof File)) {
      return NextResponse.json(
        { error: "Please select a PDF file." },
        { status: 400 }
      );
    }

    if (
      pdf.type !== "application/pdf" &&
      !pdf.name.toLowerCase().endsWith(".pdf")
    ) {
      return NextResponse.json(
        { error: "Only PDF files are allowed." },
        { status: 400 }
      );
    }

    if (pdf.size === 0 || pdf.size > MAX_PDF_SIZE) {
      return NextResponse.json(
        { error: "PDF must be smaller than 50 MB." },
        { status: 400 }
      );
    }

    const db = adminDb;
    const bucket = adminStorage.bucket();
    const epaperRef = db.collection("epapers").doc();

    const safeName = `${epaperRef.id}.pdf`;
    const storagePath = `epapers/${epaperRef.id}/${safeName}`;
    const token = randomUUID();

    const buffer = Buffer.from(await pdf.arrayBuffer());

    await bucket.file(storagePath).save(buffer, {
      resumable: false,
      metadata: {
        contentType: "application/pdf",
        metadata: {
          firebaseStorageDownloadTokens: token,
        },
      },
    });

    uploadedPath = storagePath;

    const pdfUrl =
      `https://firebasestorage.googleapis.com/v0/b/` +
      `${bucket.name}/o/${encodeURIComponent(storagePath)}` +
      `?alt=media&token=${token}`;

    await epaperRef.set({
      title,
      pdfUrl,
      storagePath,
      originalFileName: pdf.name,
      mode,
      status: "published",
      createdBy: user.uid,
      createdByName: user.name,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      epaper: {
        id: epaperRef.id,
        title,
        pdfUrl,
        mode,
      },
    });
  } catch (error) {
    console.error("E-paper upload error:", error);

    if (uploadedPath) {
      try {
        await adminStorage.bucket().file(uploadedPath).delete();
      } catch {
        // Ignore cleanup errors.
      }
    }

    return NextResponse.json(
      { error: "Unable to upload e-paper. Please try again." },
      { status: 500 }
    );
  }
}
