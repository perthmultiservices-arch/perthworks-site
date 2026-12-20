"use client";

import { handleBossMessage, rosterFor } from "../orchestrator";
import type { Department } from "../types";
import { useWorkspace } from "@/store/workspace";

/**
 * Confie un travail à un salarié en message privé (c'est le patron qui clique :
 * l'appel d'IA passe par les budgets habituels). Rien n'est envoyé hors de l'appli.
 * Renvoie le canal ouvert, ou null si personne ne sert cette entreprise.
 */
export function askEmployee(companyId: string, preferred: string[], department: Department, text: string): { channelId: string; name: string } | null {
  const roster = rosterFor(companyId);
  const who = preferred.map((id) => roster.find((r) => r.id === id)).find(Boolean) ?? roster.find((r) => r.department === department);
  if (!who) return null;
  const channelId = useWorkspace.getState().openDm(companyId, who.id);
  void handleBossMessage(channelId, text);
  return { channelId, name: who.name };
}
