"use client";

import { useMemo, useState } from "react";
import { Button, download, inputCls, PageHeader, Pill, timeLabel } from "./ui";
import { searchMemories } from "@/lib/memory";
import { authorName } from "@/lib/orchestrator";
import { GROUP_ID, MEMORY_CATEGORIES, type Memory, type MemoryCategory } from "@/lib/types";
import { uid, useWorkspace, visibleTo } from "@/store/workspace";

const CAT_COLOR: Record<MemoryCategory, string> = {
  décision: "#16a34a",
  préférence: "#a855f7",
  entreprise: "#0ea5e9",
  client: "#ea580c",
  projet: "#6366f1",
  document: "#64748b",
  erreur: "#dc2626",
  "stratégie gagnante": "#ca8a04",
  autre: "#475569",
};

const SOURCE_LABEL: Record<Memory["source"], string> = { auto: "retenu automatiquement", pin: "épinglé", manual: "ajouté à la main" };

function MemoryRow({ m }: { m: Memory }) {
  const { patchMemory, removeMemory } = useWorkspace.getState();
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const employees = useWorkspace((s) => s.employees);
  const channel = useWorkspace((s) => (m.channelId ? s.channels[m.channelId] : undefined));
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(m.text);
  const company = companies.find((c) => c.id === m.companyId);

  return (
    <li className="group rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={m.category}
          onChange={(e) => patchMemory(m.id, { category: e.target.value as MemoryCategory })}
          className="rounded-full border-0 px-2 py-0.5 text-[11px] font-semibold outline-none"
          style={{ background: `${CAT_COLOR[m.category]}1a`, color: CAT_COLOR[m.category] }}
        >
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {m.pinned && <Pill color="#ca8a04">📌 toujours rappelé</Pill>}
        {company && <Pill color={company.color}>{company.id === GROUP_ID ? "Groupe" : company.short}</Pill>}
        <span className="text-[11px] text-slate-500">
          {m.scope === "team" ? "toute l'équipe" : `note perso de ${employees[m.scope]?.firstName ?? m.scope}`} · {SOURCE_LABEL[m.source]}
          {m.author && ` · de ${authorName(m.author)}`}
          {channel && ` · #${channel.name}`}
        </span>
      </div>
      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea rows={3} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          <div className="flex gap-2">
            <Button
              onClick={() => {
                patchMemory(m.id, { text: text.trim() || m.text });
                setEditing(false);
              }}
            >
              Enregistrer
            </Button>
            <Button variant="ghost" onClick={() => (setText(m.text), setEditing(false))}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{m.text}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px] text-slate-400">
        <span>
          créé {timeLabel(m.createdAt)}
          {m.updatedAt && m.updatedAt !== m.createdAt && ` · modifié ${timeLabel(m.updatedAt)}`}
        </span>
        <span className="ml-auto flex gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
          <button className="rounded px-1.5 py-0.5 hover:bg-slate-100" onClick={() => setEditing(true)}>
            ✏️ Corriger
          </button>
          <button className="rounded px-1.5 py-0.5 hover:bg-slate-100" onClick={() => patchMemory(m.id, { pinned: !m.pinned })}>
            {m.pinned ? "Désépingler" : "📌 Épingler"}
          </button>
          {m.companyId !== GROUP_ID ? (
            <button className="rounded px-1.5 py-0.5 hover:bg-slate-100" onClick={() => patchMemory(m.id, { companyId: GROUP_ID })} title="Le rendre visible par toutes les entreprises">
              ↗ Partager au groupe
            </button>
          ) : (
            activeCompany !== GROUP_ID && (
              <button className="rounded px-1.5 py-0.5 hover:bg-slate-100" onClick={() => patchMemory(m.id, { companyId: activeCompany })}>
                ↘ Réserver à cette entreprise
              </button>
            )
          )}
          <button className="rounded px-1.5 py-0.5 text-red-600 hover:bg-red-50" onClick={() => confirm("Effacer ce souvenir ?") && removeMemory(m.id)}>
            Effacer
          </button>
        </span>
      </div>
    </li>
  );
}

export default function MemoryView() {
  const memories = useWorkspace((s) => s.memories);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const autoMemory = useWorkspace((s) => s.settings.autoMemory);
  const { addMemories, updateSettings } = useWorkspace.getState();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<"" | MemoryCategory>("");
  const [adding, setAdding] = useState(false);
  const [newText, setNewText] = useState("");
  const [newCat, setNewCat] = useState<MemoryCategory>("préférence");

  const visible = useMemo(() => memories.filter((m) => visibleTo(activeCompany, m.companyId)), [memories, activeCompany]);
  const list = useMemo(
    () =>
      searchMemories(visible, q)
        .filter((m) => !cat || m.category === cat)
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt)),
    [visible, q, cat],
  );
  const company = companies.find((c) => c.id === activeCompany);

  function add() {
    if (!newText.trim()) return;
    const now = Date.now();
    addMemories([{ id: uid("mem-"), companyId: activeCompany, text: newText.trim(), category: newCat, scope: "team", source: "manual", author: "boss", createdAt: now, updatedAt: now }]);
    setNewText("");
    setAdding(false);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="Mémoire de l'équipe"
        subtitle={`${visible.length} souvenirs visibles depuis ${company?.name ?? ""} · seuls les souvenirs utiles à chaque message sont rappelés, la mémoire peut donc grandir sans limite`}
        actions={
          <>
            <Button variant="soft" onClick={() => download(`memoire-${activeCompany}-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(visible, null, 2))}>
              ⬇ Exporter
            </Button>
            <Button onClick={() => setAdding((v) => !v)}>+ Ajouter</Button>
          </>
        }
      />
      <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-4">
        <div className="mx-auto max-w-3xl space-y-3">
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" className="accent-indigo-600" checked={autoMemory} onChange={(e) => updateSettings({ autoMemory: e.target.checked })} />
            L&apos;équipe retient d&apos;elle-même les décisions, préférences et infos importantes après chaque échange
          </label>
          {adding && (
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-white p-3">
              <textarea
                rows={3}
                autoFocus
                className={inputCls}
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="Ex. Le patron veut toujours 2 options de prix dans les devis."
              />
              <div className="flex flex-wrap items-center gap-2">
                <select className={`${inputCls} w-auto`} value={newCat} onChange={(e) => setNewCat(e.target.value as MemoryCategory)}>
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <span className="text-xs text-slate-500">rangé dans : {company?.name}</span>
                <Button className="ml-auto" onClick={add} disabled={!newText.trim()}>
                  Mémoriser
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input className={`${inputCls} flex-1`} placeholder="Rechercher dans la mémoire…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className={`${inputCls} w-auto`} value={cat} onChange={(e) => setCat(e.target.value as MemoryCategory | "")}>
              <option value="">Toutes catégories</option>
              {MEMORY_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          {list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              {visible.length === 0
                ? "La mémoire est vide. Elle se remplit toute seule au fil des discussions, ou avec 📌 sur un message."
                : "Aucun souvenir ne correspond."}
            </div>
          ) : (
            <ul className="space-y-2">
              {list.map((m) => (
                <MemoryRow key={m.id} m={m} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
