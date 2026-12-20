"use client";

import { Avatar } from "./Avatar";
import { Button, PageHeader, Pill } from "./ui";
import { modelLabel, PROVIDERS } from "@/lib/models";
import { serves } from "@/lib/orchestrator";
import { brainState, presenceOf } from "@/lib/presence";
import type { Autonomy, Department, Employee } from "@/lib/types";
import { useUi } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

export const DEPARTMENTS: Department[] = [
  "Direction",
  "Administration & Finance",
  "Commercial",
  "Création",
  "Vidéo & Réseaux",
  "Web & SEO",
  "E-commerce",
  "Data & Automatisation",
];

export const AUTONOMY_LABEL: Record<Autonomy, { label: string; help: string; color: string }> = {
  assistant: { label: "Assistant", help: "conseille et recommande", color: "#0ea5e9" },
  copilote: { label: "Copilote", help: "prépare, tu valides", color: "#6366f1" },
  autonome: { label: "Autonome", help: "livre directement le travail interne", color: "#16a34a" },
  supervision: { label: "Supervision", help: "coordonne ses collègues", color: "#a855f7" },
};

export default function TeamView() {
  const employees = useWorkspace((s) => s.employees);
  const order = useWorkspace((s) => s.employeeOrder);
  const status = useWorkspace((s) => s.status);
  const typing = useWorkspace((s) => s.typing);
  const channels = useWorkspace((s) => s.channels);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const openDm = useWorkspace((s) => s.openDm);
  const { openProfile, openChannel } = useUi();

  const all = order.map((id) => employees[id]).filter(Boolean) as Employee[];
  const company = companies.find((c) => c.id === activeCompany);
  const working = all.filter((e) => e.active && brainState(e, status) !== "off").length;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="L'équipe"
        subtitle={`${all.length} salariés · ${working} au travail${status ? "" : " · vérification des cerveaux…"} · vue : ${company?.name ?? ""}`}
        actions={<Button onClick={() => openProfile("new")}>+ Recruter</Button>}
      />
      <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-5">
        {DEPARTMENTS.map((dept) => {
          const people = all.filter((e) => e.department === dept);
          if (!people.length) return null;
          return (
            <section key={dept} className="mb-7">
              <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
                {dept} <span className="text-slate-400">· {people.length}</span>
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {people.map((e) => {
                  const p = presenceOf(e, { status, typing, channels });
                  const brain = PROVIDERS[e.provider];
                  const here = serves(e, activeCompany);
                  return (
                    <article
                      key={e.id}
                      className={`flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:shadow-md ${here ? "" : "opacity-55"}`}
                    >
                      <div className="flex gap-3">
                        <button onClick={() => openProfile(e.id)}>
                          <Avatar employee={e} size={56} dot={p.dot} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <button onClick={() => openProfile(e.id)} className="block truncate text-left font-bold hover:underline">
                            {e.firstName} {e.lastName}
                          </button>
                          <p className="truncate text-sm text-slate-600">{e.role}</p>
                          <p className="mt-0.5 truncate text-xs text-slate-500">{p.label}</p>
                        </div>
                      </div>
                      <p className="mt-3 line-clamp-2 text-sm text-slate-600">{e.bio}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Pill color={brain.color}>
                          {brain.label} · {modelLabel(e.provider, e.model)}
                        </Pill>
                        <Pill color={AUTONOMY_LABEL[e.autonomy].color}>{AUTONOMY_LABEL[e.autonomy].label}</Pill>
                        {e.webSearch && <Pill color="#0891b2">🌐 web</Pill>}
                        {!here && <Pill>hors de cette entreprise</Pill>}
                      </div>
                      <div className="mt-auto flex gap-2 pt-4">
                        <Button variant="soft" className="flex-1" disabled={!here} onClick={() => openChannel(openDm(activeCompany, e.id))}>
                          💬 Écrire
                        </Button>
                        <Button variant="ghost" onClick={() => openProfile(e.id)}>
                          Fiche
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
