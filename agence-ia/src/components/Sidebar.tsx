"use client";

import { useMemo, useState } from "react";
import { Avatar } from "./Avatar";
import { emergencyStop, resumeWork, serves } from "@/lib/orchestrator";
import { presenceOf } from "@/lib/presence";
import { GROUP_ID, type Employee } from "@/lib/types";
import { useUi, type View } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

const NAV: { view: View; label: string; icon: string }[] = [
  { view: "dashboard", label: "Tableau de bord", icon: "📊" },
  { view: "team", label: "Équipe", icon: "👥" },
  { view: "commercial", label: "Commercial", icon: "💼" },
  { view: "simulator", label: "Simulateur", icon: "🧮" },
  { view: "standard", label: "Standard", icon: "☎️" },
  { view: "tasks", label: "Tâches", icon: "✅" },
  { view: "docs", label: "Dossier commun", icon: "📁" },
  { view: "memory", label: "Mémoire", icon: "🧠" },
  { view: "connectors", label: "Connecteurs", icon: "🔌" },
  { view: "settings", label: "Réglages", icon: "⚙️" },
];

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-1 mt-5 flex items-center justify-between px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
      <span>{children}</span>
      {action}
    </div>
  );
}

export default function Sidebar() {
  const companies = useWorkspace((s) => s.companies);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const setActiveCompany = useWorkspace((s) => s.setActiveCompany);
  const channels = useWorkspace((s) => s.channels);
  const employees = useWorkspace((s) => s.employees);
  const order = useWorkspace((s) => s.employeeOrder);
  const typing = useWorkspace((s) => s.typing);
  const status = useWorkspace((s) => s.status);
  const halted = useWorkspace((s) => s.halted);
  const [ctrlError, setCtrlError] = useState<string | null>(null);
  const busy = useWorkspace((s) => s.busy);
  const sync = useWorkspace((s) => s.sync);
  const agencyName = useWorkspace((s) => s.settings.agencyName);
  const bossName = useWorkspace((s) => s.settings.bossName);
  const createChannel = useWorkspace((s) => s.createChannel);
  const openDm = useWorkspace((s) => s.openDm);

  const { view, channelId, go, openChannel, openMeetingDialog } = useUi();
  const [switcher, setSwitcher] = useState(false);

  const company = companies.find((c) => c.id === activeCompany) ?? companies[0];
  const list = useMemo(() => Object.values(channels).filter((c) => c.companyId === activeCompany), [channels, activeCompany]);
  const plain = list.filter((c) => c.kind === "channel").sort((a, b) => (a.name === "général" ? -1 : b.name === "général" ? 1 : a.name.localeCompare(b.name)));
  const meetings = list.filter((c) => c.kind === "meeting").sort((a, b) => b.createdAt - a.createdAt).slice(0, 12);
  const team = order.map((id) => employees[id]).filter((e): e is Employee => Boolean(e) && serves(e, activeCompany));
  const anyBusy = Object.values(busy).some(Boolean);
  const phonePending = Object.entries(status?.phonePending ?? {}).reduce((n, [cid, k]) => (activeCompany === GROUP_ID || cid === activeCompany ? n + k : n), 0);

  const itemCls = (active: boolean) =>
    `flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm transition ${active ? "bg-indigo-600 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"}`;

  function newChannel() {
    const name = prompt("Nom du nouveau canal (ex. campagne-printemps) :");
    if (!name?.trim()) return;
    openChannel(createChannel(activeCompany, name.trim()));
  }

  return (
    <aside className="dark-scroll flex h-full w-72 flex-col bg-ink text-slate-200">
      {/* Entreprise */}
      <div className="relative border-b border-white/10 p-3">
        <button onClick={() => setSwitcher((v) => !v)} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-white/5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg text-xs font-black text-white" style={{ background: company?.color }}>
            {company?.short}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-white">{company?.name}</span>
            <span className="block truncate text-xs text-slate-400">{agencyName}</span>
          </span>
          <span className="text-slate-400">▾</span>
        </button>
        {switcher && (
          <div className="absolute left-3 right-3 top-full z-30 mt-1 overflow-hidden rounded-lg border border-white/10 bg-panel-2 shadow-xl">
            {companies.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setActiveCompany(c.id);
                  setSwitcher(false);
                  openChannel(`general-${c.id}`);
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-white/5 ${c.id === activeCompany ? "text-white" : "text-slate-300"}`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded text-[10px] font-black text-white" style={{ background: c.color }}>
                  {c.short}
                </span>
                <span className="flex-1 truncate">{c.name}</span>
                {c.id === activeCompany && <span>✓</span>}
              </button>
            ))}
            <button
              onClick={() => {
                setSwitcher(false);
                go("settings");
              }}
              className="w-full border-t border-white/10 px-3 py-2 text-left text-xs text-slate-400 hover:bg-white/5"
            >
              + Ajouter ou modifier une entreprise
            </button>
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-4 pt-2">
        {NAV.map((n) => (
          <button key={n.view} onClick={() => go(n.view)} className={itemCls(view === n.view)}>
            <span className="w-5 text-center">{n.icon}</span>
            {n.label}
            {n.view === "standard" && phonePending > 0 && (
              <span className="ml-auto rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white" title="Appels qualifiés à traiter">
                {phonePending}
              </span>
            )}
          </button>
        ))}

        <SectionTitle
          action={
            <button onClick={newChannel} className="rounded px-1 text-base leading-none text-slate-400 hover:text-white" title="Nouveau canal">
              +
            </button>
          }
        >
          Canaux
        </SectionTitle>
        {plain.map((c) => (
          <button key={c.id} onClick={() => openChannel(c.id)} className={itemCls(view === "channel" && channelId === c.id)}>
            <span className="w-5 text-center text-slate-500">#</span>
            <span className="flex-1 truncate">{c.name}</span>
            {busy[c.id] && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
          </button>
        ))}

        <SectionTitle>Réunions & missions</SectionTitle>
        <div className="flex gap-1 px-2 pb-1">
          <button onClick={() => openMeetingDialog("reunion")} className="flex-1 rounded-md border border-white/10 px-2 py-1 text-xs text-slate-300 hover:bg-white/5">
            + Réunion
          </button>
          <button onClick={() => openMeetingDialog("mission")} className="flex-1 rounded-md border border-white/10 px-2 py-1 text-xs text-slate-300 hover:bg-white/5">
            + Mission
          </button>
        </div>
        {meetings.map((c) => (
          <button key={c.id} onClick={() => openChannel(c.id)} className={itemCls(view === "channel" && channelId === c.id)}>
            <span className="w-5 text-center text-xs">
              {c.meeting?.status === "running" ? "🟢" : c.meeting?.status === "stopped" ? "⏹️" : c.meeting?.mode === "mission" ? "🎯" : "🗓️"}
            </span>
            <span className="flex-1 truncate">{c.name}</span>
          </button>
        ))}

        <SectionTitle>Messages directs</SectionTitle>
        {team.map((e) => {
          const p = presenceOf(e, { status, typing, channels });
          const dmId = `dm-${activeCompany}-${e.id}`;
          return (
            <button
              key={e.id}
              onClick={() => openChannel(openDm(activeCompany, e.id))}
              className={itemCls(view === "channel" && channelId === dmId)}
              title={p.label}
            >
              <Avatar employee={e} size={22} dot={p.dot} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {e.firstName} {e.lastName}
                </span>
              </span>
            </button>
          );
        })}
        {activeCompany !== GROUP_ID && team.length === 0 && <p className="px-3 text-xs text-slate-500">Personne n&apos;est affecté à cette entreprise.</p>}
      </nav>

      <div className="space-y-2 border-t border-white/10 p-3">
        {halted ? (
          <button
            onClick={async () => {
              setCtrlError(null);
              if (!(await resumeWork())) setCtrlError("Le serveur ne répond pas : l'arrêt reste enclenché. Réessaie dans un instant.");
            }}
            className="w-full rounded-lg bg-emerald-600 py-2 text-sm font-bold text-white hover:bg-emerald-500"
          >
            ▶ Reprendre le travail
          </button>
        ) : (
          <button
            onClick={() => {
              if (anyBusy && !confirm("Arrêter immédiatement toutes les réponses, réunions et missions en cours ?")) return;
              setCtrlError(null);
              void emergencyStop().then((ok) => {
                if (!ok) setCtrlError("Arrêté dans cet onglet, mais le serveur n'a pas été prévenu : les autres appareils continuent.");
              });
            }}
            className={`w-full rounded-lg py-2 text-sm font-bold text-white transition ${anyBusy ? "bg-red-600 hover:bg-red-500" : "bg-red-900/60 hover:bg-red-700"}`}
            title="Interrompt toutes les IA en cours et bloque les nouvelles demandes"
          >
            ■ Arrêt d&apos;urgence
          </button>
        )}
        {ctrlError && <p className="text-[11px] leading-snug text-amber-300">{ctrlError}</p>}
        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span className="truncate">👤 {bossName}</span>
          <span title="Sauvegarde">
            {sync === "off" ? "💾 ce navigateur" : sync === "saving" ? "⏳ sauvegarde…" : sync === "error" ? "⚠️ hors ligne" : "☁️ synchronisé"}
          </span>
        </div>
      </div>
    </aside>
  );
}
