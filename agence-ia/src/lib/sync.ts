"use client";

import type { StatusResponse, WorkspaceData } from "./types";
import { snapshot, useWorkspace } from "@/store/workspace";
import { haltLocally } from "./orchestrator";

/**
 * Synchronisation optionnelle avec le serveur (Upstash Redis via Vercel).
 * Sans base configurée, tout reste dans ce navigateur.
 */

const DEBOUNCE = 1500;
let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let inflight = false;
/** Heure du serveur à la dernière synchro réussie (sert à repérer une restauration faite ailleurs) */
let baseTime = 0;

export async function refreshStatus(): Promise<StatusResponse | null> {
  try {
    const res = await fetch("/api/status", { cache: "no-store" });
    if (!res.ok) return null;
    const status = (await res.json()) as StatusResponse;
    const s = useWorkspace.getState();
    s.setStatus(status);
    // arrêt d'urgence enclenché depuis un autre appareil : on arrête aussi ici
    if (status.halted && !s.halted) haltLocally();
    return status;
  } catch {
    return null;
  }
}

async function pull(): Promise<"applied" | "empty" | "same" | "off"> {
  const res = await fetch("/api/workspace", { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { enabled: boolean; data?: WorkspaceData | null; serverTime?: number };
  if (!body.enabled) return "off";
  if (body.serverTime) baseTime = body.serverTime;
  if (!body.data) return "empty";
  const local = useWorkspace.getState();
  if ((body.data.updatedAt ?? 0) > (local.updatedAt ?? 0)) {
    local.replaceAll(body.data);
    return "applied";
  }
  return "same";
}

function hasDirty() {
  const d = useWorkspace.getState().dirty;
  return d.meta || d.memories || d.usage || d.channels.length > 0 || d.deleted.length > 0;
}

async function push() {
  if (inflight) return schedule();
  const s = useWorkspace.getState();
  // pas d'envoi au milieu d'une réponse : on attend qu'elle soit finie
  if (Object.values(s.typing).some((l) => l.length > 0)) return schedule();
  if (!hasDirty()) return;
  const dirty = s.dirty;
  s.clearDirty();
  inflight = true;
  s.setSync("saving");
  const snap = snapshot(s);
  const { messages, memories, usage, ...meta } = snap;
  const body: Record<string, unknown> = { deletedChannels: dirty.deleted };
  if (dirty.meta || dirty.channels.length) body.meta = meta;
  if (dirty.memories) body.memories = memories;
  if (dirty.usage) body.usage = usage;
  if (dirty.channels.length) {
    body.messages = Object.fromEntries(dirty.channels.filter((id) => messages[id]).map((id) => [id, messages[id]]));
  }
  try {
    const res = await fetch("/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Base-Time": String(baseTime) },
      body: JSON.stringify(body),
    });
    if (res.status === 409) {
      // l'espace a été restauré depuis un autre appareil : la version du serveur fait foi
      await reloadFromServer();
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const ok = (await res.json().catch(() => null)) as { savedAt?: number } | null;
    if (ok?.savedAt) baseTime = ok.savedAt;
    useWorkspace.getState().setSync("saved", Date.now());
  } catch {
    // on remet les changements en attente pour le prochain essai
    const cur = useWorkspace.getState().dirty;
    useWorkspace.setState({
      dirty: {
        meta: cur.meta || dirty.meta,
        memories: cur.memories || dirty.memories,
        usage: cur.usage || dirty.usage,
        channels: Array.from(new Set([...cur.channels, ...dirty.channels])),
        deleted: Array.from(new Set([...cur.deleted, ...dirty.deleted])),
      },
    });
    useWorkspace.getState().setSync("error");
    setTimeout(schedule, 8000);
  } finally {
    inflight = false;
  }
}

/**
 * Recharge tout l'espace depuis le serveur et abandonne les changements locaux pas encore envoyés.
 * Utilisé après une restauration (ici ou sur un autre appareil).
 */
export async function reloadFromServer(): Promise<boolean> {
  try {
    const res = await fetch("/api/workspace", { cache: "no-store" });
    if (!res.ok) return false;
    const body = (await res.json()) as { enabled: boolean; data?: WorkspaceData | null; serverTime?: number };
    if (!body.enabled || !body.data) return false;
    if (body.serverTime) baseTime = body.serverTime;
    const s = useWorkspace.getState();
    s.replaceAll(body.data);
    s.clearDirty();
    s.setSync("saved", Date.now());
    return true;
  } catch {
    return false;
  }
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => void push(), DEBOUNCE);
}

export async function startSync() {
  if (started) return;
  started = true;
  // état du serveur (arrêt d'urgence partagé) vérifié toutes les 30 s quand la page est visible, et au retour sur la page
  setInterval(() => {
    if (document.visibilityState === "visible") void refreshStatus();
  }, 30_000);
  window.addEventListener("focus", () => void refreshStatus());
  const status = await refreshStatus();
  if (!status?.storage) {
    useWorkspace.getState().setSync("off");
    return;
  }
  try {
    const r = await pull();
    if (r === "empty") {
      // première fois : on envoie tout ce qui existe déjà dans ce navigateur
      const s = useWorkspace.getState();
      useWorkspace.setState({
        dirty: { meta: true, memories: true, usage: true, channels: Object.keys(s.channels), deleted: [] },
      });
    }
    useWorkspace.getState().setSync("idle");
  } catch {
    useWorkspace.getState().setSync("error");
  }

  useWorkspace.subscribe((s, prev) => {
    if (s.dirty !== prev.dirty && hasDirty()) schedule();
  });
  if (hasDirty()) schedule();

  window.addEventListener("focus", () => {
    if (hasDirty() || inflight) return;
    const s = useWorkspace.getState();
    if (Object.values(s.busy).some(Boolean)) return;
    pull().catch(() => undefined);
  });
  window.addEventListener("beforeunload", () => {
    if (hasDirty()) void push();
  });
}
