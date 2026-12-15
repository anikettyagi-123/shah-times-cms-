"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Edit3,
  Loader2,
  Newspaper,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Trash2,
} from "lucide-react";

export type ManagedNews = {
  id: string;
  title: string;
  slug: string;
  category: string;
  categoryId: string;
  summary: string;
  content: string;
  contentHtml: string;
  tags: string[];
  tagIds: string[];
  imageUrl: string;
  imagePath: string;
  seo: Record<string, string>;
  reporterProfile: { uid?: string; name?: string; designation?: string; bio?: string } | null;
  authorUid: string;
  authorName: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
};

type Scope = "all" | "published" | "drafts";

const statusLabels: Record<string, string> = {
  draft: "Draft",
  pending_verification: "Pending verification",
  approved: "Published",
  published: "Published",
  live: "Published",
  rejected: "Rejected",
  submitted: "Submitted",
  pending: "Pending",
  pending_review: "Pending review",
};

function isPublished(status: string) {
  return status === "published" || status === "approved" || status === "live";
}

export default function NewsManagement({
  scope = "all",
  onEdit,
}: {
  scope?: Scope;
  onEdit: (item: ManagedNews) => void;
}) {
  const [items, setItems] = useState<ManagedNews[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/cms/news?scope=${scope}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load articles.");
      setItems(Array.isArray(result.items) ? result.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load articles.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Reload when the selected view changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return items;
    return items.filter((item) =>
      [item.title, item.summary, item.category, item.authorName, item.slug]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [items, search]);

  async function changeStatus(item: ManagedNews, status: "published" | "draft") {
    const action = status === "published" ? "publish" : "move back to drafts";
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} "${item.title}"?`)) return;
    setBusyId(item.id);
    setError("");
    try {
      const response = await fetch("/api/cms/news", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Unable to ${action} this article.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Unable to ${action} this article.`);
    } finally {
      setBusyId("");
    }
  }

  async function deleteNews(item: ManagedNews) {
    if (!window.confirm(`Permanently delete "${item.title}" from Firebase? Its featured image will also be deleted.`)) return;
    setBusyId(item.id);
    setError("");
    try {
      const response = await fetch("/api/cms/news", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete this article.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete this article.");
    } finally {
      setBusyId("");
    }
  }

  const heading = scope === "published" ? "Published News" : scope === "drafts" ? "Drafts" : "All News";

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">Editorial management</p>
          <h1 className="mt-1 text-3xl font-semibold text-slate-900">{heading}</h1>
          <p className="mt-2 text-sm text-slate-500">Review every article, edit its content, publish drafts or delete records from Firebase.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <Search size={18} className="text-slate-400" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search headline, category, reporter..." className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        <span className="text-xs text-slate-400">{filtered.length} articles</span>
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} />Loading news...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <Newspaper className="mx-auto text-slate-300" size={32} />
          <h2 className="mt-3 font-semibold text-slate-800">No articles found</h2>
          <p className="mt-1 text-sm text-slate-500">Try another search or add a news article.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const published = isPublished(item.status);
            const busy = busyId === item.id;
            return (
              <article key={item.id} className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row">
                <div className="h-28 w-full shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:w-40">
                  {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-slate-300"><Newspaper size={30} /></div>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{item.category || "Uncategorised"}</span>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${published ? "bg-emerald-50 text-emerald-700" : item.status === "pending_verification" ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{statusLabels[item.status] ?? item.status}</span>
                  </div>
                  <h2 className="mt-2 line-clamp-2 text-lg font-semibold text-slate-900">{item.title}</h2>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500">{item.summary}</p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span>Reporter: {item.reporterProfile?.name || item.authorName || "—"}</span>
                    {item.createdAt && <span className="inline-flex items-center gap-1"><CalendarDays size={13} />{new Date(item.createdAt).toLocaleDateString("en-IN")}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:max-w-52 sm:justify-end">
                  <button onClick={() => onEdit(item)} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50">
                    <Edit3 size={15} /> Edit
                  </button>
                  {published ? (
                    <button onClick={() => void changeStatus(item, "draft")} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">
                      <RotateCcw size={15} /> Draft
                    </button>
                  ) : (
                    <button onClick={() => void changeStatus(item, "published")} disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800 disabled:opacity-50">
                      <Send size={15} /> Publish
                    </button>
                  )}
                  <button onClick={() => void deleteNews(item)} disabled={busy} aria-label={`Delete ${item.title}`} title="Delete from Firebase" className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                    {busy ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />} Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
