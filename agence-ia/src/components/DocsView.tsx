"use client";

import { useEffect, useMemo, useState } from "react";
import { Markdown } from "./Markdown";
import { Button, inputCls, PageHeader, Pill } from "./ui";
import { GROUP_ID, type Doc } from "@/lib/types";
import { uid, useWorkspace, visibleTo } from "@/store/workspace";

export default function DocsView() {
  const docs = useWorkspace((s) => s.docs);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const { upsertDoc, removeDoc } = useWorkspace.getState();

  const visible = useMemo(() => docs.filter((d) => visibleTo(activeCompany, d.companyId)), [docs, activeCompany]);
  const own = visible.filter((d) => d.companyId === activeCompany);
  const shared = visible.filter((d) => d.companyId !== activeCompany);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const doc = visible.find((d) => d.id === selected) ?? own[0] ?? shared[0];
  const [draft, setDraft] = useState<Doc | undefined>(doc);
  const company = companies.find((c) => c.id === activeCompany);

  useEffect(() => setDraft(doc), [doc?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // sauvegarde automatique 0,6 s après la dernière frappe
  useEffect(() => {
    if (!draft || !doc || (draft.title === doc.title && draft.content === doc.content && draft.shared === doc.shared)) return;
    const t = setTimeout(() => upsertDoc({ ...draft, updatedAt: Date.now() }), 600);
    return () => clearTimeout(t);
  }, [draft, doc, upsertDoc]);

  const totalChars = visible.filter((d) => d.shared).reduce((s, d) => s + d.content.length, 0);

  function create() {
    const d: Doc = { id: uid("doc-"), companyId: activeCompany, title: "Nouveau document", content: "", shared: true, updatedAt: Date.now() };
    upsertDoc(d);
    setSelected(d.id);
  }

  const item = (d: Doc) => (
    <button
      key={d.id}
      onClick={() => setSelected(d.id)}
      className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${doc?.id === d.id ? "bg-indigo-50 font-semibold text-indigo-900" : "hover:bg-slate-50"}`}
    >
      <span className="block truncate">{d.title || "Sans titre"}</span>
      <span className="text-[11px] text-slate-500">{d.shared ? "lu par l'équipe" : "archivé (non lu)"}</span>
    </button>
  );

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="Dossier commun"
        subtitle={
          <>
            Ce que l&apos;équipe lit avant chaque réponse : fiche entreprise, offres, prix, règles. {totalChars > 16000 && <b className="text-amber-700">Attention : au-delà de 16 000 caractères, la fin est coupée.</b>}
          </>
        }
        actions={<Button onClick={create}>+ Nouveau document</Button>}
      />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="max-h-56 shrink-0 overflow-y-auto border-b border-slate-200 bg-white p-3 md:max-h-none md:w-72 md:border-b-0 md:border-r">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">{company?.name}</p>
          {own.map(item)}
          {own.length === 0 && <p className="px-3 text-xs text-slate-500">Aucun document propre.</p>}
          {activeCompany !== GROUP_ID && (
            <>
              <p className="px-3 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wider text-slate-400">Groupe (visible partout)</p>
              {shared.map(item)}
            </>
          )}
        </div>
        {draft ? (
          <div className="flex min-h-0 flex-1 flex-col bg-white">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-5 py-2.5">
              <input
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="min-w-0 flex-1 bg-transparent text-lg font-bold outline-none"
              />
              {draft.companyId === GROUP_ID && activeCompany !== GROUP_ID && <Pill color="#475569">Groupe</Pill>}
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" className="accent-indigo-600" checked={draft.shared} onChange={(e) => setDraft({ ...draft, shared: e.target.checked })} />
                Lu par l&apos;équipe
              </label>
              <Button variant="soft" onClick={() => setPreview((v) => !v)}>
                {preview ? "✏️ Modifier" : "👁️ Aperçu"}
              </Button>
              <Button
                variant="ghost"
                className="text-red-600"
                onClick={() => {
                  if (!confirm(`Supprimer « ${draft.title} » ?`)) return;
                  removeDoc(draft.id);
                  setSelected(null);
                }}
              >
                Supprimer
              </Button>
            </div>
            {preview ? (
              <div className="flex-1 overflow-y-auto px-6 py-4">
                <Markdown text={draft.content || "_(vide)_"} />
              </div>
            ) : (
              <textarea
                value={draft.content}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                placeholder="Écris ici en Markdown : titres avec ##, listes avec -, etc."
                className={`${inputCls} flex-1 resize-none rounded-none border-0 px-6 py-4 font-mono text-[13px] leading-relaxed focus:ring-0`}
              />
            )}
            <p className="border-t border-slate-100 px-5 py-1.5 text-[11px] text-slate-400">
              {draft.content.length.toLocaleString("fr-FR")} caractères · enregistré automatiquement · ne mets pas de mots de passe ni de clés API ici
            </p>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center text-slate-500">Aucun document.</div>
        )}
      </div>
    </div>
  );
}
