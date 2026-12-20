"use client";

import { useMemo, useState } from "react";
import { Avatar } from "./Avatar";
import { Button, Field, inputCls, Modal } from "./ui";
import { rosterFor, runMeeting } from "@/lib/orchestrator";
import { useUi } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

const MISSION_HELP =
  "Le chef de mission découpe le travail, chaque salarié livre sa partie, le contrôle qualité vérifie, puis tu reçois une livraison consolidée.";
const REUNION_HELP = "Tour de table : chacun donne son avis d'expert, on débat, puis un compte-rendu avec un plan d'action rempli dans Tâches.";

export default function MeetingDialog({ mode }: { mode: "reunion" | "mission" }) {
  const activeCompany = useWorkspace((s) => s.activeCompany);
  const employees = useWorkspace((s) => s.employees);
  const budgets = useWorkspace((s) => s.settings.budgets);
  const halted = useWorkspace((s) => s.halted);
  const createMeeting = useWorkspace((s) => s.createMeeting);
  const { openMeetingDialog, openChannel } = useUi();

  const roster = useMemo(() => rosterFor(activeCompany), [activeCompany]);
  const defaultLead = roster.find((r) => r.id === "leo")?.id ?? roster[0]?.id ?? "";
  const [agenda, setAgenda] = useState("");
  const [facilitator, setFacilitator] = useState(defaultLead);
  const [participants, setParticipants] = useState<string[]>([]);
  const [rounds, setRounds] = useState(1);

  const close = () => openMeetingDialog(null);
  const toggle = (id: string) => setParticipants((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const team = participants.filter((p) => p !== facilitator);
  const calls = mode === "mission" ? 3 + Math.max(team.length, 2) : 2 + team.length * rounds;

  function start() {
    if (!agenda.trim() || !facilitator) return;
    const finalParticipants = [facilitator, ...team];
    if (mode === "mission" && employees.elise && !finalParticipants.includes("elise") && roster.some((r) => r.id === "elise")) finalParticipants.push("elise");
    const id = createMeeting(activeCompany, { mode, agenda: agenda.trim(), facilitator, participants: finalParticipants, rounds });
    close();
    openChannel(id);
    void runMeeting(id);
  }

  return (
    <Modal
      title={mode === "mission" ? "🎯 Lancer une mission d'équipe" : "🗓️ Organiser une réunion"}
      onClose={close}
      wide
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Annuler
          </Button>
          <Button onClick={start} disabled={!agenda.trim() || !facilitator || (mode === "reunion" && team.length === 0) || halted}>
            {mode === "mission" ? "Lancer la mission" : "Démarrer la réunion"}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-slate-600">{mode === "mission" ? MISSION_HELP : REUNION_HELP}</p>
      <div className="space-y-4">
        <Field label={mode === "mission" ? "La mission" : "Ordre du jour"}>
          <textarea
            autoFocus
            rows={4}
            value={agenda}
            onChange={(e) => setAgenda(e.target.value)}
            className={inputCls}
            placeholder={
              mode === "mission"
                ? "Ex. Prépare le lancement de la nouvelle offre drone : page de vente, 3 Reels, une séquence de prospection et le devis type."
                : "Ex. Comment doubler les demandes de devis ce trimestre ?"
            }
          />
        </Field>
        <Field label={mode === "mission" ? "Chef de mission" : "Animateur"}>
          <select value={facilitator} onChange={(e) => setFacilitator(e.target.value)} className={inputCls}>
            {roster.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} — {r.role}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label={mode === "mission" ? "Équipe de la mission" : "Participants"}
          hint={mode === "mission" ? "Laisse vide pour que le chef choisisse parmi 3 personnes. Le contrôle qualité (Élise) est ajouté automatiquement." : undefined}
        >
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {roster
              .filter((r) => r.id !== facilitator)
              .map((r) => (
                <label
                  key={r.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-sm ${participants.includes(r.id) ? "border-indigo-400 bg-indigo-50" : "border-slate-200 hover:bg-slate-50"}`}
                >
                  <input type="checkbox" checked={participants.includes(r.id)} onChange={() => toggle(r.id)} className="accent-indigo-600" />
                  <Avatar employee={employees[r.id]} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{r.name}</span>
                    <span className="block truncate text-xs text-slate-500">{r.role}</span>
                  </span>
                </label>
              ))}
          </div>
        </Field>
        {mode === "reunion" && (
          <Field label="Nombre de tours de parole">
            <select value={rounds} onChange={(e) => setRounds(Number(e.target.value))} className={inputCls}>
              <option value={1}>1 tour (rapide)</option>
              <option value={2}>2 tours (débat)</option>
              <option value={3}>3 tours (approfondi)</option>
            </select>
          </Field>
        )}
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Environ {calls} réponses d&apos;IA.{budgets.perMeeting > 0 && ` Plafond de dépense pour cette séance : ${budgets.perMeeting} $ (modifiable dans Réglages).`} Tu peux tout arrêter à tout moment.
        </p>
      </div>
    </Modal>
  );
}
