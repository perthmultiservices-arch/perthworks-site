"use client";

import { useMemo, useState } from "react";
import { Avatar } from "./Avatar";
import { Button, inputCls, PageHeader } from "./ui";
import { handleBossMessage, rosterFor } from "@/lib/orchestrator";
import type { Task, TaskStatus } from "@/lib/types";
import { useUi } from "@/store/ui";
import { uid, useWorkspace } from "@/store/workspace";

const COLUMNS: { id: TaskStatus; label: string; color: string }[] = [
  { id: "todo", label: "À faire", color: "#64748b" },
  { id: "doing", label: "En cours", color: "#d97706" },
  { id: "done", label: "Terminé", color: "#16a34a" },
];

function TaskCard({ t }: { t: Task }) {
  const employee = useWorkspace((s) => (t.assignee ? s.employees[t.assignee] : undefined));
  const source = useWorkspace((s) => (t.sourceChannel ? s.channels[t.sourceChannel] : undefined));
  const { patchTask, removeTask, openDm } = useWorkspace.getState();
  const { openChannel } = useUi();
  const roster = useMemo(() => rosterFor(t.companyId), [t.companyId]);
  const idx = COLUMNS.findIndex((c) => c.id === t.status);

  function delegate() {
    if (!t.assignee) return;
    const dm = openDm(t.companyId, t.assignee);
    openChannel(dm);
    patchTask(t.id, { status: "doing" });
    void handleBossMessage(dm, `Peux-tu t'occuper de cette tâche et me livrer le résultat ?\n\n« ${t.title} »${t.due ? `\nÉchéance : ${t.due}` : ""}`);
  }

  return (
    <div className="group rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <p className={`text-sm ${t.status === "done" ? "text-slate-400 line-through" : "text-slate-800"}`}>{t.title}</p>
      <div className="mt-2 flex items-center gap-2">
        <select
          value={t.assignee ?? ""}
          onChange={(e) => patchTask(t.id, { assignee: e.target.value || undefined })}
          className="min-w-0 flex-1 truncate rounded border border-slate-200 bg-white px-1 py-0.5 text-xs"
        >
          <option value="">Non attribuée</option>
          {roster.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        {employee && <Avatar employee={employee} size={22} />}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
        <input
          type="date"
          value={t.due ?? ""}
          onChange={(e) => patchTask(t.id, { due: e.target.value || undefined })}
          className="rounded border border-transparent px-1 hover:border-slate-200"
          title="Échéance"
        />
        {source && (
          <button className="truncate hover:underline" onClick={() => openChannel(source.id)}>
            ↗ {source.kind === "meeting" ? "" : "#"}
            {source.name}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
        {idx > 0 && (
          <button className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100" onClick={() => patchTask(t.id, { status: COLUMNS[idx - 1].id })}>
            ←
          </button>
        )}
        {idx < COLUMNS.length - 1 && (
          <button className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100" onClick={() => patchTask(t.id, { status: COLUMNS[idx + 1].id })}>
            →
          </button>
        )}
        {t.assignee && t.status !== "done" && (
          <button className="rounded px-1.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50" onClick={delegate} title="Envoie la tâche en message privé">
            💬 Confier
          </button>
        )}
        <button className="ml-auto rounded px-1.5 py-0.5 text-xs text-red-600 opacity-0 hover:bg-red-50 group-hover:opacity-100" onClick={() => removeTask(t.id)}>
          Supprimer
        </button>
      </div>
    </div>
  );
}

export default function TasksView() {
  const tasks = useWorkspace((s) => s.tasks);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const addTasks = useWorkspace((s) => s.addTasks);
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const roster = useMemo(() => rosterFor(activeCompany), [activeCompany]);
  const list = tasks.filter((t) => t.companyId === activeCompany);
  const company = companies.find((c) => c.id === activeCompany);

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    addTasks([{ id: uid("t-"), companyId: activeCompany, title: title.trim(), assignee: assignee || undefined, status: "todo", createdAt: Date.now() }]);
    setTitle("");
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader title="Tâches" subtitle={`${company?.name ?? ""} · les plans d'action des réunions et missions arrivent ici automatiquement`} />
      <form onSubmit={add} className="flex flex-wrap gap-2 border-b border-slate-200 bg-white px-6 py-3">
        <input className={`${inputCls} min-w-48 flex-1`} placeholder="Nouvelle tâche…" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select className={`${inputCls} w-auto`} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Non attribuée</option>
          {roster.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <Button disabled={!title.trim()}>Ajouter</Button>
      </form>
      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto bg-slate-50 p-6 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = list.filter((t) => t.status === col.id).sort((a, b) => b.createdAt - a.createdAt);
          return (
            <div key={col.id} className="flex min-h-40 flex-col rounded-xl bg-slate-100/70 p-3">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold" style={{ color: col.color }}>
                <span className="h-2 w-2 rounded-full" style={{ background: col.color }} />
                {col.label}
                <span className="text-slate-400">{items.length}</span>
              </h2>
              <div className="space-y-2">
                {items.map((t) => (
                  <TaskCard key={t.id} t={t} />
                ))}
                {items.length === 0 && <p className="py-6 text-center text-xs text-slate-400">Rien ici</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
