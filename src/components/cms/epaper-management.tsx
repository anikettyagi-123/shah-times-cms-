
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  Loader2,
  MousePointer2,
  Pencil,
  Plus,
  Save,
  Trash2,
  UploadCloud,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import * as pdfjs from "pdfjs-dist";
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytesResumable,
} from "firebase/storage";
import { auth, storage } from "@/lib/firebase/client";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

type Mode = "upload" | "clipping";

type ExistingEpaper = {
  id: string;
  title: string;
  pdfUrl: string;
  status: string;
  mode: string;
  originalFileName: string;
  createdAt: string | null;
};

type Rect = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type Interaction = {
  type: "draw" | "move" | "resize";
  pointerId: number;
  startX: number;
  startY: number;
  original?: Rect;
  id?: string;
};

const MAX_PDF_SIZE = 50 * 1024 * 1024;

function makeId() {
  return `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function blobFromCanvas(
  canvas: HTMLCanvasElement,
  type = "image/jpeg",
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create image."));
    }, type, quality);
  });
}

// Direct browser-to-Firebase Storage upload.
// Keep this flow for PDFs and clipping images.
async function uploadDirectly(path: string, file: Blob, contentType: string) {
  await auth.authStateReady();

  if (!auth.currentUser) {
    throw new Error(
      "Your Firebase sign-in has expired. Sign out of the CMS and sign in again."
    );
  }

  await auth.currentUser.getIdToken(true);

  const fileRef = storageRef(storage, path);
 const task = uploadBytesResumable(fileRef, file, {
  contentType,
  cacheControl: "public, max-age=31536000, immutable",
});

  await new Promise<void>((resolve, reject) => {
    task.on("state_changed", undefined, reject, () => resolve());
  });

  return {
    storagePath: path,
    downloadUrl: await getDownloadURL(task.snapshot.ref),
    ref: task.snapshot.ref,
  };
}

export default function EpaperManagement({
  canManage = true,
}: {
  canManage?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const interactionRef = useRef<Interaction | null>(null);

  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [epaperId, setEpaperId] = useState<string | null>(null);
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null);

  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);

  const [rectangles, setRectangles] = useState<Rect[]>([]);
  const [pageRectangles, setPageRectangles] = useState<
    Record<number, Rect[]>
  >({});
  const [savedPages, setSavedPages] = useState<number[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [previousEpapers, setPreviousEpapers] = useState<ExistingEpaper[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [showPreviousEpapers, setShowPreviousEpapers] = useState(false);
  const [previousEpaperCursor, setPreviousEpaperCursor] = useState<string | null>(null);
  const [previousEpapersHasMore, setPreviousEpapersHasMore] = useState(false);
  const [loadingMoreEpapers, setLoadingMoreEpapers] = useState(false);
  const [editingEpaperId, setEditingEpaperId] = useState("");
  const [editingEpaperTitle, setEditingEpaperTitle] = useState("");
  const [epaperActionId, setEpaperActionId] = useState("");

  const loadPreviousEpapers = useCallback(async (options: { append?: boolean } = {}) => {
    const append = options.append === true;
    if (append && !previousEpaperCursor) return;
    if (append) setLoadingMoreEpapers(true);
    else setListLoading(true);

    try {
      const params = new URLSearchParams();
      if (append && previousEpaperCursor) params.set("cursor", previousEpaperCursor);
      const response = await fetch(`/api/cms/epapers${params.size ? `?${params.toString()}` : ""}`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load previous e-papers.");
      const next = Array.isArray(result.epapers) ? result.epapers as ExistingEpaper[] : [];
      setPreviousEpapers((current) => append ? [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))] : next);
      setPreviousEpaperCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
      setPreviousEpapersHasMore(result.hasMore === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load previous e-papers.");
    } finally {
      setListLoading(false);
      setLoadingMoreEpapers(false);
    }
  }, [previousEpaperCursor]);

  async function togglePreviousEpapers() {
    if (showPreviousEpapers) {
      setShowPreviousEpapers(false);
      return;
    }
    setShowPreviousEpapers(true);
    if (previousEpapers.length === 0) await loadPreviousEpapers();
  }


  useEffect(() => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
  }, []);

  const updateRectangles = useCallback(
    (next: Rect[] | ((current: Rect[]) => Rect[])) => {
      setRectangles((current) =>
        typeof next === "function" ? next(current) : next
      );
    },
    []
  );

  function reset() {
    pdfRef.current = null;
    setPdfDocument(null);
    setTitle("");
    setFile(null);
    setMode(null);
    setEpaperId(null);
    setPageNumber(1);
    setPageCount(0);
    setPageSize({ width: 0, height: 0 });
    setZoom(1);
    setRectangles([]);
    setPageRectangles({});
    setSavedPages([]);
    setSelectedId(null);
    setMessage("");
    setError("");

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    if (showPreviousEpapers) void loadPreviousEpapers();
  }

  function chooseFile(selected: File | undefined) {
    setError("");
    setMessage("");

    if (!selected) return;

    if (
      selected.type !== "application/pdf" &&
      !selected.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Please select a PDF file.");
      return;
    }

    if (selected.size > MAX_PDF_SIZE) {
      setError("PDF must be smaller than 50 MB.");
      return;
    }

    setFile(selected);
  }

  async function saveEpaperTitle(paper: ExistingEpaper) {
    const nextTitle = editingEpaperTitle.trim();

    if (!nextTitle || nextTitle.length > 180) {
      setError("E-paper title must contain 1–180 characters.");
      return;
    }

    setEpaperActionId(paper.id);
    setError("");

    try {
      const response = await fetch("/api/cms/epapers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: paper.id, title: nextTitle }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to update e-paper title.");
      }

      setEditingEpaperId("");
      setEditingEpaperTitle("");
      setMessage(result.message || "E-paper title updated.");

      if (showPreviousEpapers) await loadPreviousEpapers();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update e-paper title."
      );
    } finally {
      setEpaperActionId("");
    }
  }

  async function deleteEpaper(paper: ExistingEpaper) {
    if (
      !window.confirm(
        `Permanently delete "${paper.title}" from Firebase, including the PDF, page previews and clippings?`
      )
    ) {
      return;
    }

    setEpaperActionId(paper.id);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/cms/epapers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: paper.id }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to delete e-paper.");
      }

      if (editingEpaperId === paper.id) {
        setEditingEpaperId("");
        setEditingEpaperTitle("");
      }

      setMessage(result.message || "E-paper deleted.");
      if (showPreviousEpapers) await loadPreviousEpapers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete e-paper.");
    } finally {
      setEpaperActionId("");
    }
  }

  // Load an existing PDF and its saved clipping metadata.
  async function openExistingEpaper(paper: ExistingEpaper) {
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `/api/cms/epapers/pages?epaperId=${encodeURIComponent(paper.id)}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to load e-paper pages.");
      }

      const paperData = result.epaper ?? paper;
      const pdfUrl = paperData.pdfUrl || paper.pdfUrl;

      if (!pdfUrl) {
        throw new Error("The original PDF URL is missing.");
      }

      // Use the authenticated same-origin PDF proxy with HTTP byte ranges.
      // PDF.js fetches the chunks needed for the current page instead of
      // buffering the complete original PDF through the VPS.
      const pdfProxyUrl = `/api/cms/epapers/pdf?epaperId=${encodeURIComponent(paper.id)}`;
      const document = await pdfjs.getDocument({
        url: pdfProxyUrl,
        disableRange: false,
        disableStream: true,
        disableAutoFetch: true,
      }).promise;

      const loadedPages: Record<number, Rect[]> = {};
      const saved: number[] = [];

      for (const page of result.pages ?? []) {
        const number = Number(page.pageNumber);

        if (!number) continue;

        loadedPages[number] = (page.clippings ?? []).map(
          (clip: Rect) => ({
            id: String(clip.id),
            x: Number(clip.x),
            y: Number(clip.y),
            width: Number(clip.width),
            height: Number(clip.height),
          })
        );

        saved.push(number);
      }

      pdfRef.current = document;
      setPdfDocument(document);
      setTitle(paperData.title || paper.title);
      setEpaperId(paper.id);
      setPageCount(document.numPages);
      setPageNumber(1);
      setPageRectangles(loadedPages);
      setRectangles(loadedPages[1] ?? []);
      setSavedPages(saved);
      setSelectedId(null);
      setZoom(1);
      setMode("clipping");
      setMessage("Existing e-paper opened. You can edit its clippings.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to open existing e-paper."
      );
    } finally {
      setLoading(false);
    }
  }

  async function openUploadedPdfForClipping() {
    if (!epaperId || !file) return;

    setLoading(true);
    setError("");

    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const document = await pdfjs.getDocument({ data }).promise;

      pdfRef.current = document;
      setPdfDocument(document);
      setPageCount(document.numPages);
      setPageNumber(1);
      setPageRectangles({});
      setRectangles([]);
      setSavedPages([]);
      setMode("clipping");
      setMessage("PDF opened. You can now add news clippings.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to open the PDF."
      );
    } finally {
      setLoading(false);
    }
  }

  async function createEpaper(selectedMode: Mode) {
    if (!title.trim()) {
      setError("Please enter the e-paper title.");
      return;
    }

    if (!file) {
      setError("Please select a PDF file.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");

    let preparedEpaperId = "";
    let uploadCompleted = false;

    try {
      // Existing upload preparation API remains unchanged.
      const prepareResponse = await fetch("/api/cms/epapers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          mode: selectedMode,
          originalFileName: file.name,
          fileSize: file.size,
          contentType: "application/pdf",
        }),
      });

      const prepared = await prepareResponse.json();

      if (!prepareResponse.ok) {
        throw new Error(
          prepared.error || "Unable to prepare e-paper upload."
        );
      }

      const epaper = prepared.epaper;
      preparedEpaperId = String(epaper.id ?? "");

      // PDF uploads directly from browser to Firebase Storage.
      const uploadedPdf = await uploadDirectly(
        epaper.storagePath,
        file,
        "application/pdf"
      );

      const completeResponse = await fetch("/api/cms/epapers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          epaperId: epaper.id,
          storagePath: uploadedPdf.storagePath,
          pdfUrl: uploadedPdf.downloadUrl,
        }),
      });

      const completed = await completeResponse.json();

      if (!completeResponse.ok) {
        await deleteObject(uploadedPdf.ref).catch(() => undefined);
        throw new Error(
          completed.error || "Unable to finish e-paper upload."
        );
      }

      uploadCompleted = true;

      setEpaperId(epaper.id);
      setTitle(title.trim());
      if (showPreviousEpapers) await loadPreviousEpapers();

      if (selectedMode === "clipping") {
        await openUploadedPdfForClipping();
      } else {
        setMode("upload");
        setMessage("E-paper uploaded and saved successfully.");
      }
    } catch (err) {
      if (preparedEpaperId && !uploadCompleted) {
        await fetch("/api/cms/epapers", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: preparedEpaperId }),
        }).catch(() => undefined);
      }

      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code ?? "")
          : "";

      setError(
        code === "storage/unauthorized"
          ? "Firebase Storage rejected this upload. Check Storage Rules, then sign out and sign in again."
          : err instanceof Error
            ? err.message
            : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  // Render the original PDF at a higher internal resolution as zoom increases.
  useEffect(() => {
    if (!pdfDocument || !canvasRef.current) return;

    let cancelled = false;

    const renderPage = async () => {
      setRendering(true);

      try {
        const page = await pdfDocument.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 2.5 * zoom });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const context = canvas.getContext("2d");

        if (!context) {
          throw new Error("Canvas is not supported by this browser.");
        }

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = "100%";
        canvas.style.height = "auto";

        setPageSize({
          width: canvas.width,
          height: canvas.height,
        });

        await page.render({
          canvas,
          canvasContext: context,
          viewport,
        }).promise;

        if (!cancelled) {
          setSelectedId(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to render PDF page."
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
    };
  }, [pdfDocument, pageNumber, zoom]);

  function changePage(nextPage: number) {
    if (
      nextPage < 1 ||
      nextPage > pageCount ||
      nextPage === pageNumber ||
      loading
    ) {
      return;
    }

    setPageRectangles((current) => ({
      ...current,
      [pageNumber]: rectangles,
    }));

    setRectangles(pageRectangles[nextPage] ?? []);
    setSelectedId(null);
    setPageNumber(nextPage);
    setMessage("");
    setError("");
  }

  function pointerPosition(event: ReactPointerEvent<HTMLElement>) {
    const bounds = overlayRef.current?.getBoundingClientRect();

    if (!bounds) return null;

    return {
      x: Math.max(
        0,
        Math.min(1, (event.clientX - bounds.left) / bounds.width)
      ),
      y: Math.max(
        0,
        Math.min(1, (event.clientY - bounds.top) / bounds.height)
      ),
    };
  }

  function startDraw(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || rendering || loading) return;

    const point = pointerPosition(event);
    if (!point) return;

    event.currentTarget.setPointerCapture(event.pointerId);

    const id = makeId();

    interactionRef.current = {
      type: "draw",
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      id,
    };

    setSelectedId(id);

    updateRectangles((current) => [
      ...current,
      {
        id,
        x: point.x,
        y: point.y,
        width: 0,
        height: 0,
      },
    ]);
  }

  function startEdit(
    event: ReactPointerEvent<HTMLElement>,
    rect: Rect,
    type: "move" | "resize"
  ) {
    event.stopPropagation();

    event.currentTarget.setPointerCapture(event.pointerId);

    const point = pointerPosition(event);
    if (!point) return;

    setSelectedId(rect.id);

    interactionRef.current = {
      type,
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
      original: { ...rect },
      id: rect.id,
    };
  }

  function movePointer(event: ReactPointerEvent<HTMLDivElement>) {
    const interaction = interactionRef.current;

    if (!interaction || interaction.pointerId !== event.pointerId) return;

    const point = pointerPosition(event);
    if (!point) return;

    const dx = point.x - interaction.startX;
    const dy = point.y - interaction.startY;

    if (interaction.type === "draw") {
      updateRectangles((current) =>
        current.map((rect) =>
          rect.id === interaction.id
            ? {
                ...rect,
                x: Math.min(interaction.startX, point.x),
                y: Math.min(interaction.startY, point.y),
                width: Math.abs(dx),
                height: Math.abs(dy),
              }
            : rect
        )
      );

      return;
    }

    const original = interaction.original;
    if (!original) return;

    updateRectangles((current) =>
      current.map((rect) => {
        if (rect.id !== interaction.id) return rect;

        if (interaction.type === "move") {
          return {
            ...rect,
            x: Math.max(
              0,
              Math.min(1 - original.width, original.x + dx)
            ),
            y: Math.max(
              0,
              Math.min(1 - original.height, original.y + dy)
            ),
          };
        }

        return {
          ...rect,
          width: Math.max(
            0.01,
            Math.min(1 - original.x, original.width + dx)
          ),
          height: Math.max(
            0.01,
            Math.min(1 - original.y, original.height + dy)
          ),
        };
      })
    );
  }

  function endPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (interactionRef.current?.pointerId !== event.pointerId) return;

    interactionRef.current = null;

    updateRectangles((current) =>
      current.filter(
        (rect) => rect.width > 0.008 && rect.height > 0.008
      )
    );
  }

  function deleteRectangle(id: string) {
    updateRectangles((current) =>
      current.filter((rect) => rect.id !== id)
    );

    if (selectedId === id) {
      setSelectedId(null);
    }
  }

  // Generate clipping images from the original PDF at high resolution.
  // This avoids blurry clippings caused by cropping the smaller display canvas.
  async function createHighResolutionClip(
    targetPageNumber: number,
    rect: Rect
  ): Promise<Blob> {
    const pdfDocument = pdfRef.current;

    if (!pdfDocument) {
      throw new Error("The original PDF is not loaded.");
    }

    const page = await pdfDocument.getPage(targetPageNumber);
    const viewport = page.getViewport({ scale: 4 });
    const sourceCanvas = document.createElement("canvas");
    const sourceContext = sourceCanvas.getContext("2d", { alpha: false });

    if (!sourceContext) {
      throw new Error("Could not prepare the high-resolution PDF page.");
    }

    sourceCanvas.width = Math.ceil(viewport.width);
    sourceCanvas.height = Math.ceil(viewport.height);

    try {
      await page.render({
        canvas: sourceCanvas,
        canvasContext: sourceContext,
        viewport,
      }).promise;

      const sx = Math.max(0, Math.floor(rect.x * sourceCanvas.width));
      const sy = Math.max(0, Math.floor(rect.y * sourceCanvas.height));
      const sw = Math.min(
        sourceCanvas.width - sx,
        Math.max(1, Math.ceil(rect.width * sourceCanvas.width))
      );
      const sh = Math.min(
        sourceCanvas.height - sy,
        Math.max(1, Math.ceil(rect.height * sourceCanvas.height))
      );

      if (sw <= 0 || sh <= 0) {
        throw new Error("The selected clipping area is empty.");
      }

      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = sw;
      cropCanvas.height = sh;

      const cropContext = cropCanvas.getContext("2d", { alpha: false });

      if (!cropContext) {
        throw new Error("Could not create the clipping image.");
      }

      cropContext.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

      return await blobFromCanvas(cropCanvas, "image/jpeg", 0.98);
    } finally {
      sourceCanvas.width = 0;
      sourceCanvas.height = 0;
    }
  }

  async function saveCurrentPage() {
    if (!epaperId || !pdfRef.current) return;

    setLoading(true);
    setError("");
    setMessage("");

    const uploadedRefs: Array<ReturnType<typeof storageRef>> = [];

    try {
      const validRects = rectangles.filter(
        (rect) => rect.width > 0.008 && rect.height > 0.008
      );

      const saveId = makeId();

      const clippingUploads: Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
        imageUrl: string;
        storagePath: string;
      }> = [];

      // Upload only high-resolution clipping images.
      // The original PDF is never replaced.
      for (const rect of validRects) {
        const blob = await createHighResolutionClip(pageNumber, rect);

        const path =
          `epapers/${epaperId}/pages/${pageNumber}/clippings/` +
          `${saveId}-${rect.id}.jpg`;

        const uploaded = await uploadDirectly(
          path,
          blob,
          "image/jpeg"
        );

        uploadedRefs.push(uploaded.ref);

        clippingUploads.push({
          id: rect.id,
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          imageUrl: uploaded.downloadUrl,
          storagePath: uploaded.storagePath,
        });
      }

      // The pages API saves clipping metadata separately in Firestore.
      // Empty clipping arrays are valid and clear the page's old clippings.
      const response = await fetch("/api/cms/epapers/pages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          epaperId,
          pageNumber,
          clippings: clippingUploads,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save page.");
      }

      setPageRectangles((current) => ({
        ...current,
        [pageNumber]: validRects,
      }));

      setSavedPages((current) =>
        current.includes(pageNumber)
          ? current
          : [...current, pageNumber]
      );

      setMessage(
        `Page ${pageNumber} saved with ${validRects.length} clipping(s).`
      );
    } catch (err) {
      await Promise.all(
        uploadedRefs.map((uploadedRef) =>
          deleteObject(uploadedRef).catch(() => undefined)
        )
      );

      setError(
        err instanceof Error ? err.message : "Unable to save page."
      );
    } finally {
      setLoading(false);
    }
  }

  if (!mode) {
    return (
      <section className="mx-auto w-full max-w-5xl space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">
            Media Management
          </p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">
            E-Paper
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Upload a newspaper PDF or create individual news clippings.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <label className="mb-2 block text-sm font-semibold text-slate-700">
            E-Paper Title
          </label>

          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Shah Times - 12 December 2026"
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-amber-600 focus:ring-2 focus:ring-amber-100"
          />

          <div className="mt-5">
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Newspaper PDF
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => chooseFile(event.target.files?.[0])}
              className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white"
            />

            {file && (
              <p className="mt-2 flex items-center gap-2 text-sm text-emerald-700">
                <FileText size={16} />
                {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB
              </p>
            )}
          </div>

          {error && (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void createEpaper("upload")}
              className="flex min-h-36 flex-col items-start rounded-2xl border border-slate-200 p-5 text-left transition hover:border-amber-500 hover:bg-amber-50/50 disabled:opacity-60"
            >
              <span className="mb-4 flex size-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                <UploadCloud size={22} />
              </span>
              <strong className="text-base text-slate-900">
                Upload E-Paper
              </strong>
              <span className="mt-1 text-sm text-slate-500">
                Save the complete PDF directly. Add clippings later if needed.
              </span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void createEpaper("clipping")}
              className="flex min-h-36 flex-col items-start rounded-2xl border border-slate-200 p-5 text-left transition hover:border-amber-500 hover:bg-amber-50/50 disabled:opacity-60"
            >
              <span className="mb-4 flex size-11 items-center justify-center rounded-xl bg-amber-600 text-white">
                <BookOpen size={22} />
              </span>
              <strong className="text-base text-slate-900">
                Upload & Do Clipping
              </strong>
              <span className="mt-1 text-sm text-slate-500">
                Upload the PDF and open its pages to select news rectangles.
              </span>
            </button>
          </div>

          {loading && (
            <p className="mt-5 flex items-center gap-2 text-sm text-slate-600">
              <Loader2 className="animate-spin" size={17} />
              Processing PDF...
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Previously Uploaded E-Papers
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Open an existing edition to view or edit its clippings.
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void togglePreviousEpapers()}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {showPreviousEpapers ? "Hide saved e-papers" : "View saved e-papers"}
              </button>
              {showPreviousEpapers && (
                <button
                  type="button"
                  onClick={() => void loadPreviousEpapers()}
                  disabled={listLoading}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Refresh
                </button>
              )}
            </div>
          </div>

          {showPreviousEpapers && (listLoading ? (
            <p className="mt-5 flex items-center gap-2 text-sm text-slate-500">
              <Loader2 size={16} className="animate-spin" />
              Loading previous e-papers...
            </p>
          ) : previousEpapers.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              No published e-papers found yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {previousEpapers.map((paper) => (
                <div
                  key={paper.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                      <FileText size={19} />
                    </span>

                    <div className="min-w-0 flex-1">
                      {canManage && editingEpaperId === paper.id ? (
                        <div className="flex flex-wrap gap-2">
                          <input
                            value={editingEpaperTitle}
                            onChange={(event) =>
                              setEditingEpaperTitle(event.target.value)
                            }
                            maxLength={180}
                            className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />

                          <button
                            type="button"
                            disabled={epaperActionId === paper.id}
                            onClick={() => void saveEpaperTitle(paper)}
                            className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            Save
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingEpaperId("");
                              setEditingEpaperTitle("");
                            }}
                            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {paper.title}
                        </p>
                      )}

                      <p className="mt-1 text-xs text-slate-500">
                        {paper.createdAt
                          ? new Date(paper.createdAt).toLocaleString()
                          : "Date unavailable"}{" "}
                        · {paper.mode === "clipping" ? "Clipping edition" : "Full PDF"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void openExistingEpaper(paper)}
                      disabled={loading || epaperActionId === paper.id}
                      className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      Edit Clippings
                    </button>

                    <a
                      href={paper.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-amber-200 px-3 py-2 text-sm font-medium text-amber-800 hover:bg-amber-50"
                    >
                      View PDF
                    </a>

                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEpaperId(paper.id);
                            setEditingEpaperTitle(paper.title);
                          }}
                          disabled={epaperActionId === paper.id}
                          aria-label={`Edit ${paper.title}`}
                          title="Edit title"
                          className="rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <Pencil size={15} />
                        </button>

                        <button
                          type="button"
                          onClick={() => void deleteEpaper(paper)}
                          disabled={epaperActionId === paper.id}
                          aria-label={`Delete ${paper.title}`}
                          title="Delete from Firebase"
                          className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
          {showPreviousEpapers && previousEpapersHasMore && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => void loadPreviousEpapers({ append: true })}
                disabled={loadingMoreEpapers}
                className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 disabled:opacity-60"
              >
                {loadingMoreEpapers ? "Loading..." : "Load 10 more"}
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  if (mode === "upload") {
    return (
      <section className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <Check size={28} />
        </span>

        <h1 className="mt-4 text-2xl font-semibold text-slate-900">
          E-Paper uploaded
        </h1>

        <p className="mt-2 text-sm text-slate-500">
          {title} has been saved successfully.
        </p>

        <p className="mt-2 text-sm text-slate-500">
          You can add news clippings now or do it later from Previously Uploaded
          E-Papers.
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            onClick={() => void openUploadedPdfForClipping()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            <BookOpen size={17} />
            Add Clippings
          </button>

          <button
            onClick={reset}
            className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white"
          >
            Done
          </button>
        </div>

        {loading && (
          <p className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 size={16} className="animate-spin" />
            Opening PDF...
          </p>
        )}

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">
            E-Paper Clipping
          </p>

          <h1 className="mt-1 text-2xl font-semibold text-slate-900">
            {title}
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Draw rectangles around news items. Drag a rectangle to move it, or
            use its corner to resize.
          </p>
        </div>

        <button
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
        >
          <X size={16} />
          Close
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <BookOpen size={18} />
          Page {pageNumber} of {pageCount}

          {savedPages.includes(pageNumber) && (
            <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700">
              Saved
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setZoom((current) => Math.max(0.75, current - 0.25))}
            disabled={zoom <= 0.75 || loading}
            className="rounded-lg border border-slate-300 p-2 text-slate-700 disabled:opacity-40"
            title="Zoom out"
          >
            <ZoomOut size={17} />
          </button>

          <span className="min-w-14 text-center text-sm font-medium text-slate-600">
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            onClick={() => setZoom((current) => Math.min(2.5, current + 0.25))}
            disabled={zoom >= 2.5 || loading}
            className="rounded-lg border border-slate-300 p-2 text-slate-700 disabled:opacity-40"
            title="Zoom in"
          >
            <ZoomIn size={17} />
          </button>

          <span className="mx-1 h-6 w-px bg-slate-200" />

          <button
            disabled={pageNumber <= 1 || loading}
            onClick={() => changePage(pageNumber - 1)}
            className="rounded-lg border border-slate-300 p-2 text-slate-700 disabled:opacity-40"
            aria-label="Previous page"
          >
            <ArrowLeft size={18} />
          </button>

          <button
            disabled={pageNumber >= pageCount || loading}
            onClick={() => changePage(pageNumber + 1)}
            className="rounded-lg border border-slate-300 p-2 text-slate-700 disabled:opacity-40"
            aria-label="Next page"
          >
            <ArrowRight size={18} />
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-100 p-3 sm:p-5">
          {rendering && (
            <div className="mb-3 flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="animate-spin" size={16} />
              Rendering page...
            </div>
          )}

          <div
            className="relative mx-auto w-full max-w-[900px] bg-white shadow-md"
            style={{ lineHeight: 0 }}
          >
            <canvas ref={canvasRef} className="block h-auto w-full" />

            <div
              ref={overlayRef}
              className="absolute inset-0 touch-none"
              onPointerDown={startDraw}
              onPointerMove={movePointer}
              onPointerUp={endPointer}
              onPointerCancel={endPointer}
            >
              {rectangles.map((rect, index) => (
                <div
                  key={rect.id}
                  onPointerDown={(event) => startEdit(event, rect, "move")}
                  className={`absolute cursor-move border-2 ${
                    selectedId === rect.id
                      ? "border-amber-500 bg-amber-300/20"
                      : "border-red-500 bg-red-300/10"
                  }`}
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.width * 100}%`,
                    height: `${rect.height * 100}%`,
                    touchAction: "none",
                  }}
                >
                  <span className="absolute -left-px -top-6 rounded-t bg-red-600 px-2 py-1 text-[10px] font-semibold leading-none text-white">
                    {index + 1}
                  </span>

                  {selectedId === rect.id && (
                    <button
                      type="button"
                      aria-label="Resize clipping"
                      onPointerDown={(event) =>
                        startEdit(event, rect, "resize")
                      }
                      className="absolute -bottom-2 -right-2 size-4 cursor-nwse-resize rounded-sm border-2 border-white bg-amber-600 shadow"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <p className="mt-3 text-center text-xs text-slate-500">
            Draw on the page to add a rectangle. Select a rectangle to move,
            resize or delete it.
          </p>
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Clippings</h2>

              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                {rectangles.length}
              </span>
            </div>

            {rectangles.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No clippings yet. Draw a rectangle on the page.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {rectangles.map((rect, index) => (
                  <div
                    key={rect.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border p-2 ${
                      selectedId === rect.id
                        ? "border-amber-400 bg-amber-50"
                        : "border-slate-200"
                    }`}
                  >
                    <button
                      onClick={() => setSelectedId(rect.id)}
                      className="flex min-w-0 items-center gap-2 text-left text-sm text-slate-700"
                    >
                      <MousePointer2 size={15} />
                      <span>Clipping {index + 1}</span>
                    </button>

                    <button
                      onClick={() => deleteRectangle(rect.id)}
                      className="rounded-md p-1.5 text-red-600 hover:bg-red-50"
                      aria-label={`Delete clipping ${index + 1}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
              <Plus size={14} />
              Draw directly on the page to add more.
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold text-slate-900">Save page</h2>

            <p className="mt-1 text-xs leading-5 text-slate-500">
              Saves the clipping images and their positions. The original PDF
              remains unchanged. Saving with zero clippings clears this page's
              previous clippings.
            </p>

            {error && (
              <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">
                {error}
              </p>
            )}

            {message && (
              <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">
                {message}
              </p>
            )}

            <button
              onClick={() => void saveCurrentPage()}
              disabled={loading || rendering || !pageSize.width}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="animate-spin" size={17} />
              ) : (
                <Save size={17} />
              )}

              {loading ? "Saving..." : "Save Page & Clippings"}
            </button>
          </div>

          <div className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            <strong>Tip:</strong> Select a rectangle and drag it to move. Drag
            its amber corner to resize. Use the trash icon to remove it.
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <span className="text-sm text-slate-500">
          {savedPages.length} of {pageCount} pages have saved clippings.
        </span>

        <div className="flex gap-2">
          <button
            disabled={pageNumber <= 1 || loading}
            onClick={() => changePage(pageNumber - 1)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-40"
          >
            <ArrowLeft size={15} />
            Previous
          </button>

          <button
            disabled={pageNumber >= pageCount || loading}
            onClick={() => changePage(pageNumber + 1)}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            Next page
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
