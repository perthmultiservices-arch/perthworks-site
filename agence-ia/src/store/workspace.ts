"use client";

import { create } from "zustand";
import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";
import {
  companyDocTemplate,
  createDefaultWorkspace,
  DEFAULT_SETTINGS,
  generalChannelId,
  makeGeneralChannel,
  WORKSPACE_VERSION,
} from "@/lib/defaults";
import { EMPLOYEES_ADDED_IN_VERSION } from "@/lib/defaults";
import { DEFAULT_EMPLOYEES } from "@/lib/employees";
import {
  GROUP_ID,
  type Channel,
  type Company,
  type Doc,
  type Employee,
  type MeetingInfo,
  type Memory,
  type Message,
  type PhoneAgent,
  type Prospect,
  type Quote,
  type Simulation,
  type Settings,
  type StatusResponse,
  type Task,
  type UsageRecord,
  type WorkspaceData,
} from "@/lib/types";

export const uid = (prefix = "") => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const MAX_LOCAL_MESSAGES = 500;
const MAX_USAGE = 5000;

/**
 * Sauvegarde locale « paresseuse » : pendant qu'un salarié écrit, on n'écrit
 * pas tout l'espace dans le navigateur à chaque mot, seulement 0,8 s après le calme.
 */
function lazyStorage<T>(): PersistStorage<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { name: string; value: StorageValue<T> } | null = null;
  const flush = () => {
    if (!pending) return;
    try {
      localStorage.setItem(pending.name, JSON.stringify(pending.value));
    } catch (err) {
      console.warn("Sauvegarde locale impossible (stockage plein ?)", err);
    }
    pending = null;
  };
  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
  return {
    getItem: (name) => {
      if (typeof window === "undefined") return null;
      try {
        const raw = localStorage.getItem(name);
        return raw ? (JSON.parse(raw) as StorageValue<T>) : null;
      } catch (err) {
        console.warn("Sauvegarde locale illisible, espace neuf chargé", err);
        return null;
      }
    },
    setItem: (name, value) => {
      pending = { name, value };
      clearTimeout(timer);
      timer = setTimeout(flush, 800);
    },
    removeItem: (name) => {
      if (typeof window !== "undefined") localStorage.removeItem(name);
    },
  };
}

export type SyncState = "off" | "idle" | "saving" | "saved" | "error";

interface Dirty {
  meta: boolean;
  memories: boolean;
  usage: boolean;
  channels: string[];
  deleted: string[];
}

interface RuntimeState {
  hydrated: boolean;
  activeCompany: string;
  status: StatusResponse | null;
  sync: SyncState;
  lastSaved?: number;
  /** salariés en train d'écrire, par canal */
  typing: Record<string, string[]>;
  /** canaux occupés (réponses en cours) */
  busy: Record<string, boolean>;
  /** arrêt d'urgence enclenché */
  halted: boolean;
  dirty: Dirty;
}

interface Actions {
  setStatus: (s: StatusResponse) => void;
  setSync: (s: SyncState, lastSaved?: number) => void;
  clearDirty: () => void;
  setTyping: (channelId: string, employeeId: string, on: boolean) => void;
  setBusy: (channelId: string, on: boolean) => void;
  setHalted: (on: boolean) => void;
  setActiveCompany: (id: string) => void;

  updateSettings: (patch: Partial<Settings>) => void;
  upsertCompany: (c: Company) => void;
  removeCompany: (id: string) => void;
  upsertEmployee: (e: Employee) => void;
  removeEmployee: (id: string) => void;

  createChannel: (companyId: string, name: string, topic?: string) => string;
  renameChannel: (id: string, name: string, topic?: string) => void;
  deleteChannel: (id: string) => void;
  openDm: (companyId: string, employeeId: string) => string;
  createMeeting: (companyId: string, info: Omit<MeetingInfo, "status">) => string;
  updateMeeting: (channelId: string, patch: Partial<MeetingInfo>) => void;
  setSummary: (channelId: string, summary: Channel["summary"]) => void;

  addMessage: (channelId: string, m: Message) => void;
  patchMessage: (channelId: string, id: string, patch: Partial<Message>) => void;
  deleteMessage: (channelId: string, id: string) => void;
  clearChannel: (channelId: string) => void;

  upsertDoc: (d: Doc) => void;
  removeDoc: (id: string) => void;

  addTasks: (tasks: Task[]) => void;
  patchTask: (id: string, patch: Partial<Task>) => void;
  removeTask: (id: string) => void;

  upsertProspect: (p: Prospect) => void;
  removeProspect: (id: string) => void;
  upsertQuote: (q: Quote) => void;
  removeQuote: (id: string) => void;
  upsertSimulation: (sim: Simulation) => void;
  removeSimulation: (id: string) => void;
  upsertPhoneAgent: (a: PhoneAgent) => void;
  removePhoneAgent: (id: string) => void;

  addMemories: (m: Memory[]) => void;
  patchMemory: (id: string, patch: Partial<Memory>) => void;
  removeMemory: (id: string) => void;

  recordUsage: (r: UsageRecord) => void;

  replaceAll: (data: WorkspaceData, opts?: { markDirty?: boolean }) => void;
  resetWorkspace: () => void;
}

export type Store = WorkspaceData & RuntimeState & Actions;

const emptyDirty = (): Dirty => ({ meta: false, memories: false, usage: false, channels: [], deleted: [] });

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
}
function dirtyMeta(s: Store): Partial<Store> {
  return { dirty: { ...s.dirty, meta: true }, updatedAt: Date.now() };
}
function dirtyChannel(s: Store, channelId: string, meta = false): Partial<Store> {
  const channels = s.dirty.channels.includes(channelId) ? s.dirty.channels : [...s.dirty.channels, channelId];
  return { dirty: { ...s.dirty, channels, meta: s.dirty.meta || meta }, updatedAt: Date.now() };
}
function dirtyMemories(s: Store): Partial<Store> {
  return { dirty: { ...s.dirty, memories: true }, updatedAt: Date.now() };
}

function touch(channels: Record<string, Channel>, id: string): Record<string, Channel> {
  const c = channels[id];
  return c ? { ...channels, [id]: { ...c, lastActivity: Date.now() } } : channels;
}

function slug(name: string) {
  return (
    name
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/^#/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "canal"
  );
}

type Persisted = WorkspaceData & { activeCompany?: string };

export const useWorkspace = create<Store>()(
  persist(
    (set, get) => ({
      ...createDefaultWorkspace(),
      hydrated: false,
      activeCompany: GROUP_ID,
      status: null,
      sync: "off",
      typing: {},
      busy: {},
      halted: false,
      dirty: emptyDirty(),

      setStatus: (status) => set({ status }),
      setSync: (sync, lastSaved) => set(lastSaved ? { sync, lastSaved } : { sync }),
      clearDirty: () => set({ dirty: emptyDirty() }),
      setTyping: (channelId, employeeId, on) =>
        set((s) => {
          const cur = s.typing[channelId] ?? [];
          const next = on ? Array.from(new Set([...cur, employeeId])) : cur.filter((x) => x !== employeeId);
          return { typing: { ...s.typing, [channelId]: next } };
        }),
      setBusy: (channelId, on) => set((s) => ({ busy: { ...s.busy, [channelId]: on } })),
      setHalted: (halted) => set({ halted }),
      setActiveCompany: (activeCompany) => set({ activeCompany }),

      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch }, ...dirtyMeta(s) })),

      upsertCompany: (c) =>
        set((s) => {
          const exists = s.companies.some((x) => x.id === c.id);
          if (exists) return { companies: s.companies.map((x) => (x.id === c.id ? c : x)), ...dirtyMeta(s) };
          const ch = makeGeneralChannel(c.id);
          return {
            companies: [...s.companies, c],
            channels: { ...s.channels, [ch.id]: ch },
            messages: { ...s.messages, [ch.id]: [] },
            docs: [...s.docs, companyDocTemplate(c)],
            ...dirtyChannel(s, ch.id, true),
          };
        }),
      removeCompany: (id) =>
        set((s) => {
          if (id === GROUP_ID) return {};
          const gone = Object.values(s.channels).filter((c) => c.companyId === id).map((c) => c.id);
          const channels = { ...s.channels };
          const messages = { ...s.messages };
          for (const cid of gone) {
            delete channels[cid];
            delete messages[cid];
          }
          return {
            companies: s.companies.filter((c) => c.id !== id),
            channels,
            messages,
            docs: s.docs.filter((d) => d.companyId !== id),
            tasks: s.tasks.filter((t) => t.companyId !== id),
            memories: s.memories.filter((m) => m.companyId !== id),
            // pièces commerciales et simulations conservées : rattachées au Groupe
            prospects: s.prospects.map((p) => (p.companyId === id ? { ...p, companyId: GROUP_ID } : p)),
            quotes: s.quotes.map((q) => (q.companyId === id ? { ...q, companyId: GROUP_ID } : q)),
            simulations: s.simulations.map((x) => (x.companyId === id ? { ...x, companyId: GROUP_ID } : x)),
            // une secrétaire d'une entreprise supprimée est désactivée et rattachée au Groupe
            phoneAgents: s.phoneAgents.map((x) => (x.companyId === id ? { ...x, companyId: GROUP_ID, enabled: false } : x)),
            activeCompany: s.activeCompany === id ? GROUP_ID : s.activeCompany,
            dirty: { ...s.dirty, meta: true, memories: true, deleted: [...s.dirty.deleted, ...gone] },
            updatedAt: Date.now(),
          };
        }),

      upsertEmployee: (e) =>
        set((s) => ({
          employees: { ...s.employees, [e.id]: e },
          employeeOrder: s.employeeOrder.includes(e.id) ? s.employeeOrder : [...s.employeeOrder, e.id],
          ...dirtyMeta(s),
        })),
      removeEmployee: (id) =>
        set((s) => {
          const employees = { ...s.employees };
          delete employees[id];
          return { employees, employeeOrder: s.employeeOrder.filter((x) => x !== id), ...dirtyMeta(s) };
        }),

      createChannel: (companyId, name, topic) => {
        const id = uid("c-");
        const now = Date.now();
        set((s) => ({
          channels: { ...s.channels, [id]: { id, companyId, name: slug(name), kind: "channel", topic, createdAt: now, lastActivity: now } },
          messages: { ...s.messages, [id]: [] },
          ...dirtyChannel(s, id, true),
        }));
        return id;
      },
      renameChannel: (id, name, topic) =>
        set((s) => {
          const c = s.channels[id];
          if (!c) return {};
          return { channels: { ...s.channels, [id]: { ...c, name: c.kind === "channel" ? slug(name) : name, topic } }, ...dirtyMeta(s) };
        }),
      deleteChannel: (id) =>
        set((s) => {
          const channels = { ...s.channels };
          const messages = { ...s.messages };
          delete channels[id];
          delete messages[id];
          return {
            channels,
            messages,
            dirty: { ...s.dirty, meta: true, channels: s.dirty.channels.filter((c) => c !== id), deleted: [...s.dirty.deleted, id] },
            updatedAt: Date.now(),
          };
        }),
      openDm: (companyId, employeeId) => {
        const id = `dm-${companyId}-${employeeId}`;
        if (!get().channels[id]) {
          const e = get().employees[employeeId];
          const now = Date.now();
          set((s) => ({
            channels: {
              ...s.channels,
              [id]: { id, companyId, name: e ? `${e.firstName} ${e.lastName}` : employeeId, kind: "dm", members: [employeeId], createdAt: now, lastActivity: now },
            },
            messages: { ...s.messages, [id]: s.messages[id] ?? [] },
            ...dirtyChannel(s, id, true),
          }));
        }
        return id;
      },
      createMeeting: (companyId, info) => {
        const id = uid(info.mode === "mission" ? "m-" : "r-");
        const now = Date.now();
        const first = info.agenda.split("\n")[0].trim();
        const title = first.length > 60 ? `${first.slice(0, 57).replace(/\s+\S*$/, "")}…` : first;
        set((s) => ({
          channels: {
            ...s.channels,
            [id]: {
              id,
              companyId,
              name: title || (info.mode === "mission" ? "mission" : "réunion"),
              kind: "meeting",
              members: info.participants,
              meeting: { ...info, status: "running" },
              createdAt: now,
              lastActivity: now,
            },
          },
          messages: { ...s.messages, [id]: [] },
          ...dirtyChannel(s, id, true),
        }));
        return id;
      },
      updateMeeting: (channelId, patch) =>
        set((s) => {
          const c = s.channels[channelId];
          if (!c?.meeting) return {};
          return { channels: { ...s.channels, [channelId]: { ...c, meeting: { ...c.meeting, ...patch } } }, ...dirtyMeta(s) };
        }),
      setSummary: (channelId, summary) =>
        set((s) => {
          const c = s.channels[channelId];
          if (!c) return {};
          return { channels: { ...s.channels, [channelId]: { ...c, summary } }, ...dirtyMeta(s) };
        }),

      addMessage: (channelId, m) =>
        set((s) => ({
          messages: { ...s.messages, [channelId]: [...(s.messages[channelId] ?? []), m].slice(-MAX_LOCAL_MESSAGES) },
          channels: touch(s.channels, channelId),
          ...dirtyChannel(s, channelId, true),
        })),
      patchMessage: (channelId, id, patch) =>
        set((s) => {
          const list = s.messages[channelId];
          if (!list) return {};
          const idx = list.findIndex((m) => m.id === id);
          if (idx < 0) return {};
          const next = list.slice();
          next[idx] = { ...next[idx], ...patch };
          return { messages: { ...s.messages, [channelId]: next }, ...dirtyChannel(s, channelId) };
        }),
      deleteMessage: (channelId, id) =>
        set((s) => ({
          messages: { ...s.messages, [channelId]: (s.messages[channelId] ?? []).filter((m) => m.id !== id) },
          ...dirtyChannel(s, channelId),
        })),
      clearChannel: (channelId) =>
        set((s) => {
          const c = s.channels[channelId];
          return {
            messages: { ...s.messages, [channelId]: [] },
            channels: c ? { ...s.channels, [channelId]: { ...c, summary: undefined } } : s.channels,
            ...dirtyChannel(s, channelId, true),
          };
        }),

      upsertDoc: (d) =>
        set((s) => {
          const exists = s.docs.some((x) => x.id === d.id);
          return { docs: exists ? s.docs.map((x) => (x.id === d.id ? d : x)) : [...s.docs, d], ...dirtyMeta(s) };
        }),
      removeDoc: (id) => set((s) => ({ docs: s.docs.filter((d) => d.id !== id), ...dirtyMeta(s) })),

      addTasks: (tasks) => set((s) => ({ tasks: [...s.tasks, ...tasks], ...dirtyMeta(s) })),
      patchTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)), ...dirtyMeta(s) })),
      removeTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id), ...dirtyMeta(s) })),

      upsertProspect: (p) => set((s) => ({ prospects: upsertById(s.prospects, { ...p, updatedAt: Date.now() }), ...dirtyMeta(s) })),
      removeProspect: (id) =>
        set((s) => ({
          prospects: s.prospects.filter((p) => p.id !== id),
          // les devis restent (pièces commerciales) : ils perdent seulement le lien
          quotes: s.quotes.map((q) => (q.prospectId === id ? { ...q, prospectId: undefined } : q)),
          ...dirtyMeta(s),
        })),
      upsertQuote: (q) => set((s) => ({ quotes: upsertById(s.quotes, { ...q, updatedAt: Date.now() }), ...dirtyMeta(s) })),
      removeQuote: (id) => set((s) => ({ quotes: s.quotes.filter((q) => q.id !== id), ...dirtyMeta(s) })),
      upsertSimulation: (sim) => set((s) => ({ simulations: upsertById(s.simulations, { ...sim, updatedAt: Date.now() }), ...dirtyMeta(s) })),
      removeSimulation: (id) => set((s) => ({ simulations: s.simulations.filter((x) => x.id !== id), ...dirtyMeta(s) })),
      upsertPhoneAgent: (a) => set((s) => ({ phoneAgents: upsertById(s.phoneAgents, { ...a, updatedAt: Date.now() }), ...dirtyMeta(s) })),
      removePhoneAgent: (id) => set((s) => ({ phoneAgents: s.phoneAgents.filter((x) => x.id !== id), ...dirtyMeta(s) })),

      addMemories: (m) => set((s) => ({ memories: [...s.memories, ...m], ...dirtyMemories(s) })),
      patchMemory: (id, patch) =>
        set((s) => ({
          memories: s.memories.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: Date.now() } : m)),
          ...dirtyMemories(s),
        })),
      removeMemory: (id) => set((s) => ({ memories: s.memories.filter((m) => m.id !== id), ...dirtyMemories(s) })),

      recordUsage: (r) =>
        set((s) => ({
          usage: [...s.usage, r].slice(-MAX_USAGE),
          dirty: { ...s.dirty, usage: true },
          updatedAt: Date.now(),
        })),

      replaceAll: (data, opts) =>
        set(() => ({
          ...migrate(data),
          dirty: opts?.markDirty
            ? { meta: true, memories: true, usage: true, channels: Object.keys(data.channels ?? {}), deleted: [] }
            : emptyDirty(),
          typing: {},
          busy: {},
        })),
      resetWorkspace: () =>
        set((s) => {
          const fresh = createDefaultWorkspace();
          const deleted = Object.keys(s.channels).filter((id) => !fresh.channels[id]);
          return {
            ...fresh,
            activeCompany: GROUP_ID,
            dirty: { meta: true, memories: true, usage: true, channels: Object.keys(fresh.channels), deleted },
          };
        }),
    }),
    {
      name: "agence-ia-workspace",
      version: WORKSPACE_VERSION,
      storage: lazyStorage<Persisted>(),
      partialize: (s): Persisted => ({
        version: s.version,
        updatedAt: s.updatedAt,
        settings: s.settings,
        companies: s.companies,
        employees: s.employees,
        employeeOrder: s.employeeOrder,
        channels: s.channels,
        messages: s.messages,
        docs: s.docs,
        tasks: s.tasks,
        memories: s.memories,
        usage: s.usage,
        prospects: s.prospects,
        quotes: s.quotes,
        simulations: s.simulations,
        phoneAgents: s.phoneAgents,
        activeCompany: s.activeCompany,
      }),
      migrate: (persisted) => persisted as Persisted,
      merge: (persisted, current) => {
        const p = persisted as Persisted | undefined;
        const data = migrate(p);
        const activeCompany = p?.activeCompany && data.companies.some((c) => c.id === p.activeCompany) ? p.activeCompany : GROUP_ID;
        return { ...current, ...data, activeCompany };
      },
      // la lecture locale est synchrone : on attend que le store soit créé avant de le marquer prêt
      onRehydrateStorage: () => () => {
        queueMicrotask(() => useWorkspace.setState({ hydrated: true }));
      },
    },
  ),
);

/**
 * Complète et met à niveau une sauvegarde (y compris celles d'une version précédente)
 * sans jamais perdre de données : ce qui n'avait pas d'entreprise va dans « Groupe ».
 */
export function migrate(data: Partial<WorkspaceData> | undefined): WorkspaceData {
  const base = createDefaultWorkspace();
  if (!data || typeof data !== "object" || !data.employees) return base;
  const now = Date.now();

  const companies = data.companies?.length ? data.companies : base.companies;
  const employees: Record<string, Employee> = { ...data.employees };
  const order = [...(data.employeeOrder ?? Object.keys(employees))];
  for (const def of DEFAULT_EMPLOYEES) {
    const e = employees[def.id];
    if (!e) {
      // nouveaux salariés arrivés avec une mise à jour
      if (!data.version || data.version < EMPLOYEES_ADDED_IN_VERSION) {
        employees[def.id] = structuredClone(def);
        order.push(def.id);
      }
      continue;
    }
    employees[def.id] = {
      ...def,
      ...e,
      objectives: e.objectives ?? def.objectives,
      kpis: e.kpis ?? def.kpis,
      tools: e.tools ?? def.tools,
      autonomy: e.autonomy ?? def.autonomy,
      webSearch: e.webSearch ?? def.webSearch,
    };
  }
  for (const id of Object.keys(employees)) {
    const e = employees[id];
    employees[id] = { ...e, objectives: e.objectives ?? [], kpis: e.kpis ?? [], tools: e.tools ?? [], autonomy: e.autonomy ?? "copilote" };
  }

  const channels: Record<string, Channel> = {};
  for (const [id, c] of Object.entries(data.channels ?? base.channels)) {
    channels[id] = { ...c, companyId: c.companyId ?? GROUP_ID };
  }
  const messages: Record<string, Message[]> = {};
  for (const [k, list] of Object.entries(data.messages ?? {})) {
    messages[k] = (list ?? []).map((m) => (m.status === "streaming" ? { ...m, status: "done" as const } : m));
  }
  // ancien canal « general » (v1) → reste en place, rattaché au Groupe
  for (const c of companies) {
    const gid = generalChannelId(c.id);
    if (!channels[gid]) {
      channels[gid] = makeGeneralChannel(c.id, now);
      messages[gid] = messages[gid] ?? [];
    }
  }
  for (const id of Object.keys(channels)) messages[id] = messages[id] ?? [];

  const docs = (data.docs ?? base.docs).map((d) => ({ ...d, companyId: d.companyId ?? GROUP_ID }));
  for (const c of companies) {
    if (c.id !== GROUP_ID && !docs.some((d) => d.companyId === c.id)) docs.push(companyDocTemplate(c, now));
  }

  return {
    version: WORKSPACE_VERSION,
    updatedAt: data.updatedAt ?? now,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}), budgets: { ...DEFAULT_SETTINGS.budgets, ...(data.settings?.budgets ?? {}) } },
    companies,
    employees,
    employeeOrder: Array.from(new Set(order)).filter((id) => employees[id]),
    channels,
    messages,
    docs,
    tasks: (data.tasks ?? []).map((t) => ({ ...t, companyId: t.companyId ?? GROUP_ID })),
    memories: (data.memories ?? []).map((m) => ({
      ...m,
      companyId: m.companyId ?? GROUP_ID,
      category: m.category ?? "autre",
      updatedAt: m.updatedAt ?? m.createdAt,
    })),
    usage: data.usage ?? [],
    prospects: (data.prospects ?? []).map((p) => ({ ...p, companyId: p.companyId ?? GROUP_ID, optOut: p.optOut ?? false, stage: p.stage ?? "nouveau" })),
    quotes: (data.quotes ?? []).map((q) => ({ ...q, companyId: q.companyId ?? GROUP_ID, lines: q.lines ?? [], discountBp: q.discountBp ?? 0, depositBp: q.depositBp ?? 0 })),
    simulations: (data.simulations ?? []).map((x) => ({ ...x, companyId: x.companyId ?? GROUP_ID })),
    phoneAgents: (data.phoneAgents ?? []).map((a) => ({ ...a, companyId: a.companyId ?? GROUP_ID, enabled: a.enabled ?? false, phoneNumbers: a.phoneNumbers ?? [], hours: a.hours ?? [], otherLanguages: a.otherLanguages ?? [] })),
  };
}

/** Données du workspace sans l'état d'exécution. */
export function snapshot(s: Store): WorkspaceData {
  return {
    version: s.version,
    updatedAt: s.updatedAt,
    settings: s.settings,
    companies: s.companies,
    employees: s.employees,
    employeeOrder: s.employeeOrder,
    channels: s.channels,
    messages: s.messages,
    docs: s.docs,
    tasks: s.tasks,
    memories: s.memories,
    usage: s.usage,
    prospects: s.prospects,
    quotes: s.quotes,
    simulations: s.simulations,
    phoneAgents: s.phoneAgents,
  };
}

/** Ce qu'une entreprise a le droit de voir : ses propres éléments + ceux du Groupe. */
export function visibleTo(companyId: string, itemCompanyId: string) {
  return itemCompanyId === companyId || itemCompanyId === GROUP_ID;
}
