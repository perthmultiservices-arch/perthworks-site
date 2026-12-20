"use client";

import { useMemo, useState } from "react";
import { Avatar } from "./Avatar";
import { PageHeader, Pill } from "./ui";
import { dailySeries, spend, startOfMonth } from "@/lib/budget";
import { formatUsd, PROVIDERS } from "@/lib/models";
import { serves } from "@/lib/orchestrator";
import { brainState } from "@/lib/presence";
import { GROUP_ID, type Employee } from "@/lib/types";
import { useUi } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

const BAR = "#6366f1";

function Tile({ label, value, sub, children }: { label: string; value: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
      {children}
    </div>
  );
}

function Gauge({ used, cap }: { used: number; cap: number }) {
  if (!cap) return <p className="mt-2 text-xs text-slate-400">pas de plafond</p>;
  const pct = Math.min(100, (used / cap) * 100);
  const color = pct >= 100 ? "#dc2626" : pct >= 80 ? "#d97706" : "#16a34a";
  return (
    <div className="mt-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        {Math.round(pct)} % du plafond ({cap} $){pct >= 100 ? " — suspendu" : pct >= 80 ? " — alerte" : ""}
      </p>
    </div>
  );
}

/** Dépenses des 30 derniers jours : une seule série, barres fines, survol pour le détail. */
function SpendChart({ series }: { series: { day: number; cost: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...series.map((s) => s.cost), 0.01);
  const H = 120;
  return (
    <div className="relative">
      <div className="flex h-[140px] items-end gap-[2px] border-b border-slate-200 pt-5">
        {series.map((s, i) => {
          const h = s.cost > 0 ? Math.max(3, (s.cost / max) * H) : 0;
          return (
            <div
              key={s.day}
              className="relative flex h-full flex-1 items-end"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <div className="w-full rounded-t-[4px] transition-opacity" style={{ height: h, background: BAR, opacity: hover === null || hover === i ? 1 : 0.45 }} />
            </div>
          );
        })}
      </div>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-[11px] text-white shadow"
          style={{ left: `${((hover + 0.5) / series.length) * 100}%` }}
        >
          {new Date(series[hover].day).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} · {formatUsd(series[hover].cost)}
        </div>
      )}
      <div className="mt-1 flex justify-between text-[11px] text-slate-500">
        <span>{new Date(series[0].day).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
        <span>max {formatUsd(max === 0.01 ? 0 : max)} / jour</span>
        <span>aujourd&apos;hui</span>
      </div>
    </div>
  );
}

function RankBars({ rows }: { rows: { key: string; label: React.ReactNode; value: number }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 0.0001);
  if (!rows.length) return <p className="py-4 text-center text-sm text-slate-400">Aucune dépense ce mois-ci.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 tabular-nums text-slate-700">{formatUsd(r.value)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: BAR }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function DashboardView() {
  const usage = useWorkspace((s) => s.usage);
  const budgets = useWorkspace((s) => s.settings.budgets);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const employees = useWorkspace((s) => s.employees);
  const order = useWorkspace((s) => s.employeeOrder);
  const channels = useWorkspace((s) => s.channels);
  const tasks = useWorkspace((s) => s.tasks);
  const memories = useWorkspace((s) => s.memories);
  const status = useWorkspace((s) => s.status);
  const { openChannel, go } = useUi();
  const [showTable, setShowTable] = useState(false);

  const s = useMemo(() => spend(usage, activeCompany), [usage, activeCompany]);
  const series = useMemo(() => dailySeries(usage), [usage]);
  const m0 = startOfMonth();
  const monthUsage = usage.filter((u) => u.at >= m0);
  const company = companies.find((c) => c.id === activeCompany);
  const isGroup = activeCompany === GROUP_ID;

  const byEmployee = Object.entries(
    monthUsage.reduce<Record<string, number>>((acc, u) => {
      if (u.employeeId) acc[u.employeeId] = (acc[u.employeeId] ?? 0) + (u.cost ?? 0);
      return acc;
    }, {}),
  )
    .map(([id, value]) => ({
      key: id,
      label: (
        <span className="flex items-center gap-2">
          <Avatar employee={employees[id]} size={20} />
          {employees[id] ? `${employees[id].firstName} ${employees[id].lastName}` : id}
        </span>
      ),
      value,
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const byCompany = companies
    .map((c) => ({ key: c.id, label: c.name, value: monthUsage.filter((u) => u.companyId === c.id).reduce((t, u) => t + (u.cost ?? 0), 0) }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);

  const team = order.map((id) => employees[id]).filter((e): e is Employee => Boolean(e) && serves(e, activeCompany));
  const states = team.map((e) => brainState(e, status));
  const meetings = Object.values(channels).filter((c) => c.kind === "meeting" && (isGroup || c.companyId === activeCompany));
  const running = meetings.filter((m) => m.meeting?.status === "running");
  const companyTasks = tasks.filter((t) => isGroup || t.companyId === activeCompany);
  const visibleMemories = memories.filter((m) => isGroup || m.companyId === activeCompany || m.companyId === GROUP_ID);
  const providersOn = status ? (Object.keys(status.providers) as (keyof typeof status.providers)[]).filter((p) => status.providers[p]) : [];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="Tableau de bord"
        subtitle={`${company?.name ?? ""} · données réelles de cet espace, rien n'est estimé à ta place${s.unknown ? ` · ${s.unknown} appels au prix inconnu non comptés` : ""}`}
      />
      <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-5">
        {status?.demo && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Mode démo : les réponses sont simulées et ne coûtent rien.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Dépenses IA aujourd'hui" value={formatUsd(s.today)} sub="toutes entreprises">
            <Gauge used={s.today} cap={budgets.daily} />
          </Tile>
          <Tile label="Dépenses IA ce mois" value={formatUsd(s.month)} sub={!isGroup ? `dont ${company?.short} : ${formatUsd(s.companyMonth)}` : `${monthUsage.length} appels`}>
            <Gauge used={s.month} cap={budgets.monthly} />
          </Tile>
          <Tile
            label="Missions & réunions"
            value={running.length ? `${running.length} en cours` : meetings.length}
            sub={`${meetings.filter((m) => m.meeting?.status === "done").length} terminées · ${meetings.filter((m) => m.meeting?.status === "stopped").length} arrêtées`}
          />
          <Tile
            label="Tâches"
            value={companyTasks.filter((t) => t.status !== "done").length}
            sub={`${companyTasks.filter((t) => t.status === "todo").length} à faire · ${companyTasks.filter((t) => t.status === "doing").length} en cours · ${companyTasks.filter((t) => t.status === "done").length} terminées`}
          />
          <Tile
            label="Équipe"
            value={`${states.filter((x) => x === "ok").length} / ${team.length}`}
            sub={`au travail · ${states.filter((x) => x === "substitute").length} remplacés · ${states.filter((x) => x === "off").length} en congé`}
          />
          <Tile label="Cerveaux branchés" value={providersOn.length} sub={providersOn.map((p) => PROVIDERS[p].label).join(", ") || (status?.demo ? "aucun — mode démo" : "aucun — voir Connecteurs")} />
          <Tile label="Mémoire" value={visibleMemories.length} sub={`souvenirs · ${visibleMemories.filter((m) => m.pinned).length} épinglés`} />
          <Tile label="Sauvegarde" value={status?.storage ? "Serveur" : "Navigateur"} sub={status?.storage ? "synchronisée entre tes appareils" : "ajoute Upstash Redis pour synchroniser"} />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">Dépenses IA — 30 derniers jours (toutes entreprises)</h2>
              <button className="text-xs text-indigo-600 hover:underline" onClick={() => setShowTable((v) => !v)}>
                {showTable ? "Masquer le tableau" : "Voir en tableau"}
              </button>
            </div>
            <SpendChart series={series} />
            {showTable && (
              <table className="mt-3 w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="py-1">Jour</th>
                    <th className="py-1 text-right">Dépense</th>
                  </tr>
                </thead>
                <tbody>
                  {series
                    .filter((d) => d.cost > 0)
                    .reverse()
                    .map((d) => (
                      <tr key={d.day} className="border-t border-slate-100">
                        <td className="py-1">{new Date(d.day).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}</td>
                        <td className="py-1 text-right tabular-nums">{formatUsd(d.cost)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-800">Ce mois-ci par entreprise</h2>
            <RankBars rows={byCompany} />
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-800">Ce mois-ci par salarié</h2>
            <RankBars rows={byEmployee} />
          </section>
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">Missions et réunions récentes</h2>
              <button className="text-xs text-indigo-600 hover:underline" onClick={() => go("tasks")}>
                Voir les tâches →
              </button>
            </div>
            {meetings.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-400">Aucune pour l&apos;instant. Lance une mission depuis le menu de gauche.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {meetings
                  .sort((a, b) => b.lastActivity - a.lastActivity)
                  .slice(0, 8)
                  .map((m) => (
                    <li key={m.id}>
                      <button onClick={() => openChannel(m.id)} className="flex w-full items-center gap-3 py-2 text-left text-sm hover:bg-slate-50">
                        <span>{m.meeting?.mode === "mission" ? "🎯" : "🗓️"}</span>
                        <span className="min-w-0 flex-1 truncate">{m.name}</span>
                        <Pill color={m.meeting?.status === "running" ? "#16a34a" : m.meeting?.status === "stopped" ? "#dc2626" : "#64748b"}>
                          {m.meeting?.status === "running" ? "en cours" : m.meeting?.status === "stopped" ? "arrêtée" : "terminée"}
                        </Pill>
                        <span className="text-xs text-slate-400">{new Date(m.lastActivity).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </section>
        </div>
        <p className="mt-4 text-[11px] text-slate-400">
          Coûts calculés à partir des jetons réellement consommés et des prix indicatifs publics (USD). Le montant facturé par chaque fournisseur fait foi.
        </p>
      </div>
    </div>
  );
}
