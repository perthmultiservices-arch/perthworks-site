"use client";

import { useMemo, useState } from "react";
import { Avatar, BEARD_OPTIONS, GLASSES_OPTIONS, HAIR_OPTIONS } from "./Avatar";
import { AUTONOMY_LABEL, DEPARTMENTS } from "./TeamView";
import { Button, Field, inputCls, Modal, Pill } from "./ui";
import { CONNECTOR_STATE_LABEL, CONNECTORS, connectorState, findConnector } from "@/lib/connectors";
import { blankEmployee, DEFAULT_EMPLOYEES } from "@/lib/employees";
import { formatUsd, PROVIDER_ORDER, PROVIDERS } from "@/lib/models";
import { normalize } from "@/lib/memory";
import type { Autonomy, Employee, ProviderId } from "@/lib/types";
import { useUi } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

const NO_SEARCH: ProviderId[] = ["perplexity", "deepseek", "ollama"];

const lines = (v: string) =>
  v
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

async function resizeImage(file: File, size = 256): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      {children}
    </section>
  );
}

export default function ProfileEditor({ id }: { id: string }) {
  const existing = useWorkspace((s) => (id === "new" ? undefined : s.employees[id]));
  const employees = useWorkspace((s) => s.employees);
  const companies = useWorkspace((s) => s.companies);
  const status = useWorkspace((s) => s.status);
  const usage = useWorkspace((s) => s.usage);
  const { upsertEmployee, removeEmployee } = useWorkspace.getState();
  const openProfile = useUi((s) => s.openProfile);

  const [e, setE] = useState<Employee>(() => existing ?? blankEmployee(`recrue-${Date.now().toString(36)}`));
  const [text, setText] = useState(() => ({
    traits: (existing?.traits ?? e.traits).join(", "),
    statuses: (existing?.statuses ?? e.statuses).join("\n"),
    objectives: (existing?.objectives ?? []).join("\n"),
    kpis: (existing?.kpis ?? []).join("\n"),
    tools: (existing?.tools ?? []).join("\n"),
  }));
  const set = <K extends keyof Employee>(k: K, v: Employee[K]) => setE((x) => ({ ...x, [k]: v }));
  const close = () => openProfile(null);
  const isDefault = DEFAULT_EMPLOYEES.some((d) => d.id === e.id);

  const spent = useMemo(() => {
    const m0 = new Date();
    m0.setDate(1);
    m0.setHours(0, 0, 0, 0);
    const list = usage.filter((u) => u.employeeId === e.id && u.at >= m0.getTime());
    return { calls: list.length, cost: list.reduce((s, u) => s + (u.cost ?? 0), 0) };
  }, [usage, e.id]);

  function save() {
    let finalId = e.id;
    if (!existing) {
      const base = normalize(e.firstName).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "recrue";
      finalId = base;
      let n = 2;
      while (employees[finalId]) finalId = `${base}${n++}`;
    }
    upsertEmployee({
      ...e,
      id: finalId,
      avatarSeed: existing ? e.avatarSeed : e.avatarSeed || finalId,
      traits: text.traits
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      statuses: lines(text.statuses),
      objectives: lines(text.objectives),
      kpis: lines(text.kpis),
      tools: lines(text.tools),
      webSearch: NO_SEARCH.includes(e.provider) ? false : e.webSearch,
    });
    close();
  }

  const brain = PROVIDERS[e.provider];
  const providerOn = (p: ProviderId) => !status || status.demo || status.providers[p];

  return (
    <Modal
      title={existing ? `Fiche de ${existing.firstName} ${existing.lastName}` : "Nouvelle recrue"}
      onClose={close}
      wide
      footer={
        <>
          {existing && (
            <Button
              variant="ghost"
              className="mr-auto text-red-600"
              onClick={() => {
                if (!confirm(`Retirer ${e.firstName} de l'équipe ? Ses messages restent dans les fils.${isDefault ? " (Tu pourras le réembaucher en réinitialisant l'équipe.)" : ""}`)) return;
                removeEmployee(e.id);
                close();
              }}
            >
              Retirer de l&apos;équipe
            </Button>
          )}
          <Button variant="ghost" onClick={close}>
            Annuler
          </Button>
          <Button onClick={save} disabled={!e.firstName.trim() || !e.role.trim()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Section title="Identité">
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="flex flex-col items-center gap-2">
              <Avatar employee={e} size={112} />
              <label className="cursor-pointer text-xs font-semibold text-indigo-600 hover:underline">
                Mettre une photo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (ev) => {
                    const f = ev.target.files?.[0];
                    if (f) set("avatarImage", await resizeImage(f));
                  }}
                />
              </label>
              {e.avatarImage ? (
                <button className="text-xs text-slate-500 hover:underline" onClick={() => set("avatarImage", undefined)}>
                  Revenir à l&apos;illustration
                </button>
              ) : (
                <button className="text-xs text-slate-500 hover:underline" onClick={() => set("avatarSeed", `${e.id}-${Math.random().toString(36).slice(2, 7)}`)}>
                  🎲 Autre visage
                </button>
              )}
            </div>
            <div className="grid flex-1 grid-cols-2 gap-3">
              <Field label="Prénom">
                <input className={inputCls} value={e.firstName} onChange={(v) => set("firstName", v.target.value)} />
              </Field>
              <Field label="Nom">
                <input className={inputCls} value={e.lastName} onChange={(v) => set("lastName", v.target.value)} />
              </Field>
              <div className="col-span-2">
                <Field label="Poste">
                  <input className={inputCls} value={e.role} onChange={(v) => set("role", v.target.value)} />
                </Field>
              </div>
              <Field label="Pôle">
                <select className={inputCls} value={e.department} onChange={(v) => set("department", v.target.value as Employee["department"])}>
                  {DEPARTMENTS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
              </Field>
              <Field label="Couleur">
                <input type="color" className="h-9 w-full cursor-pointer rounded-lg border border-slate-300" value={e.color} onChange={(v) => set("color", v.target.value)} />
              </Field>
              {!e.avatarImage && (
                <div className="col-span-2 grid grid-cols-3 gap-2">
                  <Field label="Coiffure">
                    <select className={inputCls} value={e.avatarStyle?.hair ?? ""} onChange={(v) => set("avatarStyle", { ...e.avatarStyle, hair: v.target.value || undefined })}>
                      <option value="">au hasard</option>
                      {HAIR_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h.replace("variant", "n°")}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Barbe">
                    <select className={inputCls} value={e.avatarStyle?.beard ?? ""} onChange={(v) => set("avatarStyle", { ...e.avatarStyle, beard: v.target.value || undefined })}>
                      <option value="">aucune</option>
                      {BEARD_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h.replace("variant", "n°")}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Lunettes">
                    <select className={inputCls} value={e.avatarStyle?.glasses ?? ""} onChange={(v) => set("avatarStyle", { ...e.avatarStyle, glasses: v.target.value || undefined })}>
                      <option value="">aucune</option>
                      {GLASSES_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h.replace("variant", "n°")}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
            </div>
          </div>
          <Field label="Présentation (page Équipe)">
            <textarea rows={2} className={inputCls} value={e.bio} onChange={(v) => set("bio", v.target.value)} />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Phrase fétiche">
              <input className={inputCls} value={e.quote} onChange={(v) => set("quote", v.target.value)} />
            </Field>
            <Field label="Traits de caractère" hint="séparés par des virgules">
              <input className={inputCls} value={text.traits} onChange={(v) => setText({ ...text, traits: v.target.value })} />
            </Field>
          </div>
          <Field label="Petits statuts « vie de bureau »" hint="un par ligne, affichés à tour de rôle">
            <textarea rows={3} className={inputCls} value={text.statuses} onChange={(v) => setText({ ...text, statuses: v.target.value })} />
          </Field>
        </Section>

        <Section title="Cerveau (IA)">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Fournisseur">
              <select
                className={inputCls}
                value={e.provider}
                onChange={(v) => setE((x) => ({ ...x, provider: v.target.value as ProviderId, model: undefined }))}
              >
                {PROVIDER_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {PROVIDERS[p].label} ({PROVIDERS[p].company}){providerOn(p) ? "" : " — pas branché"}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Modèle">
              <select className={inputCls} value={e.model ?? ""} onChange={(v) => set("model", v.target.value || undefined)}>
                <option value="">Par défaut ({status?.defaults?.[e.provider] ?? brain.defaultModel})</option>
                {brain.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                    {m.price ? ` — ${m.price[0]} / ${m.price[1]} $ par M jetons` : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="text-xs text-slate-500">
            Points forts : {brain.strengths}.{" "}
            {providerOn(e.provider)
              ? "✅ Branché."
              : `⚠️ Pas branché : ajoute ${brain.envKey} dans Vercel. En attendant, un remplaçant d'un autre cerveau répond à sa place.`}
          </p>
          <label className={`flex items-center gap-2 text-sm ${NO_SEARCH.includes(e.provider) ? "opacity-50" : ""}`}>
            <input
              type="checkbox"
              className="accent-indigo-600"
              disabled={NO_SEARCH.includes(e.provider)}
              checked={Boolean(e.webSearch) && !NO_SEARCH.includes(e.provider)}
              onChange={(v) => set("webSearch", v.target.checked)}
            />
            🌐 Peut chercher sur internet pendant ses réponses
            {e.provider === "perplexity" && <span className="text-xs text-slate-500">(Perplexity cherche toujours)</span>}
            {(e.provider === "deepseek" || e.provider === "ollama") && <span className="text-xs text-slate-500">(pas de recherche avec ce cerveau)</span>}
          </label>
        </Section>

        <Section title="Travail">
          <Field label="Niveau d'autonomie">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(AUTONOMY_LABEL) as Autonomy[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => set("autonomy", a)}
                  className={`rounded-lg border px-2 py-2 text-left text-xs ${e.autonomy === a ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:bg-slate-50"}`}
                >
                  <span className="block font-bold" style={{ color: AUTONOMY_LABEL[a].color }}>
                    {AUTONOMY_LABEL[a].label}
                  </span>
                  <span className="text-slate-600">{AUTONOMY_LABEL[a].help}</span>
                </button>
              ))}
            </div>
          </Field>
          <p className="text-xs text-slate-500">
            Quel que soit le niveau, paiements, suppressions importantes, engagements commerciaux et envois en masse restent soumis à ta validation.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Objectifs" hint="un par ligne">
              <textarea rows={3} className={inputCls} value={text.objectives} onChange={(v) => setText({ ...text, objectives: v.target.value })} />
            </Field>
            <Field label="Indicateurs suivis (KPI)" hint="un par ligne">
              <textarea rows={3} className={inputCls} value={text.kpis} onChange={(v) => setText({ ...text, kpis: v.target.value })} />
            </Field>
          </div>
          <Field label="Outils autorisés" hint="un par ligne — l'état réel de chaque connecteur s'affiche ci-dessous">
            <textarea rows={2} className={inputCls} value={text.tools} onChange={(v) => setText({ ...text, tools: v.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {lines(text.tools).map((t) => {
              const c = findConnector(t);
              const st = c ? connectorState(c, status?.connectors) : "off";
              const active = c?.id === "web" ? Boolean(e.webSearch) && !NO_SEARCH.includes(e.provider) : st === "active";
              const info = active ? CONNECTOR_STATE_LABEL.active : st === "keys" ? CONNECTOR_STATE_LABEL.keys : c?.id === "web" ? { label: "case à cocher ci-dessus", color: "#64748b" } : CONNECTOR_STATE_LABEL.off;
              return (
                <Pill key={t} color={info.color}>
                  {t} · {info.label}
                </Pill>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">
            Connus : {CONNECTORS.map((c) => c.name).join(", ")}.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Entreprises où il intervient" hint="aucune case = toutes">
              <div className="flex flex-wrap gap-1.5">
                {companies
                  .filter((c) => c.id !== "groupe")
                  .map((c) => {
                    const on = e.companyIds?.includes(c.id) ?? false;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => set("companyIds", on ? (e.companyIds ?? []).filter((x) => x !== c.id) : [...(e.companyIds ?? []), c.id])}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "text-white" : "border-slate-300 text-slate-600"}`}
                        style={on ? { background: c.color, borderColor: c.color } : undefined}
                      >
                        {c.name}
                      </button>
                    );
                  })}
              </div>
            </Field>
            <Field label="Plafond de dépense par jour (USD)" hint={`0 = pas de plafond propre · ce mois-ci : ${spent.calls} réponses, ${formatUsd(spent.cost)}`}>
              <input
                type="number"
                min={0}
                step={0.5}
                className={inputCls}
                value={e.dailyBudget ?? 0}
                onChange={(v) => set("dailyBudget", Math.max(0, Number(v.target.value) || 0))}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-indigo-600" checked={e.active} onChange={(v) => set("active", v.target.checked)} />
            Actif (décoché : ne répond plus et n&apos;est plus proposé)
          </label>
        </Section>

        <Section title="Fiche de poste (envoyée à l'IA)">
          <textarea rows={12} className={`${inputCls} font-mono text-xs`} value={e.persona} onChange={(v) => set("persona", v.target.value)} />
          <p className="text-xs text-slate-500">Origine : {e.origin}</p>
        </Section>
      </div>
    </Modal>
  );
}
