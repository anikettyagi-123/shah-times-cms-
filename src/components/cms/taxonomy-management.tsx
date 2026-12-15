
"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  Plus,
  Search,
  Pencil,
  X,
  Check,
  RefreshCw,
  Tags,
  Folder,
  Power,
  AlertCircle,
} from "lucide-react";

export type TaxonomyType = "category" | "tag";

type TaxonomyItem = {
  id: string;
  name: string;
  active: boolean;
  isBuiltIn?: boolean;
};

type Props = {
  type: TaxonomyType;
};

type ApiResponse = {
  error?: string;
  message?: string;
  items?: unknown;
};

async function readResponse(response: Response): Promise<ApiResponse> {
  try {
    const data: unknown = await response.json();

    if (data && typeof data === "object") {
      return data as ApiResponse;
    }

    return {};
  } catch {
    return {};
  }
}

function normalizeItems(value: unknown): TaxonomyItem[] {
  if (!Array.isArray(value)) return [];

  return value.filter(
    (item): item is TaxonomyItem =>
      !!item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.active === "boolean"
  );
}

export default function TaxonomyManagement({ type }: Props) {
  const isCategory = type === "category";
  const title = isCategory ? "Categories" : "Tags";
  const singular = isCategory ? "category" : "tag";
  const Icon = isCategory ? Folder : Tags;

  const [items, setItems] = useState<TaxonomyItem[]>([]);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/cms/taxonomy?type=${type}`,
        { cache: "no-store" }
      );

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(
          data.error || `Unable to load ${title.toLowerCase()}.`
        );
      }

      setItems(normalizeItems(data.items));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading records."
      );
    } finally {
      setLoading(false);
    }
  }, [type, title]);

  useEffect(() => {
    // Load taxonomy records when the management section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadItems();
  }, [loadItems]);

  const filteredItems = items.filter((item) => {
    const matchesSearch = item.name
      .toLowerCase()
      .includes(search.trim().toLowerCase());

    return matchesSearch && (showInactive || item.active);
  });

  function resetForm() {
    setName("");
    setEditingId(null);
    setError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = name.trim();

    if (!trimmedName) {
      setError(`Please enter a ${singular} name.`);
      return;
    }

    if (trimmedName.length > 60) {
      setError("Name cannot exceed 60 characters.");
      return;
    }

    if (saving) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/cms/taxonomy", {
        method: editingId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          editingId
            ? { type, id: editingId, name: trimmedName }
            : { type, name: trimmedName }
        ),
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.error || "Unable to save.");
      }

      setSuccess(
        data.message ||
          `${singular.charAt(0).toUpperCase() + singular.slice(1)} saved successfully.`
      );

      resetForm();
      await loadItems();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setSaving(false);
    }
  }

  function startEditing(item: TaxonomyItem) {
    setEditingId(item.id);
    setName(item.name);
    setError("");
    setSuccess("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function toggleActive(item: TaxonomyItem) {
    if (updatingId || saving) return;

    setUpdatingId(item.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/cms/taxonomy", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type,
          id: item.id,
          active: !item.active,
        }),
      });

      const data = await readResponse(response);

      if (!response.ok) {
        throw new Error(data.error || "Unable to update status.");
      }

      setSuccess(
        data.message ||
          `${item.name} ${item.active ? "deactivated" : "activated"} successfully.`
      );

      await loadItems();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update status."
      );
    } finally {
      setUpdatingId(null);
    }
  }

  const activeCount = items.filter((item) => item.active).length;
  const inactiveCount = items.length - activeCount;

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">
            <Icon size={15} />
            Website Management
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
            {title}
          </h1>

          <p className="mt-1 text-sm text-stone-500">
            Manage the {title.toLowerCase()} used by your Shah Times news articles.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadItems()}
          disabled={loading || saving || !!updatingId}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
        >
          <RefreshCw
            size={16}
            className={loading ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={`Total ${title}`} value={items.length} />
        <StatCard label="Active" value={activeCount} />
        <StatCard label="Inactive" value={inactiveCount} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.7fr)]">
        <form
          onSubmit={handleSubmit}
          className="h-fit rounded-xl border border-stone-200 bg-white p-5 shadow-sm"
        >
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-800">
              {editingId ? <Pencil size={19} /> : <Plus size={20} />}
            </div>

            <div>
              <h2 className="font-semibold text-stone-900">
                {editingId ? `Edit ${singular}` : `Add New ${singular}`}
              </h2>

              <p className="text-xs text-stone-500">
                {editingId
                  ? "Update the existing name."
                  : `Create a new ${singular} for your articles.`}
              </p>
            </div>
          </div>

          <label
            htmlFor={`${type}-name`}
            className="mb-2 block text-sm font-medium text-stone-700"
          >
            {isCategory ? "Category Name" : "Tag Name"}
          </label>

          <input
            id={`${type}-name`}
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            placeholder={isCategory ? "e.g. राजनीति" : "e.g. शिक्षा"}
            disabled={saving}
            className="w-full rounded-lg border border-stone-300 px-3.5 py-3 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-amber-600 focus:ring-2 focus:ring-amber-100 disabled:bg-stone-50"
          />

          <div className="mt-1 text-right text-xs text-stone-400">
            {name.length}/60
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle size={17} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
            >
              <Check size={17} className="mt-0.5 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div className="mt-5 flex gap-2">
            <button
              type="submit"
              disabled={saving || !name.trim() || !!updatingId}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#681c28] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#50131d] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : editingId ? (
                <Check size={17} />
              ) : (
                <Plus size={17} />
              )}

              {saving
                ? "Saving..."
                : editingId
                  ? "Save Changes"
                  : `Create ${singular}`}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                disabled={saving}
                className="inline-flex items-center justify-center rounded-lg border border-stone-200 px-3 text-stone-600 hover:bg-stone-50 disabled:opacity-50"
                aria-label="Cancel editing"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </form>

        <div className="min-w-0 rounded-xl border border-stone-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-stone-100 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold text-stone-900">
                All {title}
              </h2>

              <p className="mt-1 text-xs text-stone-500">
                Manage existing {title.toLowerCase()}.
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs text-stone-600">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(event) => setShowInactive(event.target.checked)}
                className="h-4 w-4 accent-amber-700"
              />
              Show inactive
            </label>
          </div>

          <div className="border-b border-stone-100 p-4">
            <div className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2.5">
              <Search size={17} className="shrink-0 text-stone-400" />

              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={`Search ${title.toLowerCase()}...`}
                className="w-full bg-transparent text-sm text-stone-800 outline-none placeholder:text-stone-400"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-stone-500">
              <RefreshCw size={17} className="animate-spin" />
              Loading {title.toLowerCase()}...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex min-h-48 flex-col items-center justify-center px-5 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-500">
                <Icon size={22} />
              </div>

              <strong className="text-sm text-stone-800">
                {search
                  ? "No matching records"
                  : `No ${title.toLowerCase()} found`}
              </strong>

              <p className="mt-1 text-xs text-stone-500">
                {search
                  ? "Try a different search term."
                  : `Create your first ${singular} using the form.`}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {filteredItems.map((item, index) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-4 py-4 transition hover:bg-stone-50/70 sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-sm font-semibold text-stone-600">
                      {index + 1}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-stone-900">
                          {item.name}
                        </span>

                        {item.isBuiltIn && (
                          <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            DEFAULT
                          </span>
                        )}
                      </div>

                      <div className="mt-1">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            item.active
                              ? "bg-green-50 text-green-700"
                              : "bg-stone-100 text-stone-500"
                          }`}
                        >
                          {item.active ? "ACTIVE" : "INACTIVE"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startEditing(item)}
                      disabled={saving || !!updatingId}
                      className="rounded-lg p-2 text-stone-500 transition hover:bg-amber-50 hover:text-amber-800 disabled:opacity-40"
                      title={`Edit ${item.name}`}
                      aria-label={`Edit ${item.name}`}
                    >
                      <Pencil size={16} />
                    </button>

                    <button
                      type="button"
                      onClick={() => void toggleActive(item)}
                      disabled={!!updatingId || saving}
                      className={`rounded-lg p-2 transition disabled:cursor-not-allowed disabled:opacity-40 ${
                        item.active
                          ? "text-stone-500 hover:bg-red-50 hover:text-red-700"
                          : "text-green-700 hover:bg-green-50"
                      }`}
                      title={item.active ? "Deactivate" : "Activate"}
                      aria-label={item.active ? "Deactivate" : "Activate"}
                    >
                      {updatingId === item.id ? (
                        <RefreshCw size={16} className="animate-spin" />
                      ) : (
                        <Power size={16} />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-stone-100 px-5 py-3 text-xs text-stone-400">
            Showing {filteredItems.length} of {items.length} records
          </div>
        </div>
      </div>
    </section>
  );
}

function StatCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium text-stone-500">{label}</div>

      <div className="mt-2 text-2xl font-semibold tabular-nums text-stone-900">
        {value}
      </div>
    </div>
  );
}
