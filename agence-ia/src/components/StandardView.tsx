"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Field, inputCls, Modal, PageHeader, Pill, timeLabel } from "./ui";
import { askEmployee } from "@/lib/business/delegate";
import {
  callDuration,
  callStats,
  defaultPhoneAgent,
  evaluateCall,
  LANGUAGES,
  normalizeNumber,
  PROCEDURE_DEPARTMENT,
  PROCEDURES,
  prospectFromCall,
  TEST_PROFILES,
  URGENCY_LABEL,
  VOICES,
  type CallLead,
  type CallRecord,
  type CallTurn,
} from "@/lib/telephony/agent";
import { GROUP_ID, type OpeningSlot, type PhoneAgent, type PhoneLanguage, type PhoneProcedure } from "@/lib/types";
import { useUi } from "@/store/ui";
import { uid, useWorkspace } from "@/store/workspace";

type Tab = "tableau" | "secretaires" | "test" | "config";

interface PhoneState {
  config: {
    openaiKey: boolean;
    webhookSecret: boolean;
    projectId: string | null;
    redis: boolean;
    sharedKv: boolean;
    costPerMinute: number | null;
    model: string;
    transcribeModel: string;
  };
  off: boolean;
  active: number;
  maxConcurrent: number;
  retentionDays: number;
  calls: CallRecord[];
}

const DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const STATUS_COLOR: Record<string, string> = {
  "en cours": "#16a34a",
  terminé: "#2563eb",
  transféré: "#7c3aed",
  refusé: "#64748b",
  manqué: "#d97706",
  erreur: "#dc2626",
};
const URGENCY_COLOR = { faible: "#64748b", normale: "#2563eb", haute: "#d97706", danger: "#dc2626" } as const;

function configReady(c: PhoneState["config"] | undefined) {
  return Boolean(c && c.openaiKey && c.webhookSecret && c.projectId && c.redis);
}

async function phoneAction(body: Record<string, unknown>): Promise<string | null> {
  const res = await fetch("/api/telephony", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  return j.error ?? `Erreur ${res.status}`;
}

function useScope() {
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const companies = useWorkspace((s) => s.companies);
  const all = activeCompany === GROUP_ID;
  const inScope = (companyId: string | null) => all || companyId === activeCompany;
  const companyName = (id: string | null) => (id ? companies.find((c) => c.id === id)?.name ?? id : "Aucune entreprise");
  return { activeCompany, all, inScope, companyName, companies };
}

/* ---------------- Fiche d'un appel ---------------- */

function CallDetail({ call, onClose, onChanged }: { call: CallRecord; onClose: () => void; onChanged: () => void }) {
  const { companyName } = useScope();
  const agents = useWorkspace((s) => s.phoneAgents);
  const agent = agents.find((a) => a.id === call.agentId);
  const go = useUi((s) => s.go);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lead = call.lead;
  const live = call.status === "en cours";

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    const err = await phoneAction(body);
    setBusy(false);
    setMsg(err ?? done);
    onChanged();
  }

  function createProspect() {
    const p = prospectFromCall(call, uid("p-"));
    if (!p) return;
    const s = useWorkspace.getState();
    s.upsertProspect(p);
    s.addTasks([
      {
        id: uid("t-"),
        companyId: p.companyId,
        title: `${lead?.urgency === "danger" || lead?.urgency === "haute" ? "URGENT — " : ""}Rappeler ${p.name} (appel du standard)${lead?.need ? ` : ${lead.need.slice(0, 80)}` : ""}`,
        status: "todo",
        createdAt: Date.now(),
      },
    ]);
    void run({ action: "handled", id: call.id, prospectId: p.id }, "Fiche prospect et tâche de rappel créées. Vérifie les coordonnées avant de rappeler.");
  }

  function delegate() {
    if (!call.companyId) return;
    const dept = PROCEDURE_DEPARTMENT[agent?.procedure ?? "commercial"];
    const text = `Le standard a pris un appel. Prépare la suite (réponse, devis ou intervention) sans rien envoyer au client sans mon accord.\n\nBesoin : ${lead?.need ?? "?"}\nUrgence : ${lead?.urgency ? URGENCY_LABEL[lead.urgency] : "?"}\nCompte rendu : ${lead?.summary ?? "?"}\nLieu : ${[lead?.address, lead?.postcode].filter(Boolean).join(" ") || "?"}`;
    const r = askEmployee(call.companyId, [], dept, text);
    setMsg(r ? `Confié à ${r.name} (message privé ouvert).` : "Personne ne sert cette entreprise pour l'instant.");
  }

  return (
    <Modal wide title={`Appel ${call.from ? `de ${call.from}` : ""} — ${timeLabel(call.startedAt)}`} onClose={onClose}>
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Pill color={STATUS_COLOR[call.status]}>{call.status}</Pill>
          <span className="text-slate-500">{companyName(call.companyId)}</span>
          {call.agentName && <span className="text-slate-500">· {call.agentName}</span>}
          <span className="text-slate-500">· {callDuration(call)}</span>
          {call.costUsd !== null && <span className="text-slate-500">· ≈ {call.costUsd.toFixed(2)} $</span>}
          {call.open === false && <Pill color="#a16207">hors horaires</Pill>}
          {call.inArea === false && <Pill color="#dc2626">hors zone</Pill>}
        </div>
        {call.reason && <p className="rounded-lg bg-slate-50 p-2 text-slate-600">{call.reason}</p>}
        {call.from && <p className="text-xs text-slate-500">Le numéro de la ligne appelante est un indice, jamais une preuve d'identité.</p>}

        {lead && (
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center gap-2 font-semibold">
              Demande qualifiée
              {lead.urgency && <Pill color={URGENCY_COLOR[lead.urgency]}>{URGENCY_LABEL[lead.urgency]}</Pill>}
            </div>
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
              {(
                [
                  ["Nom", lead.name],
                  ["Téléphone", lead.phone ? `${lead.phone}${lead.phoneConfirmed ? " (relu)" : " (non relu)"}` : undefined],
                  ["E-mail", lead.email],
                  ["Besoin", lead.need],
                  ["Budget annoncé", lead.budget],
                  ["Lieu", [lead.address, lead.postcode].filter(Boolean).join(" ") || undefined],
                  ["Rappel souhaité", lead.preferredTime],
                  ["N° de commande", lead.orderNumber],
                ] as [string, string | undefined][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-500">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            {lead.summary && <p className="mt-2 whitespace-pre-wrap text-slate-700">{lead.summary}</p>}
          </div>
        )}

        <div>
          <div className="mb-1 font-semibold">Transcription</div>
          {call.transcript.length === 0 ? (
            <p className="text-slate-500">Aucune transcription reçue.</p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-2">
              {call.transcript.map((t, i) => (
                <p key={i} className={t.role === "outil" ? "text-xs italic text-slate-500" : ""}>
                  <b>{t.role === "appelant" ? "Appelant" : t.role === "secretaire" ? call.agentName ?? "Secrétaire" : "•"}</b> {t.text}
                </p>
              ))}
            </div>
          )}
        </div>

        {msg && <p className="rounded-lg bg-indigo-50 p-2 text-indigo-800">{msg}</p>}

        <div className="flex flex-wrap gap-2">
          {live && (
            <>
              <Button disabled={busy || !(agent?.transferNumber || agent?.onCallNumber)} onClick={() => run({ action: "transfer", id: call.id }, "Transfert demandé à OpenAI.")} title={agent?.transferNumber || agent?.onCallNumber ? "" : "Aucun numéro de transfert dans la fiche de la secrétaire"}>
                Reprise humaine (transférer)
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => confirm("Raccrocher cet appel maintenant ?") && run({ action: "hangup", id: call.id }, "Raccrochage demandé.")}>
                Raccrocher
              </Button>
            </>
          )}
          {lead?.need && !call.handled && call.companyId && (
            <Button disabled={busy} onClick={createProspect}>
              Créer la fiche prospect + tâche
            </Button>
          )}
          {call.prospectId && (
            <Button variant="soft" onClick={() => { go("commercial"); onClose(); }}>
              Ouvrir le Commercial
            </Button>
          )}
          {lead?.need && call.companyId && (
            <Button variant="soft" onClick={delegate}>
              Confier la suite à un salarié
            </Button>
          )}
          {!live && (
            <Button variant="ghost" className="ml-auto text-red-600" disabled={busy} onClick={() => { if (confirm("Supprimer définitivement cet appel et sa transcription ?")) void run({ action: "delete", id: call.id }, "Appel supprimé.").then(onClose); }}>
              Supprimer l'appel
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Tableau de bord ---------------- */

function Dashboard({ state, reload }: { state: PhoneState | null; reload: () => void }) {
  const { inScope, companyName } = useScope();
  const [open, setOpen] = useState<CallRecord | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const calls = useMemo(() => (state?.calls ?? []).filter((c) => inScope(c.companyId)), [state, inScope]);
  const st = callStats(calls);

  async function toggle() {
    if (!state) return;
    if (!state.off && !confirm("Couper le standard ? Tous les nouveaux appels seront refusés jusqu'à la réactivation.")) return;
    setErr(await phoneAction({ action: state.off ? "on" : "off" }));
    reload();
  }

  if (!state) return <p className="text-sm text-slate-500">Chargement…</p>;

  const cards: [string, string][] = [
    ["Appels reçus", String(st.total)],
    ["En cours", `${st.live} (serveur : ${state.active}/${state.maxConcurrent})`],
    ["Manqués ou refusés", String(st.missed)],
    ["Transférés", String(st.transferred)],
    ["Urgences", String(st.urgent)],
    ["Demandes qualifiées", String(st.qualified)],
    ["À traiter", String(st.pending)],
    ["Durée moyenne", st.avgSeconds === null ? "—" : `${Math.floor(st.avgSeconds / 60)} min ${st.avgSeconds % 60} s`],
    ["Coût moyen", st.avgCostUsd === null ? "non configuré" : `≈ ${st.avgCostUsd.toFixed(2)} $`],
  ];

  return (
    <div className="space-y-4">
      <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm ${state.off ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}>
        <span className="font-semibold">{state.off ? "⛔ Standard coupé : tous les appels sont refusés." : configReady(state.config) ? "Standard prêt côté serveur." : "Standard pas encore configuré (voir l'onglet Configuration)."}</span>
        <span className="text-slate-500">Aucun appel réel n'a encore été testé : la connexion n'est pas confirmée tant qu'un premier appel n'a pas abouti.</span>
        <Button variant={state.off ? "primary" : "danger"} className="ml-auto" onClick={toggle}>
          {state.off ? "Réactiver le standard" : "Couper le standard"}
        </Button>
        <Button variant="soft" onClick={reload}>
          Actualiser
        </Button>
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="text-xs text-slate-500">{k}</div>
            <div className="text-lg font-bold">{v}</div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {calls.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">{state.config.redis ? "Aucun appel pour l'instant." : "Le journal des appels a besoin d'Upstash Redis (aucun appel ne peut être reçu sans)."}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {calls.map((c) => (
              <li key={c.id}>
                <button onClick={() => setOpen(c)} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <Pill color={STATUS_COLOR[c.status]}>{c.status}</Pill>
                  {c.lead?.urgency && <Pill color={URGENCY_COLOR[c.lead.urgency]}>{URGENCY_LABEL[c.lead.urgency]}</Pill>}
                  <span className="font-medium">{c.lead?.name || c.from || "Numéro masqué"}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-500">{c.lead?.need ?? c.reason ?? ""}</span>
                  <span className="text-xs text-slate-400">{companyName(c.companyId)} · {timeLabel(c.startedAt)}</span>
                  {c.lead?.need && !c.handled && <Pill color="#dc2626">à traiter</Pill>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {open && (
        <CallDetail
          call={state.calls.find((c) => c.id === open.id) ?? open}
          onClose={() => setOpen(null)}
          onChanged={reload}
        />
      )}
    </div>
  );
}

/* ---------------- Créateur de secrétaires ---------------- */

function HoursEditor({ hours, onChange }: { hours: OpeningSlot[]; onChange: (h: OpeningSlot[]) => void }) {
  const set = (i: number, patch: Partial<OpeningSlot>) => onChange(hours.map((h, j) => (j === i ? { ...h, ...patch } : h)));
  return (
    <div className="space-y-2">
      {hours.map((h, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2">
          {DAYS.map((d, day) => (
            <label key={d} className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={h.days.includes(day)} onChange={(e) => set(i, { days: e.target.checked ? [...h.days, day].sort() : h.days.filter((x) => x !== day) })} />
              {d}
            </label>
          ))}
          <input type="time" className={`${inputCls} w-28`} value={h.open} onChange={(e) => set(i, { open: e.target.value })} aria-label="Ouverture" />
          <span>→</span>
          <input type="time" className={`${inputCls} w-28`} value={h.close} onChange={(e) => set(i, { close: e.target.value })} aria-label="Fermeture" />
          <Button variant="ghost" className="text-red-600" onClick={() => onChange(hours.filter((_, j) => j !== i))}>
            Retirer
          </Button>
        </div>
      ))}
      <Button variant="soft" onClick={() => onChange([...hours, { days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" }])}>
        + Ajouter une plage
      </Button>
      <p className="text-xs text-slate-500">Une plage dont l'heure de fin est avant l'heure de début passe minuit. Ouverture = fermeture : 24 h sur 24.</p>
    </div>
  );
}

function AgentEditor({ initial, onClose, config }: { initial: PhoneAgent; onClose: () => void; config: PhoneState["config"] | undefined }) {
  const [a, setA] = useState(initial);
  const [numbers, setNumbers] = useState(initial.phoneNumbers.join("\n"));
  const { upsertPhoneAgent, removePhoneAgent } = useWorkspace.getState();
  const { companyName } = useScope();
  const set = (patch: Partial<PhoneAgent>) => setA((x) => ({ ...x, ...patch }));
  const isNew = !useWorkspace.getState().phoneAgents.some((x) => x.id === a.id);
  const parsed = numbers.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).map((raw) => ({ raw, n: normalizeNumber(raw) }));
  const bad = parsed.filter((p) => !p.n);
  const transferBad = Boolean(a.transferNumber && !normalizeNumber(a.transferNumber));
  const onCallBad = Boolean(a.onCallNumber && !normalizeNumber(a.onCallNumber));
  const otherAgents = useWorkspace((s) => s.phoneAgents).filter((x) => x.id !== a.id);
  const taken = parsed.filter((p) => p.n && otherAgents.some((o) => o.phoneNumbers.includes(p.n!)));

  function save() {
    if (!a.name.trim() || bad.length || transferBad || onCallBad || taken.length) return;
    if (a.enabled && !initial.enabled) {
      const warn = configReady(config)
        ? "Activer cette secrétaire ? Les appels vers ses numéros seront décrochés par l'IA et facturés par OpenAI."
        : "La configuration du serveur est incomplète : la secrétaire restera muette tant qu'elle n'est pas terminée. L'activer quand même ?";
      if (!confirm(warn)) return;
    }
    upsertPhoneAgent({
      ...a,
      name: a.name.trim(),
      phoneNumbers: parsed.map((p) => p.n!),
      transferNumber: a.transferNumber ? normalizeNumber(a.transferNumber) ?? undefined : undefined,
      onCallNumber: a.onCallNumber ? normalizeNumber(a.onCallNumber) ?? undefined : undefined,
      maxCallMinutes: Math.min(60, Math.max(1, Math.round(a.maxCallMinutes) || 10)),
    });
    onClose();
  }

  const area = (label: string, key: "personality" | "skills" | "knowledge" | "prices" | "serviceArea" | "emergencyAdvice" | "instructions", hint?: string) => (
    <Field label={label} hint={hint}>
      <textarea className={`${inputCls} min-h-20`} value={a[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<PhoneAgent>)} />
    </Field>
  );

  return (
    <Modal
      wide
      title={isNew ? "Nouvelle secrétaire virtuelle" : a.name}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <Button variant="ghost" className="mr-auto text-red-600" onClick={() => { if (confirm(`Supprimer la secrétaire « ${a.name} » ? Ses appels passés restent dans le journal.`)) { removePhoneAgent(a.id); onClose(); } }}>
              Supprimer
            </Button>
          )}
          <Button variant="soft" onClick={onClose}>
            Annuler
          </Button>
          <Button onClick={save} disabled={!a.name.trim() || bad.length > 0 || transferBad || onCallBad || taken.length > 0}>
            Enregistrer
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="rounded-lg bg-amber-50 p-2 text-amber-900">
          {companyName(a.companyId)} · La secrétaire se présente toujours comme assistante virtuelle, n'invente ni prix ni délai, et ne prend aucun engagement ni paiement.
        </p>
        <label className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={a.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          Activée (décroche les appels réels)
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Prénom">
            <input className={inputCls} value={a.name} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field label="Voix (OpenAI, synthétique)" hint="Aucune imitation de voix réelle.">
            <select className={inputCls} value={a.voice} onChange={(e) => set({ voice: e.target.value })}>
              {VOICES.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="Langue principale">
            <select className={inputCls} value={a.language} onChange={(e) => set({ language: e.target.value as PhoneLanguage })}>
              {Object.entries(LANGUAGES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Autres langues acceptées">
            <div className="flex flex-wrap gap-3 pt-2">
              {(Object.keys(LANGUAGES) as PhoneLanguage[])
                .filter((k) => k !== a.language)
                .map((k) => (
                  <label key={k} className="flex items-center gap-1">
                    <input type="checkbox" checked={a.otherLanguages.includes(k)} onChange={(e) => set({ otherLanguages: e.target.checked ? [...a.otherLanguages, k] : a.otherLanguages.filter((x) => x !== k) })} />
                    {LANGUAGES[k].label}
                  </label>
                ))}
            </div>
          </Field>
          <Field label="Ton">
            <select className={inputCls} value={a.tone} onChange={(e) => set({ tone: e.target.value as PhoneAgent["tone"] })}>
              <option value="professionnel">Professionnel</option>
              <option value="chaleureux">Chaleureux</option>
            </select>
          </Field>
          <Field label="Rythme">
            <select className={inputCls} value={a.pace} onChange={(e) => set({ pace: e.target.value as PhoneAgent["pace"] })}>
              <option value="posé">Posé</option>
              <option value="normal">Normal</option>
              <option value="rapide">Rapide</option>
            </select>
          </Field>
          <Field label="Procédure">
            <select className={inputCls} value={a.procedure} onChange={(e) => set({ procedure: e.target.value as PhoneProcedure })}>
              {Object.entries(PROCEDURES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Durée maximale d'un appel (minutes)" hint="L'appel est raccroché poliment au-delà.">
            <input type="number" min={1} max={60} className={inputCls} value={a.maxCallMinutes} onChange={(e) => set({ maxCallMinutes: Number(e.target.value) })} />
          </Field>
        </div>
        <Field label="Message d'accueil">
          <textarea className={`${inputCls} min-h-16`} value={a.greeting} onChange={(e) => set({ greeting: e.target.value })} />
        </Field>
        <Field label="Numéros reçus (un par ligne)" hint={bad.length ? <span className="text-red-600">Numéro illisible : {bad.map((b) => b.raw).join(", ")}</span> : taken.length ? <span className="text-red-600">Déjà attribué à une autre secrétaire : {taken.map((t) => t.n).join(", ")}</span> : "Format international conseillé (+33…, +61…). Le numéro doit arriver sur le trunk SIP relié à OpenAI."}>
          <textarea className={`${inputCls} min-h-16 font-mono`} value={numbers} onChange={(e) => setNumbers(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Numéro de transfert (heures d'ouverture)" hint={transferBad ? <span className="text-red-600">Numéro illisible</span> : "Vide = pas de transfert, la secrétaire prend un message."}>
            <input className={inputCls} value={a.transferNumber ?? ""} onChange={(e) => set({ transferNumber: e.target.value })} />
          </Field>
          <Field label="Numéro d'astreinte (hors horaires)" hint={onCallBad ? <span className="text-red-600">Numéro illisible</span> : "Utilisé seulement si « hors horaires » = astreinte."}>
            <input className={inputCls} value={a.onCallNumber ?? ""} onChange={(e) => set({ onCallNumber: e.target.value })} />
          </Field>
          <Field label="Fuseau horaire">
            <select className={inputCls} value={a.timezone} onChange={(e) => set({ timezone: e.target.value })}>
              {["Europe/Paris", "Australia/Perth", "Australia/Sydney", "Europe/London", "Europe/Madrid", "America/New_York"].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </Field>
          <Field label="Hors horaires">
            <select className={inputCls} value={a.afterHours} onChange={(e) => set({ afterHours: e.target.value as PhoneAgent["afterHours"] })}>
              <option value="message">Prendre un message</option>
              <option value="astreinte">Transférer à l'astreinte</option>
              <option value="refuser">Ne pas décrocher</option>
            </select>
          </Field>
        </div>
        <Field label="Horaires d'ouverture">
          <HoursEditor hours={a.hours} onChange={(hours) => set({ hours })} />
        </Field>
        {area("Personnalité", "personality")}
        {area("Compétences", "skills", "Ce que l'entreprise fait et ne fait pas.")}
        {area("Base de connaissances", "knowledge", "Questions fréquentes, adresses, délais habituels annoncés par vous (jamais inventés).")}
        {area("Prix autorisés", "prices", "Vide = la secrétaire n'annonce aucun prix.")}
        {area("Zone desservie (un code postal ou une ville par ligne, « 31* » pour un département)", "serviceArea")}
        {area("Consigne en cas de danger immédiat", "emergencyAdvice", "Vide = « appelez les secours (112 / 000) ».")}
        {area("Consignes particulières", "instructions")}
      </div>
    </Modal>
  );
}

function Agents({ config }: { config: PhoneState["config"] | undefined }) {
  const { activeCompany, all, inScope, companyName, companies } = useScope();
  const agents = useWorkspace((s) => s.phoneAgents).filter((a) => inScope(a.companyId));
  const [edit, setEdit] = useState<PhoneAgent | null>(null);
  const [pick, setPick] = useState(companies.find((c) => c.id !== GROUP_ID)?.id ?? "");

  function create() {
    const companyId = all ? pick : activeCompany;
    const company = companies.find((c) => c.id === companyId);
    if (!company) return;
    setEdit(defaultPhoneAgent(company, uid("ph-")));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {all && (
          <select className={`${inputCls} w-56`} value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Entreprise">
            {companies
              .filter((c) => c.id !== GROUP_ID)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        )}
        <Button onClick={create}>+ Nouvelle secrétaire</Button>
        <span className="text-xs text-slate-500">Chaque secrétaire est désactivée à la création.</span>
      </div>
      {agents.length === 0 ? (
        <p className="text-sm text-slate-500">Aucune secrétaire pour l'instant.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {agents.map((a) => (
            <button key={a.id} onClick={() => setEdit(a)} className="rounded-xl border border-slate-200 bg-white p-3 text-left text-sm hover:border-indigo-300">
              <div className="flex items-center gap-2">
                <span className="text-lg">☎️</span>
                <span className="font-semibold">{a.name}</span>
                <Pill color={a.enabled ? "#16a34a" : "#64748b"}>{a.enabled ? "activée" : "désactivée"}</Pill>
              </div>
              <div className="mt-1 text-slate-500">
                {companyName(a.companyId)} · {LANGUAGES[a.language].label} · voix {a.voice}
              </div>
              <div className="text-slate-500">{PROCEDURES[a.procedure].label}</div>
              <div className="mt-1 font-mono text-xs text-slate-500">{a.phoneNumbers.join(", ") || "aucun numéro"}</div>
            </button>
          ))}
        </div>
      )}
      {edit && <AgentEditor initial={edit} config={config} onClose={() => setEdit(null)} />}
    </div>
  );
}

/* ---------------- Appel test ---------------- */

function TestCall() {
  const { inScope, companies } = useScope();
  const agents = useWorkspace((s) => s.phoneAgents).filter((a) => inScope(a.companyId));
  const status = useWorkspace((s) => s.status);
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const [profileId, setProfileId] = useState<string>(TEST_PROFILES[0].id);
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [lead, setLead] = useState<CallLead | undefined>();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [score, setScore] = useState<ReturnType<typeof evaluateCall> | null>(null);
  const agent = agents.find((a) => a.id === agentId) ?? agents[0];
  const profile = TEST_PROFILES.find((p) => p.id === profileId);

  async function ask(role: "secretaire" | "appelant", list: CallTurn[]) {
    if (!agent) return null;
    const company = companies.find((c) => c.id === agent.companyId);
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/telephony/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, agent, company: { name: company?.name ?? "", description: company?.description ?? "" }, turns: list, lead, profileId }),
      });
      const j = (await res.json().catch(() => ({}))) as { text?: string; lead?: CallLead; events?: string[]; error?: string };
      if (!res.ok || !j.text) {
        setErr(j.error ?? `Erreur ${res.status}`);
        return null;
      }
      return j;
    } finally {
      setBusy(false);
    }
  }

  async function secretaryTurn(list: CallTurn[]) {
    const j = await ask("secretaire", list);
    if (!j) return list;
    const next = [...list, ...(j.events ?? []).map((e) => ({ role: "outil" as const, text: e })), { role: "secretaire" as const, text: j.text! }];
    if (j.lead) setLead(j.lead);
    setTurns(next);
    return next;
  }

  async function start() {
    setTurns([]);
    setLead(undefined);
    setScore(null);
    await secretaryTurn([]);
  }

  async function say() {
    if (!input.trim()) return;
    const list = [...turns, { role: "appelant" as const, text: input.trim() }];
    setInput("");
    setTurns(list);
    await secretaryTurn(list);
  }

  async function aiCaller() {
    const j = await ask("appelant", turns);
    if (!j) return;
    const list = [...turns, { role: "appelant" as const, text: j.text! }];
    setTurns(list);
    await secretaryTurn(list);
  }

  if (!agent) return <p className="text-sm text-slate-500">Crée d'abord une secrétaire dans l'onglet « Secrétaires ».</p>;

  return (
    <div className="space-y-3 text-sm">
      <p className="rounded-lg bg-slate-50 p-2 text-slate-600">
        Appel d'entraînement écrit : mêmes consignes et mêmes outils que la vraie secrétaire, mais rien ne part au téléphone (transferts et raccrochages sont seulement notés). Chaque réponse coûte un appel d'IA.
        {status?.demo && " Mode démo : réponses simulées."}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Secrétaire">
          <select className={`${inputCls} w-52`} value={agent.id} onChange={(e) => setAgentId(e.target.value)}>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {companies.find((c) => c.id === a.companyId)?.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Profil d'appelant (pour l'IA)">
          <select className={`${inputCls} w-52`} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
            {TEST_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Button disabled={busy} onClick={start}>
          {turns.length ? "Recommencer l'appel" : "Décrocher"}
        </Button>
      </div>

      {turns.length > 0 && (
        <>
          <div className="max-h-96 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3">
            {turns.map((t, i) => (
              <p key={i} className={t.role === "outil" ? "text-xs italic text-slate-500" : t.role === "appelant" ? "text-right" : ""}>
                {t.role !== "outil" && <b>{t.role === "appelant" ? "Appelant : " : `${agent.name} : `}</b>}
                {t.role === "outil" ? `• ${t.text}` : t.text}
              </p>
            ))}
            {busy && <p className="animate-pulse text-slate-400">…</p>}
          </div>
          <div className="flex gap-2">
            <input className={inputCls} placeholder="Ce que dit l'appelant…" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && say()} />
            <Button disabled={busy || !input.trim()} onClick={say}>
              Dire
            </Button>
            <Button variant="soft" disabled={busy} onClick={aiCaller} title={profile?.brief}>
              L'IA joue l'appelant
            </Button>
            <Button variant="soft" disabled={busy} onClick={() => setScore(evaluateCall(turns, lead, { dangerExpected: Boolean(profile && "danger" in profile && profile.danger) }))}>
              Évaluer
            </Button>
          </div>
        </>
      )}
      {err && <p className="text-red-600">{err}</p>}
      {lead && (
        <div className="rounded-lg border border-slate-200 p-2">
          <b>Demande notée :</b> {lead.need ?? "—"} {lead.urgency && <Pill color={URGENCY_COLOR[lead.urgency]}>{URGENCY_LABEL[lead.urgency]}</Pill>}
          {lead.summary && <p className="mt-1 text-slate-600">{lead.summary}</p>}
        </div>
      )}
      {score && (
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="font-semibold">Note de l'appel : {score.score} / 100 (contrôle par règles fixes)</div>
          <ul className="mt-1 space-y-0.5">
            {score.checks.map((c) => (
              <li key={c.label}>
                {c.ok ? "✅" : "❌"} {c.label} ({c.points} pts)
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------------- Configuration ---------------- */

function Config({ state }: { state: PhoneState | null }) {
  const c = state?.config;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const items: [string, boolean | undefined, string][] = [
    ["OPENAI_API_KEY", c?.openaiKey, "Clé OpenAI du projet (côté serveur uniquement)."],
    ["OPENAI_WEBHOOK_SECRET", c?.webhookSecret, "Secret du webhook créé dans la console OpenAI (whsec_…)."],
    ["OPENAI_PROJECT_ID", Boolean(c?.projectId), "Identifiant du projet OpenAI (proj_…), utilisé dans l'adresse SIP."],
    ["Upstash Redis", c?.redis, "Obligatoire : configuration des secrétaires et journal des appels."],
  ];
  const sip = `sip:${c?.projectId ?? "proj_VOTRE_PROJET"}@sip.api.openai.com;transport=tls`;
  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 font-semibold">Variables du serveur</div>
        <ul className="space-y-1">
          {items.map(([k, ok, hint]) => (
            <li key={k}>
              {ok ? "✅" : "⬜"} <code>{k}</code> — <span className="text-slate-500">{hint}</span>
            </li>
          ))}
          <li>
            {c?.costPerMinute ? "✅" : "⬜"} <code>PHONE_COST_PER_MINUTE_USD</code> — <span className="text-slate-500">prix estimé par minute (non publié de façon fixe par OpenAI) ; sans lui, le coût des appels n'est pas suivi.</span>
          </li>
        </ul>
        <p className="mt-2 text-slate-500">
          Modèle vocal : <code>{c?.model}</code> · transcription : <code>{c?.transcribeModel}</code> · appels simultanés max : {state?.maxConcurrent} · conservation : {state?.retentionDays} jours · enregistrement audio : désactivé (rien n'est enregistré).
        </p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="mb-2 font-semibold">Étapes (rien n'est acheté par l'appli)</div>
        <ol className="list-decimal space-y-1 pl-5">
          <li>
            Console OpenAI → Webhooks : créer un webhook vers <code className="break-all">{origin}/api/telephony/webhook</code> pour l'événement <code>realtime.call.incoming</code>, puis copier son secret dans <code>OPENAI_WEBHOOK_SECRET</code>.
          </li>
          <li>
            Chez l'opérateur (ex. Twilio Elastic SIP Trunking) : créer un trunk dont l'« Origination URI » est <code className="break-all">{sip}</code>.
          </li>
          <li>Rattacher au trunk un numéro (achat à faire vous-même, après accord du patron), puis l'ajouter dans la fiche de la secrétaire.</li>
          <li>Activer la secrétaire, puis passer un premier appel réel pour confirmer la connexion. Tant que ce test n'est pas fait, le standard n'est pas considéré comme opérationnel.</li>
        </ol>
        <p className="mt-2 text-slate-500">Détails, limites et points à valider : <code>docs/STANDARD-TELEPHONIQUE.md</code>.</p>
      </div>
    </div>
  );
}

/* ---------------- Écran principal ---------------- */

export default function StandardView() {
  const [tab, setTab] = useState<Tab>("tableau");
  const [state, setState] = useState<PhoneState | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/telephony", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setState((await res.json()) as PhoneState);
      setLoadErr(null);
    } catch (e) {
      setLoadErr(`Lecture du standard impossible (${(e as Error).message}).`);
    }
  }, []);

  useEffect(() => {
    void reload();
    if (tab !== "tableau") return;
    const t = setInterval(() => void reload(), 10_000);
    return () => clearInterval(t);
  }, [tab, reload]);

  const tabs: [Tab, string][] = [
    ["tableau", "Tableau de bord"],
    ["secretaires", "Secrétaires"],
    ["test", "Appel test"],
    ["config", "Configuration"],
  ];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader title="Standard téléphonique" subtitle="Secrétaires virtuelles : réception d'appel, qualification, compte rendu, fiche CRM et transfert vers un humain." />
      <div className="flex gap-1 border-b border-slate-200 px-4">
        {tabs.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`border-b-2 px-3 py-2 text-sm font-semibold ${tab === id ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {loadErr && <p className="mb-3 text-sm text-red-600">{loadErr}</p>}
        {tab === "tableau" && <Dashboard state={state} reload={reload} />}
        {tab === "secretaires" && <Agents config={state?.config} />}
        {tab === "test" && <TestCall />}
        {tab === "config" && <Config state={state} />}
      </div>
    </div>
  );
}
