"use client";

import { useState } from "react";
import { Button, Field, inputCls, Modal, PageHeader, Pill, download } from "./ui";
import { ParsedInput, plainMoney, plainPercent, plainQty } from "./business/inputs";
import { DEFAULT_RECOVERY, findOpportunities, pipelineStats, scoreProspect, stageLabel, STAGES, type Opportunity } from "@/lib/business/crm";
import { CURRENCIES, formatMoney, formatPercent, parseMoney, parsePercent, parseQty } from "@/lib/business/money";
import { lineTotal, nextQuoteNumber, quoteMarkdown, quoteTotals } from "@/lib/business/quotes";
import { askEmployee } from "@/lib/business/delegate";
import { GROUP_ID, type Prospect, type Quote, type QuoteStatus } from "@/lib/types";
import { useUi } from "@/store/ui";
import { uid, useWorkspace } from "@/store/workspace";

type Tab = "prospects" | "devis" | "recuperer";

const QUOTE_STATUS: { id: QuoteStatus; label: string; color: string }[] = [
  { id: "brouillon", label: "Brouillon", color: "#64748b" },
  { id: "envoye", label: "Envoyé", color: "#2563eb" },
  { id: "accepte", label: "Accepté", color: "#16a34a" },
  { id: "refuse", label: "Refusé", color: "#dc2626" },
  { id: "expire", label: "Expiré", color: "#a16207" },
];
const statusOf = (s: QuoteStatus) => QUOTE_STATUS.find((x) => x.id === s)!;

const todayIso = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function useScope() {
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const all = activeCompany === GROUP_ID;
  const inScope = (companyId: string) => all || companyId === activeCompany;
  const companyName = (id: string) => companies.find((c) => c.id === id)?.name ?? id;
  return { activeCompany, all, inScope, companyName, companies };
}

/* ---------------- Prospects ---------------- */

function ProspectEditor({ initial, onClose }: { initial: Prospect; onClose: () => void }) {
  const [p, setP] = useState(initial);
  const { upsertProspect, removeProspect } = useWorkspace.getState();
  const { all, companies } = useScope();
  const set = (patch: Partial<Prospect>) => setP((x) => ({ ...x, ...patch }));
  const { score, parts } = scoreProspect(p);
  const isNew = !useWorkspace.getState().prospects.some((x) => x.id === p.id);

  function save() {
    if (!p.name.trim()) return;
    upsertProspect({ ...p, name: p.name.trim() });
    onClose();
  }

  return (
    <Modal
      wide
      title={isNew ? "Nouveau prospect" : p.name}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600"
              onClick={() => {
                if (confirm(`Supprimer la fiche « ${p.name} » ? Ses devis sont gardés.`)) {
                  removeProspect(p.id);
                  onClose();
                }
              }}
            >
              Supprimer
            </Button>
          )}
          <Button variant="soft" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={save} disabled={!p.name.trim()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom (entreprise ou particulier)">
          <input className={inputCls} value={p.name} onChange={(e) => set({ name: e.target.value })} autoFocus />
        </Field>
        <Field label="Contact">
          <input className={inputCls} value={p.contact ?? ""} onChange={(e) => set({ contact: e.target.value })} />
        </Field>
        <Field label="E-mail">
          <input className={inputCls} type="email" value={p.email ?? ""} onChange={(e) => set({ email: e.target.value })} />
        </Field>
        <Field label="Téléphone">
          <input className={inputCls} value={p.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
        </Field>
        <Field label="Secteur">
          <input className={inputCls} value={p.sector ?? ""} onChange={(e) => set({ sector: e.target.value })} />
        </Field>
        <Field label="Origine" hint="bouche-à-oreille, site, salon, annuaire…">
          <input className={inputCls} value={p.source ?? ""} onChange={(e) => set({ source: e.target.value })} />
        </Field>
        {all && (
          <Field label="Entreprise">
            <select className={inputCls} value={p.companyId} onChange={(e) => set({ companyId: e.target.value })}>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Étape">
          <select className={inputCls} value={p.stage} onChange={(e) => set({ stage: e.target.value as Prospect["stage"] })}>
            {STAGES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field label="Besoin">
            <textarea className={`${inputCls} min-h-20`} value={p.need ?? ""} onChange={(e) => set({ need: e.target.value })} />
          </Field>
        </div>
        <Field label="Budget annoncé (€)">
          <ParsedInput value={p.budgetCents} onChange={(v) => set({ budgetCents: v })} parse={parseMoney} format={plainMoney} placeholder="ex. 2 500" />
        </Field>
        <Field label="Échéance de son projet">
          <input type="date" className={inputCls} value={p.deadline ?? ""} onChange={(e) => set({ deadline: e.target.value || undefined })} />
        </Field>
        <Field label="Prochaine action">
          <input className={inputCls} value={p.nextAction ?? ""} onChange={(e) => set({ nextAction: e.target.value })} placeholder="rappeler, envoyer le devis…" />
        </Field>
        <Field label="Pour le">
          <input type="date" className={inputCls} value={p.nextActionAt ?? ""} onChange={(e) => set({ nextActionAt: e.target.value || undefined })} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Notes">
            <textarea className={`${inputCls} min-h-16`} value={p.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
          </Field>
        </div>
        <label className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-900 sm:col-span-2">
          <input type="checkbox" className="mt-0.5" checked={p.optOut} onChange={(e) => set({ optOut: e.target.checked })} />
          <span>
            <b>A refusé ou demandé à ne plus être contacté.</b> Plus aucune relance ne sera proposée pour cette fiche.
          </span>
        </label>
      </div>
      <div className="mt-4 rounded-lg border border-slate-200 p-3">
        <p className="text-sm font-bold">Note du prospect : {score}/100</p>
        <p className="mt-1 text-xs text-slate-500">Calculée par des règles fixes, pas par une IA :</p>
        <ul className="mt-1 flex flex-wrap gap-1">
          {parts.map((x) => (
            <li key={x.label}>
              <Pill color={x.points < 0 ? "#dc2626" : "#4f46e5"}>
                {x.label} {x.points > 0 ? `+${x.points}` : x.points || ""}
              </Pill>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

function ProspectsTab({ onEdit }: { onEdit: (p: Prospect) => void }) {
  const prospects = useWorkspace((s) => s.prospects);
  const { inScope, all, companyName } = useScope();
  const [stage, setStage] = useState<"" | Prospect["stage"]>("");
  const [q, setQ] = useState("");
  const upsertProspect = useWorkspace((s) => s.upsertProspect);
  const list = prospects
    .filter((p) => inScope(p.companyId))
    .filter((p) => !stage || p.stage === stage)
    .filter((p) => !q || `${p.name} ${p.contact ?? ""} ${p.sector ?? ""} ${p.need ?? ""}`.toLowerCase().includes(q.toLowerCase()))
    .map((p) => ({ p, score: scoreProspect(p).score }))
    .sort((a, b) => b.score - a.score);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className={`${inputCls} max-w-xs`} placeholder="Rechercher…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${inputCls} w-auto`} value={stage} onChange={(e) => setStage(e.target.value as typeof stage)}>
          <option value="">Toutes les étapes</option>
          {STAGES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Aucun prospect pour l'instant. Ajoute ta première fiche avec « + Prospect ».
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">Note</th>
                <th className="px-3 py-2">Prospect</th>
                {all && <th className="px-3 py-2">Entreprise</th>}
                <th className="px-3 py-2">Étape</th>
                <th className="px-3 py-2">Budget</th>
                <th className="px-3 py-2">Prochaine action</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {list.map(({ p, score }) => {
                const st = STAGES.find((s) => s.id === p.stage)!;
                const late = p.nextActionAt && p.nextActionAt < todayIso();
                return (
                  <tr key={p.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <span className={`inline-block w-10 rounded-md py-0.5 text-center text-xs font-bold ${score >= 60 ? "bg-green-100 text-green-800" : score >= 30 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{score}</span>
                    </td>
                    <td className="px-3 py-2">
                      <button className="text-left font-semibold text-slate-900 hover:underline" onClick={() => onEdit(p)}>
                        {p.name}
                      </button>
                      <div className="text-xs text-slate-500">{[p.contact, p.sector].filter(Boolean).join(" · ")}</div>
                      {p.optOut && <Pill color="#dc2626">ne plus contacter</Pill>}
                    </td>
                    {all && <td className="px-3 py-2 text-xs text-slate-600">{companyName(p.companyId)}</td>}
                    <td className="px-3 py-2">
                      <Pill color={st.color}>{st.label}</Pill>
                    </td>
                    <td className="px-3 py-2 text-xs">{p.budgetCents ? formatMoney(p.budgetCents) : "—"}</td>
                    <td className={`px-3 py-2 text-xs ${late ? "font-semibold text-red-600" : "text-slate-600"}`}>
                      {p.nextAction || p.nextActionAt ? `${p.nextAction ?? ""} ${p.nextActionAt ? `(${new Date(p.nextActionAt).toLocaleDateString("fr-FR")})` : ""}` : "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        className="rounded px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                        title="Note que tu as échangé avec ce prospect aujourd'hui"
                        onClick={() => upsertProspect({ ...p, lastContactAt: Date.now(), stage: p.stage === "nouveau" ? "contacte" : p.stage })}
                      >
                        ✓ Contacté aujourd'hui
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ---------------- Devis ---------------- */

function QuoteEditor({ initial, onClose }: { initial: Quote; onClose: () => void }) {
  const [q, setQ] = useState(initial);
  const prospects = useWorkspace((s) => s.prospects);
  const { upsertQuote, removeQuote, upsertProspect } = useWorkspace.getState();
  const { companyName, all, companies } = useScope();
  const set = (patch: Partial<Quote>) => setQ((x) => ({ ...x, ...patch }));
  const setLine = (id: string, patch: Partial<Quote["lines"][number]>) => set({ lines: q.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const t = quoteTotals(q);
  const fmt = (c: number) => formatMoney(c, q.currency);
  const isNew = !useWorkspace.getState().quotes.some((x) => x.id === q.id);
  const prospect = prospects.find((p) => p.id === q.prospectId);
  const choices = prospects.filter((p) => p.companyId === q.companyId || all);
  const valid = q.title.trim() && q.lines.length > 0 && q.lines.every((l) => l.label.trim());

  function save(next: Partial<Quote> = {}) {
    if (!valid) return;
    const saved = { ...q, ...next };
    upsertQuote(saved);
    // un devis envoyé fait passer le prospect à l'étape « Proposition »
    if (next.status === "envoye" && prospect && ["nouveau", "contacte", "qualifie"].includes(prospect.stage))
      upsertProspect({ ...prospect, stage: "proposition", lastContactAt: Date.now() });
    if (next.status === "accepte" && prospect) upsertProspect({ ...prospect, stage: "gagne" });
    onClose();
  }

  return (
    <Modal
      wide
      title={`Devis ${q.number}`}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600"
              onClick={() => {
                if (confirm(`Supprimer le devis ${q.number} ?`)) {
                  removeQuote(q.id);
                  onClose();
                }
              }}
            >
              Supprimer
            </Button>
          )}
          <Button
            variant="soft"
            disabled={!valid}
            onClick={() => download(`${q.number}.md`, quoteMarkdown(q, companyName(q.companyId), prospect?.name, fmt), "text/markdown")}
            title="Télécharge le devis en texte pour le relire ou le mettre en page"
          >
            ⬇ Exporter
          </Button>
          {q.status === "brouillon" && (
            <Button variant="soft" disabled={!valid} onClick={() => save({ status: "envoye", sentAt: Date.now() })} title="À cliquer quand TU l'as envoyé au client : l'appli n'envoie rien elle-même">
              Marquer envoyé
            </Button>
          )}
          <Button disabled={!valid} onClick={() => save()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Objet du devis">
          <input className={inputCls} value={q.title} onChange={(e) => set({ title: e.target.value })} autoFocus />
        </Field>
        <Field label="Client">
          <select className={inputCls} value={q.prospectId ?? ""} onChange={(e) => set({ prospectId: e.target.value || undefined })}>
            <option value="">— aucun —</option>
            {choices.map((p) => (
              <option key={p.id} value={p.id} disabled={p.optOut}>
                {p.name}
                {p.optOut ? " (ne plus contacter)" : ""}
              </option>
            ))}
          </select>
        </Field>
        {all && (
          <Field label="Entreprise émettrice">
            <select className={inputCls} value={q.companyId} onChange={(e) => set({ companyId: e.target.value })}>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Statut">
          <select
            className={inputCls}
            value={q.status}
            onChange={(e) => {
              const status = e.target.value as QuoteStatus;
              set({ status, sentAt: status === "envoye" && !q.sentAt ? Date.now() : q.sentAt });
            }}
          >
            {QUOTE_STATUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Valable jusqu'au">
          <input type="date" className={inputCls} value={q.validUntil ?? ""} onChange={(e) => set({ validUntil: e.target.value || undefined })} />
        </Field>
        <Field label="Devise">
          <select className={inputCls} value={q.currency} onChange={(e) => set({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      </div>

      <h3 className="mt-5 text-sm font-bold">Lignes</h3>
      <div className="mt-2 space-y-2">
        {q.lines.map((l) => (
          <div key={l.id} className="grid grid-cols-12 items-center gap-2 rounded-lg bg-slate-50 p-2">
            <input aria-label="Désignation" className={`${inputCls} col-span-12 sm:col-span-5`} placeholder="Désignation" value={l.label} onChange={(e) => setLine(l.id, { label: e.target.value })} />
            <div className="col-span-3 sm:col-span-1">
              <ParsedInput ariaLabel="Quantité" value={l.qtyMilli} onChange={(v) => setLine(l.id, { qtyMilli: v ?? 0 })} parse={parseQty} format={plainQty} />
            </div>
            <div className="col-span-4 sm:col-span-2">
              <ParsedInput ariaLabel="Prix unitaire HT" value={l.unitCents} onChange={(v) => setLine(l.id, { unitCents: v ?? 0 })} parse={parseMoney} format={plainMoney} placeholder="PU HT" />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <ParsedInput ariaLabel="TVA %" value={l.vatBp} onChange={(v) => setLine(l.id, { vatBp: v ?? 0 })} parse={parsePercent} format={plainPercent} />
            </div>
            <span className="col-span-2 text-right text-xs font-semibold sm:col-span-2">{fmt(lineTotal(l))}</span>
            <button className="col-span-1 text-red-500 hover:text-red-700" aria-label="Retirer la ligne" onClick={() => set({ lines: q.lines.filter((x) => x.id !== l.id) })}>
              ✕
            </button>
          </div>
        ))}
        <p className="text-[11px] text-slate-500">Colonnes : désignation · quantité · prix unitaire HT · TVA % · total HT de la ligne.</p>
        <Button variant="soft" onClick={() => set({ lines: [...q.lines, { id: uid("l-"), label: "", qtyMilli: 1000, unitCents: 0, vatBp: 2000 }] })}>
          + Ligne
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Remise globale (%)">
          <ParsedInput value={q.discountBp} onChange={(v) => set({ discountBp: v ?? 0 })} parse={parsePercent} format={plainPercent} />
        </Field>
        <Field label="Acompte à la commande (% du TTC)">
          <ParsedInput value={q.depositBp} onChange={(v) => set({ depositBp: v ?? 0 })} parse={parsePercent} format={plainPercent} />
        </Field>
      </div>

      <dl className="mt-4 space-y-1 rounded-lg border border-slate-200 p-3 text-sm">
        <Row k="Total HT" v={fmt(t.subtotal)} />
        {t.discount > 0 && <Row k={`Remise ${formatPercent(q.discountBp)}`} v={`−${fmt(t.discount)}`} />}
        {t.discount > 0 && <Row k="Net HT" v={fmt(t.net)} />}
        {t.vatByRate.map((r) => (
          <Row key={r.vatBp} k={`TVA ${formatPercent(r.vatBp)} sur ${fmt(r.base)}`} v={fmt(r.vat)} />
        ))}
        <Row k="Total TTC" v={fmt(t.total)} strong />
        {t.deposit > 0 && <Row k={`Acompte ${formatPercent(q.depositBp)}`} v={fmt(t.deposit)} />}
        {t.deposit > 0 && <Row k="Solde à la livraison" v={fmt(t.balance)} />}
        <p className="pt-1 text-[11px] text-slate-500">Montants calculés au centime près par l'appli (règles fixes, aucune IA).</p>
      </dl>
      <div className="mt-3">
        <Field label="Conditions et mentions">
          <textarea className={`${inputCls} min-h-16`} value={q.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} placeholder="délais, modalités de paiement, mentions légales…" />
        </Field>
      </div>
      {q.lines.length > 0 && qtyIsZero(q) && <p className="mt-2 text-xs text-amber-700">Une ligne a une quantité ou un prix à zéro.</p>}
    </Modal>
  );
}

const qtyIsZero = (q: Quote) => q.lines.some((l) => !l.qtyMilli || !l.unitCents);

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "border-t border-slate-200 pt-1 text-base font-bold" : "text-slate-700"}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function QuotesTab({ onEdit }: { onEdit: (q: Quote) => void }) {
  const quotes = useWorkspace((s) => s.quotes);
  const prospects = useWorkspace((s) => s.prospects);
  const { inScope, all, companyName } = useScope();
  const list = quotes.filter((q) => inScope(q.companyId)).sort((a, b) => b.createdAt - a.createdAt);
  if (!list.length)
    return <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Aucun devis. Crée le premier avec « + Devis ».</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
          <tr>
            <th className="px-3 py-2">Numéro</th>
            <th className="px-3 py-2">Objet</th>
            <th className="px-3 py-2">Client</th>
            {all && <th className="px-3 py-2">Entreprise</th>}
            <th className="px-3 py-2">Statut</th>
            <th className="px-3 py-2 text-right">Total TTC</th>
          </tr>
        </thead>
        <tbody>
          {list.map((q) => {
            const st = statusOf(q.status);
            return (
              <tr key={q.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => onEdit(q)}>
                <td className="px-3 py-2 font-mono text-xs">{q.number}</td>
                <td className="px-3 py-2 font-semibold">{q.title}</td>
                <td className="px-3 py-2 text-xs">{prospects.find((p) => p.id === q.prospectId)?.name ?? "—"}</td>
                {all && <td className="px-3 py-2 text-xs text-slate-600">{companyName(q.companyId)}</td>}
                <td className="px-3 py-2">
                  <Pill color={st.color}>{st.label}</Pill>
                </td>
                <td className="px-3 py-2 text-right font-semibold">{formatMoney(quoteTotals(q).total, q.currency)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Récupération ---------------- */

function recoveryBrief(o: Opportunity, p: Prospect | undefined, q: Quote | undefined): string {
  const lines = [
    `Prépare une relance pour récupérer cette opportunité : ${o.label}.`,
    p ? `Prospect : ${p.name}${p.contact ? ` (contact : ${p.contact})` : ""}${p.sector ? `, secteur ${p.sector}` : ""}. Étape : ${stageLabel(p.stage)}.` : "",
    p?.need ? `Besoin exprimé : ${p.need}` : "",
    p?.notes ? `Notes : ${p.notes}` : "",
    q ? `Devis ${q.number} « ${q.title} » : ${formatMoney(quoteTotals(q).total, q.currency)} TTC${q.validUntil ? `, valable jusqu'au ${q.validUntil}` : ""}.` : "",
    "",
    "Donne-moi : 1) l'angle de relance le plus adapté, 2) un brouillon de message court (e-mail ou SMS) prêt à relire, 3) la réponse aux objections probables.",
    "Ne l'envoie à personne : je relis et j'envoie moi-même. N'invente aucun chiffre ni aucun échange qui n'est pas écrit ici.",
  ];
  return lines.filter(Boolean).join("\n");
}

function RecoveryTab() {
  const prospects = useWorkspace((s) => s.prospects);
  const quotes = useWorkspace((s) => s.quotes);
  const { inScope, all, companyName } = useScope();
  const openChannel = useUi((s) => s.openChannel);
  const [error, setError] = useState("");
  const ps = prospects.filter((p) => inScope(p.companyId));
  const qs = quotes.filter((q) => inScope(q.companyId));
  const ops = findOpportunities(ps, qs);
  const excluded = ps.filter((p) => p.optOut).length;

  function prepare(o: Opportunity) {
    const p = prospects.find((x) => x.id === o.prospectId);
    // devis lié à l'alerte, sinon le dernier devis encore ouvert de ce prospect
    const q =
      quotes.find((x) => x.id === o.quoteId) ??
      quotes.filter((x) => x.prospectId && x.prospectId === o.prospectId && (x.status === "envoye" || x.status === "brouillon")).sort((a, b) => b.createdAt - a.createdAt)[0];
    const companyId = q?.companyId ?? p?.companyId ?? GROUP_ID;
    const res = askEmployee(companyId, ["clara", "lucas"], "Commercial", recoveryBrief(o, p, q));
    if (!res) setError("Aucun salarié du service commercial ne travaille pour cette entreprise (voir Équipe).");
    else openChannel(res.channelId);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Repéré automatiquement : devis sans réponse depuis {DEFAULT_RECOVERY.quoteNoReplyDays} j ou proches de l'expiration, prospects sans contact depuis {DEFAULT_RECOVERY.forgottenDays} j, demandes non
        traitées, actions prévues en retard.{" "}
        {excluded > 0 && <b>{excluded} fiche(s) « ne plus contacter » exclue(s).</b>}
      </p>
      {error && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-800">{error}</p>}
      {ops.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">Rien à récupérer pour l'instant.</p>
      ) : (
        <ul className="space-y-2">
          {ops.map((o) => {
            const companyId = quotes.find((x) => x.id === o.quoteId)?.companyId ?? prospects.find((x) => x.id === o.prospectId)?.companyId;
            return (
              <li key={`${o.kind}-${o.quoteId ?? o.prospectId}`} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{o.label}</p>
                  <p className="text-xs text-slate-500">
                    {o.detail}
                    {all && companyId ? ` · ${companyName(companyId)}` : ""}
                  </p>
                </div>
                {o.amountCents ? <span className="text-sm font-bold">{formatMoney(o.amountCents)}</span> : null}
                <Button variant="soft" onClick={() => prepare(o)} title="Ouvre une discussion privée avec le service commercial, qui prépare un brouillon. Rien n'est envoyé au client.">
                  ✍️ Préparer une relance
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Écran ---------------- */

export default function CommercialView() {
  const [tab, setTab] = useState<Tab>("prospects");
  const [editP, setEditP] = useState<Prospect | null>(null);
  const [editQ, setEditQ] = useState<Quote | null>(null);
  const prospects = useWorkspace((s) => s.prospects);
  const quotes = useWorkspace((s) => s.quotes);
  const { activeCompany, inScope, companyName, all } = useScope();
  const stats = pipelineStats(prospects.filter((p) => inScope(p.companyId)), quotes.filter((q) => inScope(q.companyId)));
  const opsCount = findOpportunities(prospects.filter((p) => inScope(p.companyId)), quotes.filter((q) => inScope(q.companyId))).length;

  const newProspect = (): Prospect => ({ id: uid("p-"), companyId: activeCompany, name: "", stage: "nouveau", optOut: false, createdAt: Date.now(), updatedAt: Date.now() });
  const newQuote = (): Quote => ({
    id: uid("q-"),
    companyId: activeCompany,
    number: nextQuoteNumber(useWorkspace.getState().quotes, activeCompany),
    title: "",
    currency: "EUR",
    lines: [{ id: uid("l-"), label: "", qtyMilli: 1000, unitCents: 0, vatBp: 2000 }],
    discountBp: 0,
    depositBp: 3000,
    status: "brouillon",
    validUntil: plusDays(30),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const tabs: { id: Tab; label: string }[] = [
    { id: "prospects", label: `Prospects (${stats.prospects})` },
    { id: "devis", label: `Devis (${quotes.filter((q) => inScope(q.companyId)).length})` },
    { id: "recuperer", label: `À récupérer (${opsCount})` },
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="Commercial"
        subtitle={`${all ? "Toutes les entreprises" : companyName(activeCompany)} · prospects, devis et relances. Rien n'est envoyé au client par l'appli.`}
        actions={
          <>
            <Button variant="soft" onClick={() => setEditP(newProspect())}>
              + Prospect
            </Button>
            <Button onClick={() => setEditQ(newQuote())}>+ Devis</Button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-white px-6 py-3 sm:grid-cols-4">
        <Stat label="Prospects actifs" value={String(stats.active)} />
        <Stat label="Devis en attente" value={formatMoney(stats.pendingCents)} />
        <Stat label="Devis gagnés" value={formatMoney(stats.wonCents)} />
        <Stat label="Taux de signature" value={stats.winRateBp === null ? "—" : formatPercent(stats.winRateBp)} />
      </div>
      <div className="flex gap-1 border-b border-slate-200 bg-white px-6">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-3 py-2 text-sm font-semibold ${tab === t.id ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
        {tab === "prospects" && <ProspectsTab onEdit={setEditP} />}
        {tab === "devis" && <QuotesTab onEdit={setEditQ} />}
        {tab === "recuperer" && <RecoveryTab />}
      </div>
      {editP && <ProspectEditor key={editP.id} initial={editP} onClose={() => setEditP(null)} />}
      {editQ && <QuoteEditor key={editQ.id} initial={editQ} onClose={() => setEditQ(null)} />}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="text-lg font-bold text-slate-900">{value}</p>
    </div>
  );
}

