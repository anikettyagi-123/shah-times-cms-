"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, Eye, EyeOff, Loader2, Radio, RefreshCw, Send, Trash2 } from "lucide-react";

type LiveItem = { id: string; text: string; active: boolean; createdAt: string | null };

export default function LiveNewsManager() {
  const [text, setText] = useState("");
  const [items, setItems] = useState<LiveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  async function load(options: { append?: boolean } = {}) {
    const append = options.append === true;
    if (append && !nextCursor) return;
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (append && nextCursor) params.set("cursor", nextCursor);
      const response = await fetch(`/api/cms/live-news${params.size ? `?${params.toString()}` : ""}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load live news.");
      const next = Array.isArray(result.items) ? result.items as LiveItem[] : [];
      setItems((current) => append ? [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))] : next);
      setNextCursor(typeof result.nextCursor === "string" ? result.nextCursor : null);
      setHasMore(result.hasMore === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load live news.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  async function publish(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cms/live-news", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to publish update.");
      setText("");
      setMessage(result.message || "Live update published.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to publish update.");
    } finally {
      setSaving(false);
    }
  }

  async function setActive(item: LiveItem, active: boolean) {
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cms/live-news", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, active }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to update this item.");
      setMessage(result.message || "Live update changed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this item.");
    }
  }

  async function remove(item: LiveItem) {
    if (!window.confirm("Delete this live update permanently?")) return;
    setError("");
    try {
      const response = await fetch("/api/cms/live-news", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete update.");
      setMessage(result.message || "Update deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete update.");
    }
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">Website management</p>
          <h1 className="mt-1 flex items-center gap-3 text-3xl font-semibold text-slate-900"><Radio size={28} />Live News</h1>
          <p className="mt-2 text-sm text-slate-500">Write a short update and publish it immediately. Active updates can later appear in the website ticker.</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"><RefreshCw size={16} className={loading ? "animate-spin" : ""} />Refresh</button>
      </div>

      <form onSubmit={publish} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="mb-2 block text-sm font-semibold text-slate-800">Live update text <span className="text-red-500">*</span></label>
        <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={500} rows={4} required placeholder="उदाहरण: शहर में आज शाम तक यातायात मार्ग में बदलाव रहेगा..." className="w-full resize-y rounded-xl border border-slate-300 px-4 py-3 text-sm leading-6 outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-400">{text.length}/500 characters</span>
          <button type="submit" disabled={saving || !text.trim()} className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-5 py-3 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">
            {saving ? <Loader2 className="animate-spin" size={17} /> : <Send size={17} />} {saving ? "Publishing..." : "Publish now"}
          </button>
        </div>
      </form>

      {error && <div className="flex items-center gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={17} />{error}</div>}
      {message && <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700"><CheckCircle2 size={17} />{message}</div>}

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Recent live updates</h2>
          <span className="text-sm text-slate-500">{items.filter((item) => item.active).length} active</span>
        </div>
        {loading ? (
          <div className="flex justify-center rounded-2xl border border-slate-200 bg-white py-12"><Loader2 className="animate-spin text-slate-400" /></div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
            <Radio size={32} className="mx-auto text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">No live updates yet</p>
            <p className="mt-1 text-sm text-slate-500">Publish the first update using the text box above.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <article key={item.id} className={`rounded-2xl border bg-white p-4 ${item.active ? "border-red-200" : "border-slate-200 opacity-75"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${item.active ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500"}`}>
                    <span className={`size-1.5 rounded-full ${item.active ? "bg-red-600" : "bg-slate-400"}`} />{item.active ? "LIVE · Active" : "Hidden"}
                  </span>
                  {item.createdAt && <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Clock3 size={13} />{new Date(item.createdAt).toLocaleString("en-IN")}</span>}
                </div>
                <p className="mt-3 whitespace-pre-wrap text-base leading-7 text-slate-800">{item.text}</p>
                <div className="mt-4 flex justify-end gap-2">
                  <button onClick={() => void setActive(item, !item.active)} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    {item.active ? <EyeOff size={15} /> : <Eye size={15} />}{item.active ? "Hide" : "Show"}
                  </button>
                  <button onClick={() => void remove(item)} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50"><Trash2 size={15} />Delete</button>
                </div>
              </article>
            ))}
          </div>
        )}
        {!loading && hasMore && (
          <div className="flex justify-center pt-4">
            <button type="button" onClick={() => void load({ append: true })} disabled={loadingMore} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 disabled:opacity-60">
              {loadingMore && <Loader2 className="animate-spin" size={16} />}
              {loadingMore ? "Loading..." : "Load 10 more"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
