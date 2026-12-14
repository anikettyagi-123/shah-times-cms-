"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, KeyRound, Loader2, Plus, ShieldCheck, UserPlus } from "lucide-react";

type AdminAccount = { uid: string; name: string; email: string; status: string };

export default function AdminAccountsManager() {
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/cms/admins", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load administrators.");
      setAdmins(Array.isArray(result.admins) ? result.admins : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load administrators.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  async function addAdmin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/cms/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to add administrator.");

      setName("");
      setEmail("");
      setPassword("");
      setMessage(result.message || "Administrator added.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add administrator.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">People & access</p>
        <h1 className="mt-1 flex items-center gap-3 text-3xl font-semibold text-slate-900"><ShieldCheck size={28} />Admin Accounts</h1>
        <p className="mt-2 text-sm text-slate-500">Add another trusted administrator who can sign in to the Shah Times CMS dashboard.</p>
      </div>

      <form onSubmit={addAdmin} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <UserPlus size={19} className="text-amber-700" />
          <h2 className="font-semibold text-slate-900">Add administrator</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Full name <span className="text-red-500">*</span></span>
            <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} placeholder="Administrator name" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Email address <span className="text-red-500">*</span></span>
            <input value={email} onChange={(event) => setEmail(event.target.value)} required type="email" placeholder="admin@example.com" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
          </label>
        </div>
        <label className="block">
          <span className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700"><KeyRound size={15} />Temporary password</span>
          <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" minLength={12} maxLength={128} autoComplete="new-password" placeholder="Required only if this person does not have a Firebase Auth account" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-600 focus:ring-2 focus:ring-amber-100" />
          <span className="mt-1 block text-xs text-slate-500">For a new account, use at least 12 characters. If this email already exists in Firebase Authentication and has no CMS role, leave this blank.</span>
        </label>

        {error && <div className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"><AlertCircle size={16} />{error}</div>}
        {message && <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700"><CheckCircle2 size={16} />{message}</div>}

        <button type="submit" disabled={saving || !name.trim() || !email.trim()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
          {saving ? <Loader2 size={17} className="animate-spin" /> : <Plus size={17} />} {saving ? "Adding..." : "Add admin"}
        </button>
      </form>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Administrators</h2>
          <span className="text-sm text-slate-500">{admins.length} accounts</span>
        </div>
        {loading ? <div className="flex justify-center py-8"><Loader2 className="animate-spin text-slate-400" /></div> : admins.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No administrator accounts found.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {admins.map((admin) => (
              <div key={admin.uid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <strong className="block text-sm text-slate-800">{admin.name || "Administrator"}</strong>
                  <span className="text-sm text-slate-500">{admin.email}</span>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${admin.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{admin.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
