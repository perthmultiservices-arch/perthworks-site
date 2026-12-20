"use client";

import { useState } from "react";
import { Button, Field, inputCls, PageHeader, Pill } from "./ui";
import { ParsedInput, plainMoney } from "./business/inputs";
import { CURRENCIES, formatMoney, formatPercent, parseMoney } from "@/lib/business/money";
import { assessRisks, emptySimulation, INPUT_META, runAll, SCENARIO_LABEL, type ScenarioResult } from "@/lib/business/simulator";
import { askEmployee } from "@/lib/business/delegate";
import { GROUP_ID, type SimInputKey, type Simulation } from "@/lib/types";
import { useUi } from "@/store/ui";
import { uid, useWorkspace } from "@/store/workspace";

const KEYS = Object.keys(INPUT_META) as SimInputKey[];
const SCEN_COLORS: Record<ScenarioResult["id"], string> = { pessimiste: "#dc2626", realiste: "#4f46e5", optimiste: "#16a34a" };
const parseInt0 = (s: string) => (/^\d{1,4}$/.test(s.trim()) ? Number(s.trim()) : null);

function CashChart({ results, currency }: { results: ScenarioResult[]; currency: string }) {
  const all = results.flatMap((r) => r.monthlyCash);
  if (!all.length) return null;
  const min = Math.min(0, ...all);
  const max = Math.max(0, ...all);
  const span = max - min || 1;
  const W = 600;
  const H = 180;
  const n = results[0].monthlyCash.length;
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * (W - 20) + 10);
  const y = (v: number) => H - 10 - ((v - min) / span) * (H - 20);
  return (
    <figure className="rounded-xl border border-slate-200 bg-white p-3">
      <figcaption className="mb-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <b className="text-slate-800">Trésorerie cumulée, mois par mois</b>
        {results.map((r) => (
          <span key={r.id} className="inline-flex items-center gap-1">
            <span className="h-2 w-3 rounded" style={{ background: SCEN_COLORS[r.id] }} />
            {SCENARIO_LABEL[r.id]}
          </span>
        ))}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" role="img" aria-label="Courbes de trésorerie des trois scénarios">
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeDasharray="4 4" />
        <text x={4} y={y(0) - 4} fontSize={10} fill="#64748b">
          0
        </text>
        {results.map((r) => (
          <polyline key={r.id} fill="none" stroke={SCEN_COLORS[r.id]} strokeWidth={2} points={r.monthlyCash.map((v, i) => `${x(i)},${y(v)}`).join(" ")}>
            <title>{`${SCENARIO_LABEL[r.id]} : ${formatMoney(r.monthlyCash[r.monthlyCash.length - 1], currency)} au dernier mois`}</title>
          </polyline>
        ))}
      </svg>
    </figure>
  );
}

function Editor({ sim }: { sim: Simulation }) {
  const upsert = useWorkspace((s) => s.upsertSimulation);
  const openChannel = useUi((s) => s.openChannel);
  const [msg, setMsg] = useState("");
  const set = (patch: Partial<Simulation>) => upsert({ ...sim, ...patch });
  const setInput = (k: SimInputKey, patch: Partial<Simulation["inputs"][SimInputKey]>) => set({ inputs: { ...sim.inputs, [k]: { ...sim.inputs[k], ...patch } } });
  const results = runAll(sim);
  const risks = assessRisks(sim, results);
  const fmt = (c: number) => formatMoney(c, sim.currency);
  const ready = sim.inputs.price.value > 0 && sim.inputs.volume.value > 0;

  function askReview() {
    const r = results;
    const facts = KEYS.map((k) => {
      const i = sim.inputs[k];
      const meta = INPUT_META[k];
      const v = meta.unit === "money" ? fmt(i.value) : `${i.value} ${meta.unit === "months" ? "mois" : "unités/mois"}`;
      return `- ${meta.label} : ${v} — ${i.verified ? `VÉRIFIÉ${i.source ? ` (${i.source})` : ""}` : "HYPOTHÈSE"}`;
    }).join("\n");
    const table = r
      .map((x) => `- ${SCENARIO_LABEL[x.id]} : CA ${fmt(x.revenue)}, résultat ${fmt(x.profit)}, retour sur investissement ${x.paybackMonth ? `au mois ${x.paybackMonth}` : "non atteint"}, creux de trésorerie ${fmt(x.lowestCash)}`)
      .join("\n");
    const text = [
      `Analyse critique de ma simulation « ${sim.title} ».`,
      "",
      "Données (la mention dit si c'est vérifié ou une hypothèse) :",
      facts,
      "",
      `Résultats calculés par l'appli (écart des scénarios ±${sim.spreadPct} %) :`,
      table,
      "",
      `Risques détectés : ${risks.points.join(" ") || "aucun"}`,
      sim.notes ? `\nContexte : ${sim.notes}` : "",
      "",
      "Ne refais pas les calculs : ils sont exacts. Dis-moi quelles hypothèses sont fragiles, ce qu'il faudrait vérifier en premier et comment, les risques oubliés, et ta recommandation (go / à creuser / non). Sépare clairement ce qui est vérifié de ce qui est ton avis.",
    ].join("\n");
    const res = askEmployee(sim.companyId, ["marc", "alexandre"], "Administration & Finance", text);
    if (!res) setMsg("Aucun analyste ne travaille pour cette entreprise (voir Équipe).");
    else openChannel(res.channelId);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <Field label="Titre">
          <input className={inputCls} value={sim.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label="Devise">
          <select className={inputCls} value={sim.currency} onChange={(e) => set({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label="Écart des scénarios (%)">
          <input
            type="number"
            min={0}
            max={90}
            className={`${inputCls} w-28`}
            value={sim.spreadPct}
            onChange={(e) => set({ spreadPct: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })}
          />
        </Field>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Donnée (scénario réaliste)</th>
              <th className="px-3 py-2">Valeur</th>
              <th className="px-3 py-2">Vérifiée ?</th>
              <th className="px-3 py-2">Source</th>
            </tr>
          </thead>
          <tbody>
            {KEYS.map((k) => {
              const meta = INPUT_META[k];
              const i = sim.inputs[k];
              return (
                <tr key={k} className="border-t border-slate-100">
                  <td className="px-3 py-2">
                    <span className="font-semibold">{meta.label}</span>
                    <span className="block text-[11px] text-slate-500">{meta.hint}</span>
                  </td>
                  <td className="w-40 px-3 py-2">
                    {meta.unit === "money" ? (
                      <ParsedInput ariaLabel={meta.label} value={i.value} onChange={(v) => setInput(k, { value: Math.max(0, v ?? 0) })} parse={parseMoney} format={plainMoney} />
                    ) : (
                      <ParsedInput ariaLabel={meta.label} value={i.value} onChange={(v) => setInput(k, { value: v ?? 0 })} parse={parseInt0} format={String} />
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <label className="inline-flex items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={i.verified} onChange={(e) => setInput(k, { verified: e.target.checked })} />
                      {i.verified ? <Pill color="#16a34a">vérifiée</Pill> : <Pill color="#d97706">hypothèse</Pill>}
                    </label>
                  </td>
                  <td className="px-3 py-2">
                    <input className={`${inputCls} text-xs`} placeholder={i.verified ? "facture, devis fournisseur, historique…" : "d'où vient ce chiffre ?"} value={i.source ?? ""} onChange={(e) => setInput(k, { source: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!ready ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">Renseigne au moins le prix de vente et le volume mensuel pour voir les scénarios.</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Sur {results[0].monthlyCash.length} mois</th>
                  {results.map((r) => (
                    <th key={r.id} className="px-3 py-2 text-right normal-case" style={{ color: SCEN_COLORS[r.id] }}>
                      {SCENARIO_LABEL[r.id]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Prix unitaire", (r) => fmt(r.price)],
                    ["Ventes / mois", (r) => String(r.volume)],
                    ["Démarrage", (r) => `${r.rampMonths} mois`],
                    ["Chiffre d'affaires", (r) => fmt(r.revenue)],
                    ["Marge brute", (r) => `${fmt(r.grossMargin)}${r.grossMarginBp === null ? "" : ` (${formatPercent(r.grossMarginBp)})`}`],
                    ["Coûts fixes", (r) => fmt(r.fixedTotal)],
                    ["Résultat (investissement déduit)", (r) => fmt(r.profit)],
                    ["Seuil de rentabilité", (r) => (r.breakEvenUnits === null ? "jamais (marge ≤ 0)" : `${r.breakEvenUnits} ventes / mois`)],
                    ["Investissement remboursé", (r) => (r.paybackMonth === null ? "non, sur la durée" : `au mois ${r.paybackMonth}`)],
                    ["Creux de trésorerie", (r) => fmt(r.lowestCash)],
                  ] as [string, (r: ScenarioResult) => string][]
                ).map(([label, f]) => (
                  <tr key={label} className="border-t border-slate-100">
                    <td className="px-3 py-1.5 text-slate-600">{label}</td>
                    {results.map((r) => (
                      <td key={r.id} className={`px-3 py-1.5 text-right ${label.startsWith("Résultat") ? `font-bold ${r.profit < 0 ? "text-red-600" : "text-green-700"}` : ""}`}>
                        {f(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CashChart results={results} currency={sim.currency} />
          <div className={`rounded-xl border p-4 ${risks.level === "élevé" ? "border-red-200 bg-red-50" : risks.level === "moyen" ? "border-amber-200 bg-amber-50" : "border-green-200 bg-green-50"}`}>
            <p className="font-bold">Risque {risks.level}</p>
            {risks.points.length ? (
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                {risks.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">Aucun signal d'alerte dans les chiffres saisis.</p>
            )}
            <p className="mt-2 text-[11px] text-slate-500">
              Calcul mois par mois au centime, sans IA. Pessimiste : volume −{sim.spreadPct} %, prix −{sim.spreadPct / 2} %, coûts +{sim.spreadPct / 2} %, démarrage ×1,5. Optimiste : l'inverse, démarrage ×0,75.
            </p>
          </div>
        </>
      )}
      <Field label="Contexte et décision envisagée">
        <textarea className={`${inputCls} min-h-16`} value={sim.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="soft" disabled={!ready} onClick={askReview} title="Envoie les chiffres à l'analyste financier en message privé : il commente, il ne recalcule pas.">
          🧮 Faire critiquer par l'analyste
        </Button>
        {msg && <span className="text-sm text-amber-700">{msg}</span>}
      </div>
    </div>
  );
}

export default function SimulatorView() {
  const sims = useWorkspace((s) => s.simulations);
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const { upsertSimulation, removeSimulation } = useWorkspace.getState();
  const all = activeCompany === GROUP_ID;
  const list = sims.filter((x) => all || x.companyId === activeCompany).sort((a, b) => b.updatedAt - a.updatedAt);
  const [openId, setOpenId] = useState<string | null>(list[0]?.id ?? null);
  const current = list.find((x) => x.id === openId) ?? list[0];
  const companyName = (id: string) => companies.find((c) => c.id === id)?.name ?? id;

  function create() {
    const sim = emptySimulation(activeCompany, uid("sim-"));
    upsertSimulation(sim);
    setOpenId(sim.id);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        title="Simulateur stratégique"
        subtitle="Teste une décision avant de la prendre : coûts, marges, rentabilité, délais et risques, en 3 scénarios."
        actions={<Button onClick={create}>+ Simulation</Button>}
      />
      <div className="flex flex-1 overflow-hidden">
        <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-slate-200 bg-white p-2 md:block">
          {list.length === 0 && <p className="p-3 text-xs text-slate-500">Aucune simulation.</p>}
          {list.map((x) => (
            <div key={x.id} className={`group flex items-center rounded-lg ${current?.id === x.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
              <button className="min-w-0 flex-1 px-3 py-2 text-left" onClick={() => setOpenId(x.id)}>
                <span className="block truncate text-sm font-semibold">{x.title}</span>
                <span className="block truncate text-[11px] text-slate-500">{all ? companyName(x.companyId) : new Date(x.updatedAt).toLocaleDateString("fr-FR")}</span>
              </button>
              <button
                className="px-2 text-xs text-red-500 opacity-0 group-hover:opacity-100"
                aria-label={`Supprimer ${x.title}`}
                onClick={() => confirm(`Supprimer la simulation « ${x.title} » ?`) && removeSimulation(x.id)}
              >
                ✕
              </button>
            </div>
          ))}
        </aside>
        <div className="flex-1 overflow-y-auto bg-slate-50 p-6">
          {list.length > 1 && (
            <select className={`${inputCls} mb-4 md:hidden`} value={current?.id} onChange={(e) => setOpenId(e.target.value)}>
              {list.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          )}
          {current ? (
            <Editor key={current.id} sim={current} />
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              Crée une simulation pour tester un prix, une embauche, une campagne ou un nouveau service avant de t'engager.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
