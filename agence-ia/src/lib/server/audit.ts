import "server-only";
import { clientIp } from "./auth";
import { kvPushCapped, kvRange } from "./kv";

/**
 * Journal d'audit : chaque action sensible est notée (qui, quoi, quand, d'où).
 * Les entrées ne sont jamais modifiées par l'appli ; seules les 2 000 plus récentes sont gardées.
 * Aucune donnée secrète (mot de passe, clé, contenu de message) n'y est écrite.
 */

export const AUDIT_KEY = "agence:audit";
const KEEP = 2000;

export type AuditType =
  | "login.ok"
  | "login.fail"
  | "login.locked"
  | "logout"
  | "halt.on"
  | "halt.off"
  | "phone.on"
  | "phone.off"
  | "phone.transfer"
  | "phone.hangup"
  | "phone.rejected"
  | "phone.delete"
  | "webhook.invalid"
  | "budget.blocked"
  | "backup.create"
  | "backup.restore"
  | "backup.auto"
  | "workspace.rejected"
  | "request.blocked";

export interface AuditEvent {
  at: number;
  type: AuditType;
  detail: string;
  ip?: string;
  ua?: string;
}

export async function audit(type: AuditType, detail: string, request?: Request): Promise<void> {
  const event: AuditEvent = { at: Date.now(), type, detail: detail.slice(0, 300) };
  if (request) {
    event.ip = clientIp(request.headers);
    event.ua = request.headers.get("user-agent")?.slice(0, 120) ?? undefined;
  }
  try {
    await kvPushCapped(AUDIT_KEY, event, KEEP);
  } catch (err) {
    // le journal ne doit jamais bloquer l'action elle-même
    console.error("[audit] écriture impossible", err);
  }
}

export async function readAudit(limit = 200): Promise<AuditEvent[]> {
  return kvRange<AuditEvent>(AUDIT_KEY, Math.min(Math.max(limit, 1), KEEP));
}
