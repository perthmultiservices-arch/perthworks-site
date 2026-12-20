"use client";

import { useRef, useState } from "react";
import { SecurityCard, ServerBackups } from "./SecurityPanel";
import { Button, download, Field, inputCls, PageHeader } from "./ui";
import { GROUP_ID, type Budgets, type Company, type WorkspaceData } from "@/lib/types";
import { snapshot, useWorkspace } from "@/store/workspace";

function Card({ title, children, description }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold">{title}</h2>
      {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function CompanyEditor({ c, onDone }: { c: Company; onDone: () => void }) {
  const [draft, setDraft] = useState(c);
  const { upsertCompany } = useWorkspace.getState();
  return (
    <div className="space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px_80px]">
        <Field label="Nom">
          <input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <Field label="Sigle">
          <input className={inputCls} maxLength={4} value={draft.short} onChange={(e) => setDraft({ ...draft, short: e.target.value.toUpperCase() })} />
        </Field>
        <Field label="Couleur">
          <input type="color" className="h-9 w-full rounded-lg border border-slate-300" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} />
        </Field>
      </div>
      <Field label="Description courte (donnée à l'équipe)">
        <textarea rows={2} className={inputCls} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      </Field>
      <div className="flex gap-2">
        <Button
          disabled={!draft.name.trim()}
          onClick={() => {
            upsertCompany({ ...draft, name: draft.name.trim(), short: draft.short.trim() || draft.name.slice(0, 2).toUpperCase() });
            onDone();
          }}
        >
          Enregistrer
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

export default function SettingsView() {
  const settings = useWorkspace((s) => s.settings);
  const companies = useWorkspace((s) => s.companies);
  const status = useWorkspace((s) => s.status);
  const { updateSettings, removeCompany, replaceAll, resetWorkspace } = useWorkspace.getState();
  const [editing, setEditing] = useState<string | null>(null);
  const [newCompany, setNewCompany] = useState<Company | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setBudget = (k: keyof Budgets, v: number) => updateSettings({ budgets: { ...settings.budgets, [k]: Math.max(0, v || 0) } });

  async function importFile(file: File) {
    try {
      const data = JSON.parse(await file.text()) as WorkspaceData;
      if (!data || typeof data !== "object" || !data.employees || !data.channels) throw new Error("format");
      if (!confirm("Remplacer tout l'espace actuel par cette sauvegarde ? (Pense à exporter l'espace actuel avant.)")) return;
      replaceAll(data, { markDirty: true });
      alert("Sauvegarde importée.");
    } catch {
      alert("Ce fichier n'est pas une sauvegarde valide de l'espace.");
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader title="Réglages" />
      <div className="flex-1 overflow-y-auto bg-slate-50 px-6 py-5">
        <div className="mx-auto max-w-3xl space-y-5">
          <Card title="Général">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nom du groupe / de l'agence">
                <input className={inputCls} value={settings.agencyName} onChange={(e) => updateSettings({ agencyName: e.target.value })} />
              </Field>
              <Field label="Comment l'équipe t'appelle">
                <input className={inputCls} value={settings.bossName} onChange={(e) => updateSettings({ bossName: e.target.value })} />
              </Field>
            </div>
            <Field label="Longueur des réponses">
              <select className={inputCls} value={settings.replyLength} onChange={(e) => updateSettings({ replyLength: e.target.value as typeof settings.replyLength })}>
                <option value="court">Courtes, comme un vrai chat d&apos;équipe (le moins cher)</option>
                <option value="normal">Normales</option>
                <option value="détaillé">Détaillées</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-indigo-600" checked={settings.autoHandoff} onChange={(e) => updateSettings({ autoHandoff: e.target.checked })} />
              Passage de relais : quand un salarié mentionne un collègue (@prénom), celui-ci répond juste après
            </label>
            {settings.autoHandoff && (
              <Field label="Relais maximum à la suite">
                <select className={inputCls} value={settings.handoffDepth} onChange={(e) => updateSettings({ handoffDepth: Number(e.target.value) })}>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="accent-indigo-600" checked={settings.autoMemory} onChange={(e) => updateSettings({ autoMemory: e.target.checked })} />
              Mémoire automatique : l&apos;équipe retient les décisions et infos importantes
            </label>
          </Card>

          <Card title="Budgets IA (USD)" description="Avant chaque appel, l'appli vérifie les plafonds. Au-delà, le travail est suspendu jusqu'à ce que tu augmentes le plafond. 0 = pas de limite.">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Field label="Par jour">
                <input type="number" min={0} step={0.5} className={inputCls} value={settings.budgets.daily} onChange={(e) => setBudget("daily", Number(e.target.value))} />
              </Field>
              <Field label="Par mois">
                <input type="number" min={0} step={1} className={inputCls} value={settings.budgets.monthly} onChange={(e) => setBudget("monthly", Number(e.target.value))} />
              </Field>
              <Field label="Par entreprise / mois">
                <input type="number" min={0} step={1} className={inputCls} value={settings.budgets.perCompanyMonthly} onChange={(e) => setBudget("perCompanyMonthly", Number(e.target.value))} />
              </Field>
              <Field label="Par mission ou réunion">
                <input type="number" min={0} step={0.1} className={inputCls} value={settings.budgets.perMeeting} onChange={(e) => setBudget("perMeeting", Number(e.target.value))} />
              </Field>
              <Field label="Alerte à (%)">
                <input type="number" min={10} max={100} className={inputCls} value={settings.budgets.alertAt} onChange={(e) => setBudget("alertAt", Number(e.target.value))} />
              </Field>
            </div>
            <p className="text-xs text-slate-500">
              Un plafond par salarié se règle dans sa fiche. Les coûts sont calculés avec les jetons réellement consommés ; certains modèles récents n&apos;ont pas de prix public et ne sont pas comptés (signalé sur le tableau de bord). Pour une limite stricte, règle aussi un plafond chez chaque fournisseur.
            </p>
          </Card>

          <Card title="Entreprises" description="Chaque entreprise a ses propres canaux, documents, mémoire et tâches. Ce qui est rangé dans « Groupe » est visible depuis toutes.">
            <ul className="space-y-2">
              {companies.map((c) =>
                editing === c.id ? (
                  <li key={c.id}>
                    <CompanyEditor c={c} onDone={() => setEditing(null)} />
                  </li>
                ) : (
                  <li key={c.id} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[11px] font-black text-white" style={{ background: c.color }}>
                      {c.short}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      <span className="block truncate text-xs text-slate-500">{c.description || "pas de description"}</span>
                    </span>
                    <Button variant="ghost" onClick={() => setEditing(c.id)}>
                      Modifier
                    </Button>
                    {c.id !== GROUP_ID && (
                      <Button
                        variant="ghost"
                        className="text-red-600"
                        onClick={() => {
                          if (!confirm(`Supprimer « ${c.name} » ? Ses canaux, documents, souvenirs et tâches seront effacés. Exporte une sauvegarde avant si besoin.`)) return;
                          if (prompt(`Pour confirmer, écris le nom exact : ${c.name}`) !== c.name) return;
                          removeCompany(c.id);
                        }}
                      >
                        Supprimer
                      </Button>
                    )}
                  </li>
                ),
              )}
            </ul>
            {newCompany ? (
              <CompanyEditor c={newCompany} onDone={() => setNewCompany(null)} />
            ) : (
              <Button
                variant="soft"
                onClick={() => setNewCompany({ id: `ent-${Date.now().toString(36)}`, name: "", short: "", color: "#0EA5E9", description: "", createdAt: Date.now() })}
              >
                + Ajouter une entreprise
              </Button>
            )}
          </Card>

          <Card title="Sauvegarde" description={status?.storage ? "L'espace est synchronisé sur le serveur (Upstash Redis) et dans ce navigateur." : "L'espace est enregistré dans ce navigateur. Ajoute Upstash Redis sur Vercel pour le retrouver sur tous tes appareils."}>
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => download(`agence-ia-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snapshot(useWorkspace.getState()), null, 2))}>
                ⬇ Exporter tout l&apos;espace
              </Button>
              <Button variant="soft" onClick={() => fileRef.current?.click()}>
                ⬆ Importer une sauvegarde
              </Button>
              <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
              <Button
                variant="ghost"
                className="text-red-600"
                onClick={() => {
                  if (!confirm("Tout réinitialiser ? Messages, documents, mémoire, tâches et réglages reviennent à zéro.")) return;
                  if (prompt("Pour confirmer, écris RÉINITIALISER") !== "RÉINITIALISER") return;
                  resetWorkspace();
                }}
              >
                Réinitialiser l&apos;espace
              </Button>
            </div>
            <div className="border-t border-slate-100 pt-4">
              <h3 className="mb-2 text-sm font-bold">Sauvegardes sur le serveur</h3>
              <ServerBackups />
            </div>
          </Card>

          <Card title="Sécurité" description="État réel lu sur le serveur : protection de l'accès, chiffrement, plafonds de dépense et journal des actions sensibles.">
            <SecurityCard />
          </Card>

          <Card title="Session">
            <Button
              variant="soft"
              onClick={async () => {
                await fetch("/api/login", { method: "DELETE" });
                window.location.href = "/login";
              }}
            >
              Se déconnecter
            </Button>
          </Card>
        </div>
      </div>
    </div>
  );
}
