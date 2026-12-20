"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "./ui";
import { formatUsd } from "@/lib/models";
import { reloadFromServer } from "@/lib/sync";
import { useWorkspace } from "@/store/workspace";

/**
 * Réglages → Sécurité et sauvegardes serveur.
 * Tout ce qui est affiché vient du serveur (aucune valeur supposée) ; chaque bouton fait une vraie action.
 */

interface ControlState {
  halt: { on: boolean; at?: number };
  spend: { today: number; month: number };
  caps: { daily: number; monthly: number };
  shared: boolean;
}

interface AuditEvent {
  at: number;
  type: string;
  detail: string;
  ip?: string;
}

interface BackupInfo {
  id: string;
  at: number;
  reason: string;
  bytes: number;
  encrypted: boolean;
  counts: { channels: number; messages: number; memories: number; docs: number; tasks: number };
}

const AUDIT_LABELS: Record<string, string> = {
  "login.ok": "Connexion",
  "login.fail": "Mot de passe incorrect",
  "login.locked": "Connexion bloquée",
  logout: "Déconnexion",
  "halt.on": "Arrêt d'urgence",
  "halt.off": "Reprise du travail",
  "phone.on": "Standard réactivé",
  "phone.off": "Standard coupé",
  "phone.transfer": "Appel repris par un humain",
  "phone.hangup": "Appel raccroché",
  "phone.rejected": "Appel non décroché",
  "phone.delete": "Appel effacé",
  "webhook.invalid": "Webhook refusé",
  "budget.blocked": "Plafond atteint",
  "backup.create": "Sauvegarde manuelle",
  "backup.restore": "Restauration",
  "backup.auto": "Sauvegarde automatique",
  "workspace.rejected": "Données refusées",
  "request.blocked": "Requête bloquée",
};

const fmtDate = (t: number) => new Date(t).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
const fmtSize = (b: number) => (b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1000))} Ko`);

function Pill({ tone, children }: { tone: "ok" | "warn" | "bad"; children: React.ReactNode }) {
  const cls = { ok: "bg-emerald-100 text-emerald-800", warn: "bg-amber-100 text-amber-800", bad: "bg-red-100 text-red-800" }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}

function Meter({ used, cap }: { used: number; cap: number }) {
  if (!cap) return <span className="text-xs text-slate-500">pas de plafond</span>;
  const pct = Math.min(100, (used / cap) * 100);
  const color = pct >= 100 ? "bg-red-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs tabular-nums text-slate-600">
        {formatUsd(used)} / {formatUsd(cap)}
      </span>
    </div>
  );
}

export function SecurityCard() {
  const status = useWorkspace((s) => s.status);
  const [control, setControl] = useState<ControlState | null>(null);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [c, a] = await Promise.all([fetch("/api/control", { cache: "no-store" }), fetch("/api/audit?limit=50", { cache: "no-store" })]);
      if (!c.ok || !a.ok) throw new Error();
      setControl((await c.json()) as ControlState);
      setEvents(((await a.json()) as { events: AuditEvent[] }).events);
    } catch {
      setError("Impossible de lire l'état de sécurité du serveur.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sec = status?.security;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <dt>Mot de passe de l&apos;espace</dt>
          <dd>{status?.auth ? <Pill tone="ok">défini</Pill> : <Pill tone="bad">absent</Pill>}</dd>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <dt>Signature des sessions</dt>
          <dd>
            {sec?.sessionSecret === "ok" ? <Pill tone="ok">SESSION_SECRET solide</Pill> : sec?.sessionSecret === "dev" ? <Pill tone="warn">secret de développement</Pill> : <Pill tone="bad">SESSION_SECRET manquant</Pill>}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <dt>Chiffrement des sauvegardes</dt>
          <dd>
            {sec?.encryption === "ok" ? <Pill tone="ok">ENCRYPTION_KEY active</Pill> : sec?.encryption === "invalid" ? <Pill tone="bad">clé invalide</Pill> : <Pill tone="warn">non chiffré</Pill>}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <dt>Compteurs et journal</dt>
          <dd>{sec?.sharedKv ? <Pill tone="ok">partagés (Redis)</Pill> : <Pill tone="warn">mémoire du serveur seulement</Pill>}</dd>
        </div>
      </dl>

      {control && (
        <div className="space-y-2 rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-semibold">Plafonds de sécurité du serveur</p>
          <p className="text-xs text-slate-500">
            Dernière barrière, valable même si l&apos;appli est contournée. Calculés avec les jetons réels (modèle sans prix connu : compté au prix le plus élevé du fournisseur).
            Se changent avec SERVER_DAILY_CAP_USD et SERVER_MONTHLY_CAP_USD.
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="w-24 text-slate-600">Aujourd&apos;hui (UTC)</span>
              <Meter used={control.spend.today} cap={control.caps.daily} />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-24 text-slate-600">Ce mois</span>
              <Meter used={control.spend.month} cap={control.caps.monthly} />
            </div>
          </div>
          <p className="text-sm">
            Arrêt d&apos;urgence sur le serveur :{" "}
            {control.halt.on ? <Pill tone="bad">enclenché{control.halt.at ? ` le ${fmtDate(control.halt.at)}` : ""}</Pill> : <Pill tone="ok">non</Pill>}
          </p>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold">Journal d&apos;audit (50 derniers)</p>
          <Button variant="ghost" onClick={() => void load()}>
            ↻ Actualiser
          </Button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {events && events.length === 0 && <p className="text-sm text-slate-500">Aucun événement pour l&apos;instant.</p>}
        {events && events.length > 0 && (
          <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-1.5 font-semibold">Quand</th>
                  <th className="px-2 py-1.5 font-semibold">Événement</th>
                  <th className="px-2 py-1.5 font-semibold">Détail</th>
                  <th className="px-2 py-1.5 font-semibold">Adresse</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={`${e.at}-${i}`} className="border-t border-slate-100 align-top">
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums">{fmtDate(e.at)}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 font-medium">{AUDIT_LABELS[e.type] ?? e.type}</td>
                    <td className="px-2 py-1.5 text-slate-600">{e.detail}</td>
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-slate-500">{e.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {control && !control.shared && (
          <p className="text-xs text-slate-500">Sans Upstash Redis, le journal et les compteurs sont gardés en mémoire du serveur et repartent à zéro à son redémarrage.</p>
        )}
      </div>
    </div>
  );
}

export function ServerBackups() {
  const storage = useWorkspace((s) => s.status?.storage);
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/backups", { cache: "no-store" });
      const body = (await res.json()) as { enabled: boolean; backups: BackupInfo[] };
      setBackups(body.enabled ? body.backups : []);
    } catch {
      setMessage({ tone: "bad", text: "Impossible de lire la liste des sauvegardes." });
    }
  }, []);

  useEffect(() => {
    if (storage) void load();
  }, [storage, load]);

  if (!storage) {
    return (
      <p className="text-sm text-slate-500">
        Les sauvegardes automatiques sur le serveur demandent Upstash Redis (Vercel → Storage). En attendant, utilise « Exporter tout l&apos;espace » régulièrement.
      </p>
    );
  }

  async function post(payload: object, label: string) {
    setBusy(label);
    setMessage(null);
    try {
      const res = await fetch("/api/backups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `Erreur ${res.status}`);
      return true;
    } catch (err) {
      setMessage({ tone: "bad", text: (err as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function createNow() {
    if (await post({ action: "create" }, "create")) {
      setMessage({ tone: "ok", text: "Sauvegarde créée." });
      await load();
    }
  }

  async function restore(b: BackupInfo) {
    if (!confirm(`Restaurer la sauvegarde du ${fmtDate(b.at)} ? L'état actuel sera d'abord sauvegardé, puis remplacé sur tous tes appareils.`)) return;
    if (await post({ action: "restore", id: b.id }, b.id)) {
      const reloaded = await reloadFromServer();
      setMessage({ tone: reloaded ? "ok" : "bad", text: reloaded ? "Sauvegarde restaurée. L'état précédent est gardé dans la liste." : "Restaurée sur le serveur, mais ce navigateur n'a pas pu recharger : actualise la page." });
      await load();
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Automatiques toutes les 6 h pendant que tu travailles, et juste avant un changement qui ferait disparaître beaucoup de données. Les 40 dernières sont gardées.</p>
        <Button variant="soft" disabled={busy !== null} onClick={() => void createNow()}>
          {busy === "create" ? "Sauvegarde…" : "💾 Sauvegarder maintenant"}
        </Button>
      </div>
      {message && <p className={`text-sm ${message.tone === "ok" ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
      {backups && backups.length === 0 && <p className="text-sm text-slate-500">Aucune sauvegarde serveur pour l&apos;instant.</p>}
      {backups && backups.length > 0 && (
        <ul className="max-h-72 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
          {backups.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium tabular-nums">
                  {fmtDate(b.at)} <span className="font-normal text-slate-500">· {b.reason}</span>
                </p>
                <p className="text-xs text-slate-500">
                  {b.counts.messages} messages, {b.counts.memories} souvenirs, {b.counts.docs} documents, {b.counts.tasks} tâches · {fmtSize(b.bytes)}
                  {b.encrypted ? " · 🔒 chiffrée" : ""}
                </p>
              </div>
              <div className="flex gap-1">
                <a className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-100" href={`/api/backups?id=${encodeURIComponent(b.id)}`}>
                  ⬇ Télécharger
                </a>
                <Button variant="ghost" disabled={busy !== null} onClick={() => void restore(b)}>
                  {busy === b.id ? "Restauration…" : "Restaurer"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
