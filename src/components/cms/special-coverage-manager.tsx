"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, CheckCircle2, ImagePlus, Loader2, Plus, RefreshCw, Save, Search, Star, Trash2, UploadCloud } from "lucide-react";

type NewsOption = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  imageUrl: string;
  status: string;
  category: string;
  createdAt: string | null;
};

type Coverage = {
  id: string;
  title: string;
  coverImageUrl: string;
  newsIds: string[];
  active: boolean;
  createdAt: string | null;
};

export default function SpecialCoverageManager() {
  const [coverages, setCoverages] = useState<Coverage[]>([]);
  const [news, setNews] = useState<NewsOption[]>([]);
  const [newsLoaded, setNewsLoaded] = useState(false);
  const [title, setTitle] = useState("");
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [expandedId, setExpandedId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [coverageCursor, setCoverageCursor] = useState<string | null>(null);
  const [coverageHasMore, setCoverageHasMore] = useState(false);
  const [newsCursor, setNewsCursor] = useState<string | null>(null);
  const [newsHasMore, setNewsHasMore] = useState(false);
  const [loadingMoreCoverage, setLoadingMoreCoverage] = useState(false);
  const [loadingMoreNews, setLoadingMoreNews] = useState(false);
  const [searchingNews, setSearchingNews] = useState(false);
  const lastLoadedNewsQuery = useRef<string | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/cms/special-coverage?section=coverages", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load special coverage.");
      const nextCoverages = Array.isArray(result.coverages) ? result.coverages : [];
      setCoverages(nextCoverages);
      setCoverageCursor(typeof result.coverageNextCursor === "string" ? result.coverageNextCursor : null);
      setCoverageHasMore(result.coverageHasMore === true);
      setNewsCursor(typeof result.newsNextCursor === "string" ? result.newsNextCursor : null);
      setNewsHasMore(result.newsHasMore === true);
      setSelected((current) => {
        const next = { ...current };
        for (const item of nextCoverages as Coverage[]) {
          if (!next[item.id]) next[item.id] = item.newsIds ?? [];
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load special coverage.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  async function loadMoreCoverages() {
    if (!coverageCursor || loadingMoreCoverage) return;
    setLoadingMoreCoverage(true);
    setError("");
    try {
      const params = new URLSearchParams({ section: "coverages", coverageCursor });
      const response = await fetch(`/api/cms/special-coverage?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load more coverage.");
      const next = Array.isArray(result.coverages) ? result.coverages as Coverage[] : [];
      setCoverages((current) => [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setCoverageCursor(typeof result.coverageNextCursor === "string" ? result.coverageNextCursor : null);
      setCoverageHasMore(result.coverageHasMore === true);
      setSelected((current) => {
        const nextSelected = { ...current };
        for (const item of next) if (!nextSelected[item.id]) nextSelected[item.id] = item.newsIds ?? [];
        return nextSelected;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load more coverage.");
    } finally {
      setLoadingMoreCoverage(false);
    }
  }

  async function loadNewsPage(queryText = "") {
    setSearchingNews(true);
    setError("");
    try {
      const params = new URLSearchParams({ section: "news" });
      if (queryText.trim()) params.set("q", queryText.trim());
      const response = await fetch(`/api/cms/special-coverage?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load news articles.");
      setNews(Array.isArray(result.news) ? result.news as NewsOption[] : []);
      setNewsCursor(typeof result.newsNextCursor === "string" ? result.newsNextCursor : null);
      setNewsHasMore(result.newsHasMore === true);
      lastLoadedNewsQuery.current = queryText.trim();
      setNewsLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load news articles.");
    } finally {
      setSearchingNews(false);
    }
  }

  async function toggleManageCoverage(coverageId: string) {
    if (expandedId === coverageId) {
      setExpandedId("");
      return;
    }
    setExpandedId(coverageId);
    if (!newsLoaded) await loadNewsPage(search);
  }

  async function loadMoreNews() {
    if (!newsCursor || loadingMoreNews) return;
    setLoadingMoreNews(true);
    setError("");
    try {
      const params = new URLSearchParams({ section: "news", newsCursor });
      if (search.trim()) params.set("q", search.trim());
      const response = await fetch(`/api/cms/special-coverage?${params.toString()}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load more news.");
      const next = Array.isArray(result.news) ? result.news as NewsOption[] : [];
      setNews((current) => [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))]);
      setNewsCursor(typeof result.newsNextCursor === "string" ? result.newsNextCursor : null);
      setNewsHasMore(result.newsHasMore === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load more news.");
    } finally {
      setLoadingMoreNews(false);
    }
  }

  useEffect(() => {
    if (!newsLoaded || lastLoadedNewsQuery.current === search.trim()) return;

    const timer = window.setTimeout(() => { void loadNewsPage(search); }, 250);
    return () => window.clearTimeout(timer);
    // loadNewsPage is intentionally omitted: this effect reruns only when
    // search text changes or the first saved-news page has loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, newsLoaded]);

  const filteredNews = news;

  async function createCoverage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!title.trim() || !coverImage) {
      setError("Enter a coverage title and choose a cover image.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.append("title", title.trim());
      form.append("coverImage", coverImage);
      const response = await fetch("/api/cms/special-coverage", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to create coverage.");
      setTitle("");
      setCoverImage(null);
      const input = document.getElementById("special-coverage-cover") as HTMLInputElement | null;
      if (input) input.value = "";
      setMessage(result.message || "Special coverage created.");
      await load();
      if (result.coverage?.id) {
        setExpandedId(result.coverage.id);
        if (!newsLoaded) await loadNewsPage(search);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create coverage.");
    } finally {
      setSaving(false);
    }
  }

  function toggleArticle(coverageId: string, newsId: string) {
    setSelected((current) => {
      const currentIds = current[coverageId] ?? [];
      const nextIds = currentIds.includes(newsId)
        ? currentIds.filter((id) => id !== newsId)
        : [...currentIds, newsId];
      return { ...current, [coverageId]: nextIds };
    });
  }

  async function saveArticles(item: Coverage) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cms/special-coverage", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, newsIds: selected[item.id] ?? [] }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save articles.");
      const savedIds = selected[item.id] ?? [];
      setCoverages((current) => current.map((coverage) => coverage.id === item.id ? { ...coverage, newsIds: savedIds } : coverage));
      setMessage(`${savedIds.length} article(s) added to "${item.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save articles.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteCoverage(item: Coverage) {
    if (!window.confirm(`Delete "${item.title}"? Its news articles will remain in the News collection.`)) return;
    setError("");
    try {
      const response = await fetch("/api/cms/special-coverage", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete coverage.");
      setCoverages((current) => current.filter((coverage) => coverage.id !== item.id));
      setSelected((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
      if (expandedId === item.id) setExpandedId("");
      setMessage(result.message || "Coverage deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete coverage.");
    }
  }

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">Website management</p>
          <h1 className="mt-1 flex items-center gap-3 text-3xl font-semibold text-slate-900"><Star size={28} />Special Coverage</h1>
          <p className="mt-2 text-sm text-slate-500">Create a featured coverage with one cover image, then attach as many news articles as needed.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"><RefreshCw size={16} className={loading ? "animate-spin" : ""} />Refresh</button>
      </div>

      <form onSubmit={createCoverage} className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4">
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-800">Special coverage title <span className="text-red-500">*</span></label>
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required placeholder="उदाहरण: मुजफ्फरनगर की बड़ी खबरें" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
          </div>
          <div>
            <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800"><ImagePlus size={16} />Cover image <span className="text-red-500">*</span></label>
            <input id="special-coverage-cover" type="file" accept="image/jpeg,image/png,image/webp" required onChange={(event) => setCoverImage(event.target.files?.[0] ?? null)} className="block w-full cursor-pointer rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" />
            <p className="mt-1 text-xs text-slate-500">JPG, PNG or WEBP · Maximum 4 MB.</p>
            {coverImage && <p className="mt-2 text-xs text-emerald-700">{coverImage.name} selected</p>}
          </div>
          <button type="submit" disabled={saving || !title.trim() || !coverImage} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
            {saving ? <Loader2 className="animate-spin" size={17} /> : <Plus size={17} />} Create special coverage
          </button>
        </div>
        <div className="flex min-h-40 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-slate-400">
          <UploadCloud size={28} />
          <span className="mt-2 text-sm font-medium text-slate-600">One main cover image</span>
          <span className="mt-1 text-xs">News articles are added separately after creation.</span>
        </div>
      </form>

      {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700"><CheckCircle2 size={17} />{message}</div>}

      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Existing coverage</h2>
          <span className="text-sm text-slate-500">{coverages.length} coverage items</span>
        </div>
        {loading ? (
          <div className="flex justify-center rounded-2xl border border-slate-200 bg-white py-14"><Loader2 className="animate-spin text-slate-400" /></div>
        ) : coverages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
            <Star size={32} className="mx-auto text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">No special coverage created</p>
            <p className="mt-1 text-sm text-slate-500">Create one above, then add news articles inside it.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {coverages.map((item) => {
              const open = expandedId === item.id;
              const selectedIds = selected[item.id] ?? item.newsIds;
              return (
                <article key={item.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                    <img src={item.coverImageUrl} alt="" className="h-28 w-full rounded-xl bg-slate-100 object-cover sm:w-44" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg font-semibold text-slate-900">{item.title}</h3>
                      <p className="mt-1 text-sm text-slate-500">{item.newsIds.length} news article(s) linked</p>
                      <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 size={13} />Saved in Firebase</span>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => void toggleManageCoverage(item.id)} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 sm:flex-none"><BookOpen size={15} />{open ? "Close articles" : "Manage articles"}</button>
                      <button onClick={() => void deleteCoverage(item)} aria-label="Delete coverage" className="rounded-lg border border-red-200 p-2.5 text-red-600 hover:bg-red-50"><Trash2 size={16} /></button>
                    </div>
                  </div>

                  {open && (
                    <div className="border-t border-slate-200 bg-slate-50 p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="font-semibold text-slate-900">Add news to this coverage</h4>
                          <p className="text-xs text-slate-500">Select multiple stories. The original news articles are not duplicated.</p>
                        </div>
                        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">{selectedIds.length} selected</span>
                      </div>
                      <div className="mb-3 flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2">
                        <Search size={16} className="text-slate-400" />
                        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search news articles..." className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
                      </div>
                      <div className="max-h-80 space-y-2 overflow-y-auto">
                        {searchingNews ? (
                          <div className="flex items-center justify-center gap-2 rounded-lg bg-white p-4 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" />Searching news...</div>
                        ) : filteredNews.length === 0 ? (
                          <p className="rounded-lg bg-white p-4 text-center text-sm text-slate-500">No news articles found.</p>
                        ) : filteredNews.map((article) => {
                          const checked = selectedIds.includes(article.id);
                          return (
                            <label key={article.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${checked ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
                              <input type="checkbox" checked={checked} onChange={() => toggleArticle(item.id, article.id)} className="mt-1 size-4 accent-amber-600" />
                              {article.imageUrl && <img src={article.imageUrl} alt="" className="h-14 w-20 shrink-0 rounded-md bg-slate-100 object-cover" />}
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-slate-800">{article.title}</span>
                                <span className="mt-1 block text-xs text-slate-500">{article.category || "No category"} · {article.status}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      {newsHasMore && (
                        <div className="mt-3 flex justify-center">
                          <button type="button" onClick={() => void loadMoreNews()} disabled={loadingMoreNews} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-60">
                            {loadingMoreNews && <Loader2 className="animate-spin" size={14} />}
                            {loadingMoreNews ? "Loading..." : "Load 10 more news"}
                          </button>
                        </div>
                      )}
                      <div className="mt-4 flex justify-end">
                        <button onClick={() => void saveArticles(item)} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
                          {saving ? <Loader2 className="animate-spin" size={17} /> : <Save size={17} />} Save selected articles
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {!loading && coverageHasMore && (
          <div className="mt-4 flex justify-center">
            <button type="button" onClick={() => void loadMoreCoverages()} disabled={loadingMoreCoverage} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
              {loadingMoreCoverage && <Loader2 className="animate-spin" size={16} />}
              {loadingMoreCoverage ? "Loading..." : "Load 10 more coverage"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
