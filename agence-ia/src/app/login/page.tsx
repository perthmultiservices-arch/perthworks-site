"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

function LoginForm() {
  const params = useSearchParams();
  const setup = params.get("setup") === "1";
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      window.location.href = "/";
      return;
    }
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    setError(data?.error ?? "Connexion impossible.");
    setLoading(false);
  }

  return (
    <main className="flex min-h-full items-center justify-center bg-ink p-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-10 w-10" />
          <div>
            <h1 className="text-lg font-bold">Agence IA</h1>
            <p className="text-sm text-slate-500">Espace de travail privé</p>
          </div>
        </div>
        {setup ? (
          <div className="space-y-3 text-sm text-slate-700">
            <p className="font-semibold text-amber-700">L&apos;espace n&apos;est pas encore protégé.</p>
            <p>Pour éviter que n&apos;importe qui utilise tes clés d&apos;IA, l&apos;accès est bloqué tant qu&apos;aucun mot de passe n&apos;est défini.</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Sur vercel.com, ouvre le projet puis <b>Settings → Environment Variables</b>.</li>
              <li>
                Ajoute <code className="rounded bg-slate-100 px-1">WORKSPACE_PASSWORD</code> avec le mot de passe de ton choix.
              </li>
              <li>
                Ajoute aussi <code className="rounded bg-slate-100 px-1">SESSION_SECRET</code> (une longue phrase au hasard, <b>au moins 32 caractères</b> ; sans elle la connexion est refusée).
              </li>
              <li>
                Va dans <b>Deployments</b> et clique sur <b>Redeploy</b>.
              </li>
            </ol>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Mot de passe
              <input
                type="password"
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </label>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
              disabled={loading || !password}
              className="w-full rounded-lg bg-indigo-600 py-2 font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {loading ? "Vérification…" : "Entrer"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
