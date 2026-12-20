import { PROVIDERS } from "./models";
import type { Channel, Employee, ProviderId, StatusResponse } from "./types";

export interface Presence {
  dot: "on" | "busy" | "off" | "away";
  label: string;
}

/** Ce que le cerveau d'un salarié donne réellement : branché, remplacé ou en congé. */
export function brainState(e: Employee, status: StatusResponse | null): "ok" | "substitute" | "off" | "unknown" {
  if (!status) return "unknown";
  if (status.demo) return "ok";
  if (status.providers[e.provider]) return "ok";
  return (Object.keys(status.providers) as ProviderId[]).some((p) => status.providers[p]) ? "substitute" : "off";
}

/** Statut affiché à côté d'un salarié, comme dans une vraie messagerie d'équipe. */
export function presenceOf(
  e: Employee,
  opts: { status: StatusResponse | null; typing: Record<string, string[]>; channels: Record<string, Channel>; now?: number },
): Presence {
  if (!e.active) return { dot: "off", label: "absent (désactivé)" };
  const brain = brainState(e, opts.status);
  if (brain === "off") return { dot: "off", label: `en congé — il lui faut ${PROVIDERS[e.provider].envKey}` };
  for (const [cid, ids] of Object.entries(opts.typing)) {
    if (ids.includes(e.id)) {
      const ch = opts.channels[cid];
      return { dot: "busy", label: ch?.kind === "meeting" ? "parle en réunion…" : "écrit…" };
    }
  }
  const inMeeting = Object.values(opts.channels).find((c) => c.meeting?.status === "running" && c.meeting.participants.includes(e.id));
  if (inMeeting) return { dot: "busy", label: inMeeting.meeting?.mode === "mission" ? "en mission" : "en réunion" };
  if (brain === "substitute") return { dot: "away", label: `remplacé (${PROVIDERS[e.provider].label} pas branché)` };
  const now = opts.now ?? Date.now();
  const slot = Math.floor(now / (20 * 60_000));
  const statuses = e.statuses.length ? e.statuses : ["disponible"];
  const pick = statuses[(slot + e.id.length) % statuses.length];
  return { dot: "on", label: pick };
}
