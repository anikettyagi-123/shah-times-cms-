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
  Plus,
  Save,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import * as pdfjs from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";

type Mode = "upload" | "clipping";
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
  quality = 0.97
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create image."));
    }, type, quality);
  });
}

export default function EpaperManagement() {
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
  const [rectangles, setRectangles] = useState<Rect[]>([]);
  const [pageRectangles, setPageRectangles] = useState<Record<number, Rect[]>>({});
  const [savedPages, setSavedPages] = useState<number[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
  }, []);

  useEffect(() => {
    if (!pdfDocument || !canvasRef.current) return;

    let cancelled = false;
    const renderPage = async () => {
      setRendering(true);
      setError("");
      try {
        const page = await pdfDocument.getPage(pageNumber);
        // Render at high resolution so saved clipping crops stay readable when zoomed.
        const viewport = page.getViewport({ scale: 3 });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas is not supported by this browser.");

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.style.width = "100%";
        canvas.style.height = "auto";
        setPageSize({ width: canvas.width, height: canvas.height });

        await page.render({ canvas, canvasContext: context, viewport }).promise;
        if (!cancelled) {
          setSelectedId(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Unable to render PDF page.");
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDocument, pageNumber]);

  const updateRectangles = useCallback(
    (next: Rect[] | ((current: Rect[]) => Rect[])) => {
      setRectangles((current) =>
        typeof next === "function" ? next(current) : next
      );
    },
    [pageNumber]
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
    setRectangles([]);
    setPageRectangles({});
    setSavedPages([]);
    setMessage("");
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function chooseFile(selected: File | undefined) {
    setError("");
    setMessage("");
    if (!selected) return;
    if (selected.type !== "application/pdf" && !selected.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a PDF file.");
      return;
    }
    if (selected.size > MAX_PDF_SIZE) {
      setError("PDF must be smaller than 50 MB.");
      return;
    }
    setFile(selected);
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
    try {
      const form = new FormData();
      form.append("title", title.trim());
      form.append("mode", selectedMode);
      form.append("pdf", file);

      const response = await fetch("/api/cms/epapers", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to upload e-paper.");

      setEpaperId(result.epaper.id);
      setMode(selectedMode);
      setMessage("E-paper PDF uploaded successfully.");

      if (selectedMode === "clipping") {
        const data = new Uint8Array(await file.arrayBuffer());
        const task = pdfjs.getDocument({ data });
        const document = await task.promise;
        pdfRef.current = document;
        setPdfDocument(document);
        setPageCount(document.numPages);
        setPageNumber(1);
      } else {
        setMessage("E-paper uploaded and saved successfully.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  function pointerPosition(event: ReactPointerEvent<HTMLElement>) {
    const bounds = overlayRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }

  function startDraw(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || rendering) return;
    const point = pointerPosition(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    interactionRef.current = {
      type: "draw",
      pointerId: event.pointerId,
      startX: point.x,
      startY: point.y,
    };
    const id = makeId();
    setSelectedId(id);
    interactionRef.current.id = id;
    updateRectangles((current) => [
      ...current,
      { id, x: point.x, y: point.y, width: 0, height: 0 },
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
            x: Math.max(0, Math.min(1 - original.width, original.x + dx)),
            y: Math.max(0, Math.min(1 - original.height, original.y + dy)),
          };
        }
        return {
          ...rect,
          width: Math.max(0.01, Math.min(1 - original.x, original.width + dx)),
          height: Math.max(0.01, Math.min(1 - original.y, original.height + dy)),
        };
      })
    );
  }

  function endPointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (interactionRef.current?.pointerId !== event.pointerId) return;
    interactionRef.current = null;
    updateRectangles((current) => current.filter((rect) => rect.width > 0.008 && rect.height > 0.008));
  }

  function deleteRectangle(id: string) {
    updateRectangles((current) => current.filter((rect) => rect.id !== id));
    if (selectedId === id) setSelectedId(null);
  }

  async function saveCurrentPage() {
    if (!epaperId || !canvasRef.current) return;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const pageBlob = await blobFromCanvas(canvasRef.current);
      const form = new FormData();
      form.append("epaperId", epaperId);
      form.append("pageNumber", String(pageNumber));
      form.append("pageImage", pageBlob, `page-${pageNumber}.jpg`);

      const validRects = rectangles.filter((rect) => rect.width > 0.008 && rect.height > 0.008);
      form.append(
        "clippings",
        JSON.stringify(
          validRects.map(({ id, x, y, width, height }) => ({
            id,
            x,
            y,
            width,
            height,
          }))
        )
      );

      for (const rect of validRects) {
        const cropCanvas = document.createElement("canvas");
        cropCanvas.width = Math.max(1, Math.round(rect.width * canvasRef.current.width));
        cropCanvas.height = Math.max(1, Math.round(rect.height * canvasRef.current.height));
        const context = cropCanvas.getContext("2d");
        if (!context) throw new Error("Could not create clipping image.");
        context.drawImage(
          canvasRef.current,
          Math.round(rect.x * canvasRef.current.width),
          Math.round(rect.y * canvasRef.current.height),
          cropCanvas.width,
          cropCanvas.height,
          0,
          0,
          cropCanvas.width,
          cropCanvas.height
        );
        // PNG avoids JPEG ringing around small Hindi newspaper text.
        const blob = await blobFromCanvas(cropCanvas, "image/png");
        form.append(`clipping_${rect.id}`, blob, `${rect.id}.png`);
      }

      const response = await fetch("/api/cms/epapers/pages", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save page.");

      setSavedPages((current) => current.includes(pageNumber) ? current : [...current, pageNumber]);
      setMessage(`Page ${pageNumber} saved with ${validRects.length} clipping(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save page.");
    } finally {
      setLoading(false);
    }
  }

  function changePage(nextPage: number) {
    if (nextPage < 1 || nextPage > pageCount || nextPage === pageNumber) return;
    setPageRectangles((current) => ({ ...current, [pageNumber]: rectangles }));
    setRectangles(pageRectangles[nextPage] ?? []);
    setSelectedId(null);
    setPageNumber(nextPage);
  }

  if (!mode) {
    return (
      <section className="mx-auto w-full max-w-5xl space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">Media Management</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900">E-Paper</h1>
          <p className="mt-2 text-sm text-slate-500">Upload a newspaper PDF or create individual news clippings.</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <label className="mb-2 block text-sm font-semibold text-slate-700">E-Paper Title</label>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="e.g. Shah Times - 12 December 2026"
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition focus:border-amber-600 focus:ring-2 focus:ring-amber-100"
          />

          <div className="mt-5">
            <label className="mb-2 block text-sm font-semibold text-slate-700">Newspaper PDF</label>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => chooseFile(event.target.files?.[0])}
              className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white"
            />
            {file && <p className="mt-2 flex items-center gap-2 text-sm text-emerald-700"><FileText size={16} />{file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB</p>}
          </div>

          {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

          <div className="mt-7 grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void createEpaper("upload")}
              className="flex min-h-36 flex-col items-start rounded-2xl border border-slate-200 p-5 text-left transition hover:border-amber-500 hover:bg-amber-50/50 disabled:opacity-60"
            >
              <span className="mb-4 flex size-11 items-center justify-center rounded-xl bg-slate-900 text-white"><UploadCloud size={22} /></span>
              <strong className="text-base text-slate-900">Upload E-Paper</strong>
              <span className="mt-1 text-sm text-slate-500">Save the complete PDF directly.</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void createEpaper("clipping")}
              className="flex min-h-36 flex-col items-start rounded-2xl border border-slate-200 p-5 text-left transition hover:border-amber-500 hover:bg-amber-50/50 disabled:opacity-60"
            >
              <span className="mb-4 flex size-11 items-center justify-center rounded-xl bg-amber-600 text-white"><BookOpen size={22} /></span>
              <strong className="text-base text-slate-900">Do Clipping</strong>
              <span className="mt-1 text-sm text-slate-500">Open pages and select multiple news rectangles.</span>
            </button>
          </div>
          {loading && <p className="mt-5 flex items-center gap-2 text-sm text-slate-600"><Loader2 className="animate-spin" size={17} />Uploading PDF...</p>}
        </div>
      </section>
    );
  }

  if (mode === "upload") {
    return (
      <section className="mx-auto max-w-3xl rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><Check size={28} /></span>
        <h1 className="mt-4 text-2xl font-semibold text-slate-900">E-Paper uploaded</h1>
        <p className="mt-2 text-sm text-slate-500">{title} has been saved successfully.</p>
        <button onClick={reset} className="mt-6 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white">Upload another E-Paper</button>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">E-Paper Clipping</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">Draw rectangles around news items. Drag a rectangle to move it, or use its corner to resize.</p>
        </div>
        <button onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"><X size={16} />Close</button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <BookOpen size={18} /> Page {pageNumber} of {pageCount}
          {savedPages.includes(pageNumber) && <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-700">Saved</span>}
        </div>
        <div className="flex items-center gap-2">
          <button disabled={pageNumber <= 1 || loading} onClick={() => changePage(pageNumber - 1)} className="rounded-lg border border-slate-300 p-2 text-slate-700 disabled:opacity-40" aria-label="Previous page"><ArrowLeft size={18} /></button>
          <button disabled={pageNumber >= pageCount || loading} onClick={() => changePage(pageNumber + 1)} className="rounded-lg border border-slate-300 p-2 text-slate-700 disabled:opacity-40" aria-label="Next page"><ArrowRight size={18} /></button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-100 p-3 sm:p-5">
          {rendering && <div className="mb-3 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} />Rendering page...</div>}
          <div className="relative mx-auto w-full max-w-[900px] bg-white shadow-md" style={{ lineHeight: 0 }}>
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
                  className={`absolute cursor-move border-2 ${selectedId === rect.id ? "border-amber-500 bg-amber-300/20" : "border-red-500 bg-red-300/10"}`}
                  style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%`, touchAction: "none" }}
                >
                  <span className="absolute -left-px -top-6 rounded-t bg-red-600 px-2 py-1 text-[10px] font-semibold leading-none text-white">{index + 1}</span>
                  {selectedId === rect.id && (
                    <button
                      type="button"
                      aria-label="Resize clipping"
                      onPointerDown={(event) => startEdit(event, rect, "resize")}
                      className="absolute -bottom-2 -right-2 size-4 cursor-nwse-resize rounded-sm border-2 border-white bg-amber-600 shadow"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-slate-500">Click and drag on the page to draw a rectangle. Select a rectangle to move, resize or delete it.</p>
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">Clippings</h2>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{rectangles.length}</span>
            </div>
            {rectangles.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No clippings yet. Draw a rectangle on the page.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {rectangles.map((rect, index) => (
                  <div key={rect.id} className={`flex items-center justify-between gap-2 rounded-lg border p-2 ${selectedId === rect.id ? "border-amber-400 bg-amber-50" : "border-slate-200"}`}>
                    <button onClick={() => setSelectedId(rect.id)} className="flex min-w-0 items-center gap-2 text-left text-sm text-slate-700"><MousePointer2 size={15} /><span>Clipping {index + 1}</span></button>
                    <button onClick={() => deleteRectangle(rect.id)} className="rounded-md p-1.5 text-red-600 hover:bg-red-50" aria-label={`Delete clipping ${index + 1}`}><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500"><Plus size={14} />Draw directly on the page to add more.</div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold text-slate-900">Save page</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">Saves this page preview and every clipping currently shown. You can edit and save this page again.</p>
            {error && <p className="mt-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{error}</p>}
            {message && <p className="mt-3 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-700">{message}</p>}
            <button
              onClick={() => void saveCurrentPage()}
              disabled={loading || rendering || !pageSize.width}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <Loader2 className="animate-spin" size={17} /> : <Save size={17} />}
              {loading ? "Saving..." : "Save Page & Clippings"}
            </button>
          </div>

          <div className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            <strong>Tip:</strong> Select a rectangle and drag it to move. Drag its amber corner to resize. Use the trash icon to remove it.
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <span className="text-sm text-slate-500">{savedPages.length} of {pageCount} pages saved in this session</span>
        <div className="flex gap-2">
          <button disabled={pageNumber <= 1 || loading} onClick={() => changePage(pageNumber - 1)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:opacity-40"><ArrowLeft size={15} />Previous</button>
          <button disabled={pageNumber >= pageCount || loading} onClick={() => changePage(pageNumber + 1)} className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">Next page<ArrowRight size={15} /></button>
        </div>
      </div>
    </section>
  );
}
