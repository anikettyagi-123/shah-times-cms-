"use client";

import { useState } from "react";
import { Clapperboard, ExternalLink, ImagePlus, Loader2, Pencil, PlayCircle, RefreshCw, Trash2, UploadCloud, Video, X } from "lucide-react";

type MediaKind = "video" | "short";

type MediaItem = {
  id: string;
  kind: MediaKind;
  title: string;
  youtubeUrl: string;
  youtubeVideoId: string;
  thumbnailUrl: string;
  thumbnailSource: "youtube" | "upload";
  status: string;
  createdAt: string | null;
};

function extractYoutubeId(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let id = "";
    if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    else if (["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
      else {
        const parts = url.pathname.split("/").filter(Boolean);
        if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) id = parts[1] ?? "";
      }
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

export default function YoutubeMediaManager({ kind }: { kind: MediaKind }) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [title, setTitle] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savedOpen, setSavedOpen] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const videoId = extractYoutubeId(youtubeUrl);
  const autoThumbnail = videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : "";

  async function load(options: { append?: boolean } = {}) {
    const append = options.append === true;
    if (append && !nextCursor) return;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ kind });
      if (append && nextCursor) params.set("cursor", nextCursor);
      const response = await fetch(`/api/cms/media?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load media.");
      const nextItems = Array.isArray(result.items) ? result.items as MediaItem[] : [];
      setItems((current) => append ? [...current, ...nextItems.filter((item) => !current.some((existing) => existing.id === item.id))] : nextItems);
      setNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
      setHasMore(result.hasMore === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load media.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  async function toggleSaved() {
    if (savedOpen) {
      setSavedOpen(false);
      return;
    }
    setSavedOpen(true);
    if (items.length === 0) await load();
  }

  function resetForm() {
    setTitle("");
    setYoutubeUrl("");
    setThumbnail(null);
    setEditingId("");
    const input = document.getElementById(`media-thumbnail-${kind}`) as HTMLInputElement | null;
    if (input) input.value = "";
  }

  function startEdit(item: MediaItem) {
    setEditingId(item.id);
    setTitle(item.title);
    setYoutubeUrl(item.youtubeUrl);
    setThumbnail(null);
    setMessage("");
    setError("");
    const input = document.getElementById(`media-thumbnail-${kind}`) as HTMLInputElement | null;
    if (input) input.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    setMessage("");

    if (!title.trim() || !videoId) {
      setError("Enter a title and a valid YouTube video link.");
      return;
    }

    setSaving(true);
    try {
      const form = new FormData();
      form.append("kind", kind);
      form.append("title", title.trim());
      form.append("youtubeUrl", youtubeUrl.trim());
      if (editingId) form.append("id", editingId);
      if (thumbnail) form.append("thumbnail", thumbnail);

      const response = await fetch("/api/cms/media", {
        method: editingId ? "PATCH" : "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save media.");

      setMessage(result.message || "Saved successfully.");
      resetForm();
      if (savedOpen) await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save media.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: MediaItem) {
    if (!window.confirm(`Delete "${item.title}"? This removes it from the CMS list.`)) return;
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cms/media", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, kind }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete item.");
      setMessage(result.message || "Deleted.");
      if (editingId === item.id) resetForm();
      if (savedOpen) await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete item.");
    }
  }

  const Icon = kind === "video" ? Video : Clapperboard;
  const heading = kind === "video" ? "Videos" : "YouTube Shorts";

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">Media management</p>
          <h1 className="mt-1 flex items-center gap-3 text-3xl font-semibold text-slate-900"><Icon size={28} />{heading}</h1>
          <p className="mt-2 text-sm text-slate-500">Add a title and YouTube link. Shah Times automatically uses the YouTube thumbnail, or you can upload your own.</p>
        </div>
        <button onClick={() => savedOpen ? void load() : void toggleSaved()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> {savedOpen ? "Refresh saved list" : `View saved ${kind === "video" ? "videos" : "shorts"}`}
        </button>
      </div>

      <form onSubmit={save} className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800">Title <span className="text-red-500">*</span></label>
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required placeholder={kind === "video" ? "Enter video title" : "Enter Shorts title"} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800">YouTube link <span className="text-red-500">*</span></label>
            <input value={youtubeUrl} onChange={(event) => setYoutubeUrl(event.target.value)} type="url" required placeholder="https://www.youtube.com/watch?v=..." className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
            <p className="mt-1 text-xs text-slate-500">YouTube links only. The thumbnail is taken from YouTube automatically.</p>
          </div>
          <div>
            <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800"><ImagePlus size={16} /> Optional thumbnail image</label>
            <input id={`media-thumbnail-${kind}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setThumbnail(event.target.files?.[0] ?? null)} className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            <p className="mt-1 text-xs text-slate-500">JPG, PNG or WEBP · Maximum 4 MB. Uploading one replaces the YouTube thumbnail.</p>
            {thumbnail && <p className="mt-2 text-xs text-emerald-700">{thumbnail.name} selected</p>}
          </div>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {message && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60">
              {saving ? <Loader2 className="animate-spin" size={17} /> : <UploadCloud size={17} />}
              {saving ? "Saving..." : editingId ? "Update media" : kind === "video" ? "Add video" : "Add short"}
            </button>
            {editingId && <button type="button" onClick={resetForm} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700"><X size={16} />Cancel edit</button>}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Thumbnail preview</p>
          {thumbnail ? (
            <div className="flex aspect-video items-center justify-center rounded-lg bg-white text-sm text-slate-500">Selected image: {thumbnail.name}</div>
          ) : autoThumbnail ? (
            <img src={autoThumbnail} alt="YouTube thumbnail preview" className="aspect-video w-full rounded-lg bg-slate-200 object-cover" />
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center gap-2 rounded-lg bg-slate-100 text-slate-400"><PlayCircle size={30} /><span className="text-xs">Paste a YouTube link to preview</span></div>
          )}
          {videoId && <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-amber-800">Open YouTube link <ExternalLink size={13} /></a>}
        </div>
      </form>

      {savedOpen && <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Saved {heading}</h2>
          <span className="text-sm text-slate-500">{items.length} loaded</span>
        </div>
        {loading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} />Loading...</div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
            <Icon size={32} className="mx-auto text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">No {heading.toLowerCase()} added yet</p>
            <p className="mt-1 text-sm text-slate-500">Add your first item using the form above.</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => (
              <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="aspect-video bg-slate-100">
                  {item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="p-4">
                  <h3 className="line-clamp-2 font-semibold text-slate-900">{item.title}</h3>
                  <span className="mt-2 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Available for website integration</span>
                  <div className="mt-4 flex items-center gap-2">
                    <button onClick={() => startEdit(item)} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={15} />Edit</button>
                    <a href={item.youtubeUrl} target="_blank" rel="noreferrer" aria-label="Open YouTube" className="rounded-lg border border-slate-300 p-2 text-slate-600 hover:bg-slate-50"><ExternalLink size={16} /></a>
                    <button onClick={() => void remove(item)} aria-label="Delete media" className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
        {hasMore && (
          <div className="flex justify-center pt-4">
            <button type="button" onClick={() => void load({ append: true })} disabled={loadingMore} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
              {loadingMore && <Loader2 className="animate-spin" size={16} />}
              {loadingMore ? "Loading..." : "Load 10 more"}
            </button>
          </div>
        )}
      </div>}
    </section>
  );
}
