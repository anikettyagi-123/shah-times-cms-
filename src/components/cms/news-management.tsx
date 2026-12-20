"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Edit3,
  Eye,
  Loader2,
  Newspaper,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Save,
  Trash2,
} from "lucide-react";

export type ManagedNews = {
  id: string;
  title: string;
  titleHtml?: string;
  slug: string;
  category: string;
  categoryId: string;
  summary: string;
  summaryHtml?: string;
  content: string;
  contentHtml: string;
  tags: string[];
  tagIds: string[];
  imageUrl: string;
  imagePath: string;
  seo: Record<string, string>;
  reporterProfile: {
    uid?: string;
    name?: string;
    designation?: string;
    bio?: string;
  } | null;
  reporterName?: string;
  location?: string;
  viewCount: number;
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

function displayReporter(item: ManagedNews) {
  return item.reporterName || item.reporterProfile?.name || item.authorName || "—";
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
  const [savingViewCountId, setSavingViewCountId] = useState("");
  const [viewCountDrafts, setViewCountDrafts] = useState<Record<string, string>>({});
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editingLoadId, setEditingLoadId] = useState("");

  async function load(options: { append?: boolean; query?: string } = {}) {
    const append = options.append === true;
    const query = (options.query ?? search).trim();
    if (append && !nextCursor) return;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ scope });
      if (query) params.set("q", query);
      if (append && nextCursor) params.set("cursor", nextCursor);
      const response = await fetch(`/api/cms/news?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load articles.");

      const nextItems: ManagedNews[] = Array.isArray(result.items)
        ? result.items.map((item: ManagedNews) => ({
            ...item,
            viewCount: Number.isSafeInteger(item.viewCount) && item.viewCount >= 0 ? item.viewCount : 0,
          }))
        : [];

      setItems((current) => append ? [...current, ...nextItems.filter((item) => !current.some((existing) => existing.id === item.id))] : nextItems);
      setViewCountDrafts((current) => ({
        ...(append ? current : {}),
        ...Object.fromEntries(nextItems.map((item) => [item.id, String(item.viewCount)])),
      }));
      setNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
      setHasMore(result.hasMore === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load articles.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load({ append: false, query: search }); }, search.trim() ? 250 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, search]);

  async function loadFullArticle(item: ManagedNews) {
    setEditingLoadId(item.id);
    setError("");
    try {
      const response = await fetch(`/api/cms/news?id=${encodeURIComponent(item.id)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.item) throw new Error(result.error || "Unable to open this article.");
      onEdit(result.item as ManagedNews);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open this article.");
    } finally {
      setEditingLoadId("");
    }
  }

  const filtered = items;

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

  async function saveViewCount(item: ManagedNews) {
    const rawValue = viewCountDrafts[item.id] ?? String(item.viewCount ?? 0);
    if (!/^\d+$/.test(rawValue)) {
      setError("View count must be a non-negative whole number.");
      return;
    }

    const viewCount = Number(rawValue);
    if (!Number.isSafeInteger(viewCount) || viewCount > 2_147_483_647) {
      setError("View count must be between 0 and 2,147,483,647.");
      return;
    }

    setSavingViewCountId(item.id);
    setError("");
    try {
      const response = await fetch("/api/cms/news", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, viewCount }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update the view count.");

      setItems((current) =>
        current.map((news) => news.id === item.id ? { ...news, viewCount } : news)
      );
      setViewCountDrafts((current) => ({ ...current, [item.id]: String(viewCount) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update the view count.");
    } finally {
      setSavingViewCountId("");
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
          <p className="mt-2 text-sm text-slate-500">Review every article, edit its content, manage website view counts, publish drafts or delete records from Firebase.</p>
        </div>
        <button onClick={() => void load({ append: false })} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <Search size={18} className="text-slate-400" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search headline, category, reporter, location..." className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        <span className="text-xs text-slate-400">{filtered.length} loaded</span>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500"><Loader2 className="animate-spin" size={18} />Loading news...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <Newspaper className="mx-auto text-slate-300" size={32} />
          <h2 className="mt-3 font-semibold text-slate-800">No articles found</h2>
          <p className="mt-1 text-sm text-slate-500">Try another search or add a news article.</p>
          {hasMore && (
            <button
              type="button"
              onClick={() => void load({ append: true })}
              disabled={loadingMore}
              className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {loadingMore && <Loader2 className="animate-spin" size={16} />}
              {loadingMore ? "Loading..." : "Load 10 more"}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const published = isPublished(item.status);
            const busy = busyId === item.id;
            const savingViews = savingViewCountId === item.id;
            const viewCountValue = viewCountDrafts[item.id] ?? String(item.viewCount ?? 0);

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
                    <span>Reporter: {displayReporter(item)}</span>
                    {item.location && <span>Location: {item.location}</span>}
                    {item.createdAt && <span className="inline-flex items-center gap-1"><CalendarDays size={13} />{new Date(item.createdAt).toLocaleDateString("en-IN")}</span>}
                  </div>

                  <div className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <div className="min-w-0 flex-1 sm:max-w-56">
                      <label htmlFor={`view-count-${item.id}`} className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                        <Eye size={14} /> Website view count
                      </label>
                      <div className="flex w-full items-stretch gap-1">
                        <input
                          id={`view-count-${item.id}`}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          autoComplete="off"
                          spellCheck={false}
                          maxLength={10}
                          value={viewCountValue}
                          onChange={(event) => {
                            // Keep this as a text input so keyboard entry, selection,
                            // copy and paste work consistently across browsers.
                            const digitsOnly = event.target.value.replace(/[^0-9]/g, "");
                            setViewCountDrafts((current) => ({
                              ...current,
                              [item.id]: digitsOnly,
                            }));
                          }}
                          onKeyDown={(event) => {
                            // Arrow keys provide the same step controls as a number spinner.
                            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                            event.preventDefault();
                            const currentValue = Number(viewCountDrafts[item.id] ?? item.viewCount ?? 0);
                            const nextValue = event.key === "ArrowUp"
                              ? Math.min(2_147_483_647, currentValue + 1)
                              : Math.max(0, currentValue - 1);
                            setViewCountDrafts((current) => ({
                              ...current,
                              [item.id]: String(nextValue),
                            }));
                          }}
                          disabled={busy || savingViews}
                          aria-label={`Website view count for ${item.title}`}
                          className="min-w-0 flex-1 select-text rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-100"
                        />
                        <div className="flex shrink-0 flex-col gap-1">
                          <button
                            type="button"
                            aria-label={`Increase view count for ${item.title}`}
                            title="Increase by 1"
                            disabled={busy || savingViews || Number(viewCountValue || 0) >= 2_147_483_647}
                            onClick={() => setViewCountDrafts((current) => ({
                              ...current,
                              [item.id]: String(Math.min(2_147_483_647, Number(current[item.id] ?? item.viewCount ?? 0) + 1)),
                            }))}
                            className="flex min-h-5 min-w-8 items-center justify-center rounded-md border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            aria-label={`Decrease view count for ${item.title}`}
                            title="Decrease by 1"
                            disabled={busy || savingViews || Number(viewCountValue || 0) <= 0}
                            onClick={() => setViewCountDrafts((current) => ({
                              ...current,
                              [item.id]: String(Math.max(0, Number(current[item.id] ?? item.viewCount ?? 0) - 1)),
                            }))}
                            className="flex min-h-5 min-w-8 items-center justify-center rounded-md border border-slate-300 bg-white px-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            −
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void saveViewCount(item)}
                      disabled={busy || savingViews || viewCountValue === String(item.viewCount ?? 0)}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingViews ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}
                      {savingViews ? "Saving..." : "Save views"}
                    </button>
                    <span className="w-full text-[11px] text-slate-400">This value is saved in Firebase and can be displayed on the website.</span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:max-w-52 sm:justify-end">
                  <button onClick={() => void loadFullArticle(item)} disabled={busy || savingViews || editingLoadId === item.id} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50">
                    {editingLoadId === item.id ? <Loader2 className="animate-spin" size={15} /> : <Edit3 size={15} />} Edit
                  </button>
                  {published ? (
                    <button onClick={() => void changeStatus(item, "draft")} disabled={busy || savingViews} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">
                      <RotateCcw size={15} /> Draft
                    </button>
                  ) : (
                    <button onClick={() => void changeStatus(item, "published")} disabled={busy || savingViews} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-800 disabled:opacity-50">
                      <Send size={15} /> Publish
                    </button>
                  )}
                  <button onClick={() => void deleteNews(item)} disabled={busy || savingViews} aria-label={`Delete ${item.title}`} title="Delete from Firebase" className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                    {busy ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />} Delete
                  </button>
                </div>
              </article>
            );
          })}
          {hasMore && (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={() => void load({ append: true })}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="animate-spin" size={16} />}
                {loadingMore ? "Loading..." : "Load 10 more"}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
