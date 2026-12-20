"use client";

import { checkBudget, usageRecord } from "./budget";
import { isDuplicate, normalize, recall } from "./memory";
import { PROVIDERS } from "./models";
import {
  GROUP_ID,
  type Channel,
  type ChatHistoryItem,
  type ChatRequest,
  type Employee,
  type Memory,
  type MemoryCategory,
  type Message,
  type ProviderId,
  type RosterItem,
  type Task,
  type UsagePurpose,
  type UsageReport,
} from "./types";
import { uid, useWorkspace, visibleTo } from "@/store/workspace";

/**
 * Chef d'orchestre côté navigateur : qui répond, dans quel ordre, avec quel contexte,
 * réunions, missions, contre-expertise, mémoire automatique, résumés, budgets et arrêt d'urgence.
 */

const SEP = "\u0000";
const SUMMARY_TRIGGER = 60; // messages non résumés avant de résumer
const KEEP_RECENT = 25; // messages gardés tels quels après un résumé
const TEAM_WORDS = new Set(["equipe", "team", "tous", "tout-le-monde", "everyone"]);

const S = () => useWorkspace.getState();

/* ---------------- Arrêt d'urgence ---------------- */

/** Requêtes d'IA en cours → canal concerné */
const controllers = new Map<AbortController, string>();

/** Prévient le serveur : l'arrêt vaut alors pour tous les appareils et bloque aussi les appels directs. */
async function sendHalt(halted: boolean) {
  try {
    const res = await fetch("/api/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ halted }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Arrête tout dans cet onglet (sans prévenir le serveur). */
export function haltLocally() {
  const s = S();
  s.setHalted(true);
  for (const c of controllers.keys()) c.abort();
  controllers.clear();
  for (const ch of Object.values(s.channels)) {
    if (ch.meeting?.status === "running") s.updateMeeting(ch.id, { status: "stopped" });
  }
  useWorkspace.setState({ typing: {}, busy: {} });
}

/** Arrêt d'urgence : tout s'arrête ici tout de suite, puis sur le serveur et les autres appareils. */
export async function emergencyStop(): Promise<boolean> {
  haltLocally();
  return sendHalt(true);
}

/** Arrête ce qui tourne dans un seul canal (réunion, mission ou réponses en chaîne). */
export function stopChannel(channelId: string) {
  const s = S();
  if (s.channels[channelId]?.meeting?.status === "running") s.updateMeeting(channelId, { status: "stopped" });
  stoppedChannels.add(channelId);
  for (const [c, cid] of controllers) if (cid === channelId) c.abort();
}
const stoppedChannels = new Set<string>();

/** Reprise : le serveur doit accepter avant que l'équipe reparte. */
export async function resumeWork(): Promise<boolean> {
  const ok = await sendHalt(false);
  if (ok) S().setHalted(false);
  return ok;
}

const halted = () => S().halted;

/* ---------------- Contexte ---------------- */

export function serves(e: Employee, companyId: string) {
  return e.active && (companyId === GROUP_ID || !e.companyIds?.length || e.companyIds.includes(companyId));
}

export function rosterFor(companyId: string): RosterItem[] {
  const s = S();
  return s.employeeOrder
    .map((id) => s.employees[id])
    .filter((e): e is Employee => Boolean(e) && serves(e, companyId))
    .map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, role: e.role, department: e.department }));
}

export function authorName(id: string): string {
  const s = S();
  if (id === "boss") return s.settings.bossName || "Patron";
  if (id === "system") return "Régie";
  const e = s.employees[id];
  return e ? `${e.firstName} ${e.lastName}` : id;
}

function companyCtx(companyId: string): ChatRequest["company"] {
  const c = S().companies.find((x) => x.id === companyId);
  return { name: c?.name ?? "Groupe", description: c?.description ?? "", isGroup: companyId === GROUP_ID };
}

function docsFor(companyId: string) {
  return S()
    .docs.filter((d) => d.shared && visibleTo(companyId, d.companyId))
    .sort((a, b) => (a.companyId === companyId ? -1 : 0) - (b.companyId === companyId ? -1 : 0))
    .map((d) => ({ title: d.companyId === GROUP_ID && companyId !== GROUP_ID ? `${d.title} (groupe)` : d.title, content: d.content }));
}

function memoriesFor(companyId: string): Memory[] {
  return S().memories.filter((m) => visibleTo(companyId, m.companyId));
}

/** Messages encore « en clair » : ceux qui ne sont pas couverts par le résumé du fil. */
function liveMessages(ch: Channel, list: Message[]): Message[] {
  const upTo = ch.summary?.upTo ?? 0;
  return list.filter((m) => m.createdAt > upTo);
}

function historyFor(channelId: string): ChatHistoryItem[] {
  const s = S();
  const ch = s.channels[channelId];
  const list = s.messages[channelId] ?? [];
  return liveMessages(ch, list)
    .filter((m) => m.status !== "error" && m.status !== "streaming" && m.content.trim() && m.author !== "system")
    .map((m) => ({ author: m.author, authorName: authorName(m.author), content: m.content }));
}

/* ---------------- Coûts ---------------- */

function record(report: UsageReport | undefined, ctx: { companyId: string; employeeId?: string; purpose: UsagePurpose }) {
  if (!report) return null;
  const r = usageRecord(report, ctx, uid("u-"));
  S().recordUsage(r);
  return r.cost;
}

function systemNote(channelId: string, content: string) {
  S().addMessage(channelId, { id: uid("s-"), author: "system", content, createdAt: Date.now(), status: "done" });
}

function budgetGate(channelId: string, companyId: string, employee?: Employee, meetingSpent?: number): boolean {
  const s = S();
  const v = checkBudget(s.settings.budgets, s.usage, { companyId, employee, meetingSpent });
  if (!v.ok) {
    systemNote(channelId, `⛔ ${v.reason}`);
    return false;
  }
  if (v.warnings.length) {
    const last = (s.messages[channelId] ?? []).at(-1);
    const note = `⚠️ Alerte budget : ${v.warnings.join(", ")}.`;
    if (last?.content !== note) systemNote(channelId, note);
  }
  return true;
}

/* ---------------- Une réponse d'un salarié ---------------- */

export interface ReplyOptions {
  instruction?: string;
  kind?: Message["kind"];
  purpose?: UsagePurpose;
  meeting?: { spent: number };
}

export interface ReplyResult {
  ok: boolean;
  text: string;
  messageId?: string;
}

export async function streamReply(channelId: string, employeeId: string, opts: ReplyOptions = {}): Promise<ReplyResult> {
  const s = S();
  const ch = s.channels[channelId];
  const e = s.employees[employeeId];
  if (!ch || !e || halted()) return { ok: false, text: "" };
  if (!budgetGate(channelId, ch.companyId, e, opts.meeting?.spent)) return { ok: false, text: "" };

  const history = historyFor(channelId);
  const lastBoss = [...history].reverse().find((h) => h.author === "boss")?.content ?? "";
  const query = `${opts.instruction ?? ""}\n${lastBoss}\n${history.slice(-3).map((h) => h.content).join("\n")}`;
  const mems = recall(memoriesFor(ch.companyId), query, { employeeId });

  const req: ChatRequest = {
    employee: {
      id: e.id,
      firstName: e.firstName,
      lastName: e.lastName,
      role: e.role,
      department: e.department,
      provider: e.provider,
      model: e.model,
      persona: e.persona,
      traits: e.traits,
      quote: e.quote,
      since: e.since,
      webSearch: e.webSearch,
      objectives: e.objectives,
      kpis: e.kpis,
      autonomy: e.autonomy,
    },
    roster: rosterFor(ch.companyId),
    settings: { agencyName: s.settings.agencyName, bossName: s.settings.bossName, replyLength: s.settings.replyLength },
    company: companyCtx(ch.companyId),
    docs: docsFor(ch.companyId),
    channel: { kind: ch.kind, name: ch.name, topic: ch.topic, meeting: ch.meeting },
    history,
    memories: mems.map((m) => ({ text: m.text, category: m.category, scope: m.scope, date: m.updatedAt ?? m.createdAt })),
    summary: ch.summary?.text,
    instruction: opts.instruction,
  };

  const id = uid("m-");
  s.addMessage(channelId, { id, author: e.id, content: "", createdAt: Date.now(), status: "streaming", kind: opts.kind });
  s.setTyping(channelId, e.id, true);

  const controller = new AbortController();
  controllers.set(controller, channelId);
  let raw = "";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      const err = (await res.json().catch(() => null)) as { error?: string } | null;
      const msg = err?.error ?? `Erreur ${res.status}`;
      S().patchMessage(channelId, id, { status: "error", error: msg, content: "" });
      if (res.status === 423) haltLocally(); // arrêt d'urgence enclenché depuis un autre appareil
      return { ok: false, text: "", messageId: id };
    }
    const modelId = res.headers.get("X-Model") ?? undefined;
    const provider = (res.headers.get("X-Provider") ?? e.provider) as ProviderId;
    const substitute = res.headers.get("X-Substitute") === "1";
    const modelTag = modelId ? `${PROVIDERS[provider]?.label ?? provider} · ${modelId}${substitute ? " (remplaçant)" : ""}` : undefined;

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let lastPaint = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      raw += decoder.decode(value, { stream: true });
      const now = performance.now();
      if (now - lastPaint > 60) {
        lastPaint = now;
        S().patchMessage(channelId, id, { content: raw.split(SEP)[0] });
      }
    }
    raw += decoder.decode();

    const [text, ...controls] = raw.split(SEP);
    let error: string | undefined;
    let usage: UsageReport | undefined;
    for (const c of controls) {
      if (c.startsWith("ERR:")) error = c.slice(4);
      else if (c.startsWith("USAGE:")) {
        try {
          usage = JSON.parse(c.slice(6)) as UsageReport;
        } catch {
          /* bloc illisible : ignoré */
        }
      }
    }
    const cost = record(usage, { companyId: ch.companyId, employeeId: e.id, purpose: opts.purpose ?? "chat" });
    if (opts.meeting && cost) opts.meeting.spent += cost;
    const content = text.trim();
    if (error && !content) {
      S().patchMessage(channelId, id, { status: "error", error, content: "", model: modelTag, cost });
      return { ok: false, text: "", messageId: id };
    }
    S().patchMessage(channelId, id, {
      status: error ? "error" : "done",
      error,
      content: content || "…",
      model: modelTag,
      cost,
    });
    return { ok: !error, text: content, messageId: id };
  } catch (err) {
    const aborted = controller.signal.aborted;
    const partial = raw.split(SEP)[0].trim();
    S().patchMessage(channelId, id, aborted
      ? { status: "done", content: partial ? `${partial}\n\n*(interrompu)*` : "*(interrompu)*" }
      : { status: "error", error: "Connexion perdue avec le serveur.", content: partial });
    return { ok: false, text: partial, messageId: id };
  } finally {
    controllers.delete(controller);
    S().setTyping(channelId, e.id, false);
  }
}

/* ---------------- Mentions et aiguillage ---------------- */

/** Retrouve les @mentions (identifiant ou prénom, accents ignorés). */
export function parseMentions(text: string, roster: RosterItem[]): { ids: string[]; team: boolean } {
  const found: string[] = [];
  let team = false;
  const byKey = new Map<string, string>();
  const s = S();
  for (const r of roster) {
    byKey.set(normalize(r.id), r.id);
    const e = s.employees[r.id];
    if (e) byKey.set(normalize(e.firstName).replace(/\s+/g, "-"), r.id);
  }
  for (const m of text.matchAll(/@([\p{L}0-9_-]+)/gu)) {
    const key = normalize(m[1]).replace(/[-_]+$/, "");
    if (TEAM_WORDS.has(key)) team = true;
    const id = byKey.get(key);
    if (id && !found.includes(id)) found.push(id);
  }
  return { ids: found, team };
}

async function dispatch(channelId: string, message: string, roster: RosterItem[]): Promise<string[]> {
  const s = S();
  const ch = s.channels[channelId];
  const recent = historyFor(channelId)
    .slice(-6)
    .map((h) => `[${h.authorName}] ${h.content.slice(0, 300)}`)
    .join("\n");
  const fallback = roster.find((r) => r.id === "leo")?.id ?? roster[0]?.id;
  const v = checkBudget(s.settings.budgets, s.usage, { companyId: ch.companyId });
  if (!v.ok) return fallback ? [fallback] : [];
  try {
    const res = await fetch("/api/dispatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, recent, roster, facilitator: fallback }),
    });
    const data = (await res.json()) as { ids?: string[]; usage?: UsageReport };
    record(data.usage, { companyId: ch.companyId, purpose: "dispatch" });
    const ids = (data.ids ?? []).filter((id) => roster.some((r) => r.id === id));
    return ids.length ? ids : fallback ? [fallback] : [];
  } catch {
    return fallback ? [fallback] : [];
  }
}

/* ---------------- Message du patron ---------------- */

export async function handleBossMessage(channelId: string, text: string) {
  const s = S();
  const ch = s.channels[channelId];
  if (!ch || !text.trim()) return;
  s.addMessage(channelId, { id: uid("b-"), author: "boss", content: text.trim(), createdAt: Date.now(), status: "done" });
  if (halted()) {
    systemNote(channelId, "⏸️ L'arrêt d'urgence est enclenché : personne ne répond. Clique sur « Reprendre » pour relancer l'équipe.");
    return;
  }

  const roster = rosterFor(ch.companyId);
  let queue: string[];
  if (ch.kind === "dm") {
    queue = (ch.members ?? []).filter((id) => s.employees[id]?.active);
  } else {
    const { ids, team } = parseMentions(text, roster);
    if (team) queue = roster.map((r) => r.id);
    else if (ids.length) queue = ids;
    else if (ch.kind === "meeting" && ch.meeting) queue = [ch.meeting.facilitator];
    else queue = await dispatch(channelId, text, roster);
  }
  if (queue.length === 0) {
    systemNote(channelId, "Personne n'est disponible pour cette entreprise. Vérifie l'équipe (salariés actifs et entreprises où ils interviennent).");
    return;
  }

  s.setBusy(channelId, true);
  stoppedChannels.delete(channelId);
  const startIdx = (S().messages[channelId] ?? []).length - 1;
  try {
    const answered = new Set<string>();
    const depth = new Map<string, number>(queue.map((id) => [id, 0]));
    const from = new Map<string, string>();
    while (queue.length && !halted() && !stoppedChannels.has(channelId)) {
      const id = queue.shift()!;
      if (answered.has(id)) continue;
      answered.add(id);
      const d = depth.get(id) ?? 0;
      const passedBy = from.get(id);
      const res = await streamReply(channelId, id, {
        instruction: passedBy ? `${authorName(passedBy)} vient de te passer la main : réponds à ce qu'il te demande, sans répéter ce qui a été dit.` : undefined,
        kind: passedBy ? "handoff" : undefined,
      });
      if (!res.ok) continue;
      // passage de relais : un salarié mentionne un collègue dans sa réponse
      const st = S().settings;
      if (st.autoHandoff && ch.kind !== "dm" && d < st.handoffDepth) {
        const { ids } = parseMentions(res.text, roster);
        for (const next of ids) {
          if (next === id || answered.has(next) || queue.includes(next)) continue;
          queue.push(next);
          depth.set(next, d + 1);
          from.set(next, id);
        }
      }
    }
  } finally {
    S().setBusy(channelId, false);
  }
  void afterExchange(channelId, startIdx);
}

/* ---------------- Réunions et missions ---------------- */

const TASK_LINE = /^\s*(?:[-*•]|\d+[.)])?\s*(?:\[\s?[xX ]?\s?\])?\s*@([\p{L}0-9_-]+)\s*[:—–-]\s*(.+)$/u;

/** Lit les lignes « - [ ] @id : tâche » (après la rubrique indiquée si elle existe). */
export function parseTaskLines(text: string, roster: RosterItem[], header?: RegExp): { assignee: string; title: string }[] {
  let body = text;
  if (header) {
    const m = header.exec(text);
    if (m) body = text.slice(m.index + m[0].length);
  }
  const out: { assignee: string; title: string }[] = [];
  for (const line of body.split("\n")) {
    const m = TASK_LINE.exec(line.replace(/\*\*/g, ""));
    if (!m) continue;
    const { ids } = parseMentions(`@${m[1]}`, roster);
    if (!ids[0]) continue;
    out.push({ assignee: ids[0], title: m[2].trim().slice(0, 300) });
  }
  return out;
}

function addTasksFrom(channelId: string, items: { assignee: string; title: string }[], status: Task["status"] = "todo"): Task[] {
  const ch = S().channels[channelId];
  const tasks: Task[] = items.map((t) => ({
    id: uid("t-"),
    companyId: ch.companyId,
    title: t.title,
    assignee: t.assignee,
    status,
    createdAt: Date.now(),
    sourceChannel: channelId,
  }));
  if (tasks.length) S().addTasks(tasks);
  return tasks;
}

function meetingActive(channelId: string) {
  return !halted() && S().channels[channelId]?.meeting?.status === "running";
}

export async function runMeeting(channelId: string) {
  const s = S();
  const ch = s.channels[channelId];
  const m = ch?.meeting;
  if (!ch || !m) return;
  if (halted()) {
    systemNote(channelId, "⏸️ Arrêt d'urgence enclenché : la séance ne peut pas démarrer.");
    s.updateMeeting(channelId, { status: "stopped" });
    return;
  }
  s.setBusy(channelId, true);
  stoppedChannels.delete(channelId);
  const spent = { spent: 0 };
  const roster = rosterFor(ch.companyId);
  const others = m.participants.filter((p) => p !== m.facilitator && s.employees[p]);
  try {
    if (m.mode === "mission") await runMission(channelId, m.facilitator, others, roster, spent);
    else await runRoundTable(channelId, m.facilitator, others, m.rounds, roster, spent);
  } finally {
    const cur = S().channels[channelId]?.meeting;
    if (cur?.status === "running") S().updateMeeting(channelId, { status: halted() ? "stopped" : "done" });
    S().setBusy(channelId, false);
  }
  void afterExchange(channelId, 0, true);
}

async function runRoundTable(
  channelId: string,
  facilitator: string,
  others: string[],
  rounds: number,
  roster: RosterItem[],
  meeting: { spent: number },
) {
  await streamReply(channelId, facilitator, {
    kind: "meeting-open",
    purpose: "meeting",
    meeting,
    instruction: "Ouvre la réunion : rappelle le sujet en une phrase, l'objectif visé, et ce que tu attends de chacun. Court.",
  });
  for (let r = 1; r <= Math.max(1, rounds); r++) {
    for (const p of others) {
      if (!meetingActive(channelId)) return;
      await streamReply(channelId, p, {
        kind: "meeting-turn",
        purpose: "meeting",
        meeting,
        instruction:
          r === 1
            ? "Tour de table : donne ton point de vue d'expert sur le sujet, avec une proposition concrète et chiffrée si possible."
            : `Tour ${r} : réagis aux idées des autres (accord, désaccord argumenté), affine ta proposition. Ne répète pas.`,
      });
    }
  }
  if (!meetingActive(channelId)) return;
  const res = await streamReply(channelId, facilitator, {
    kind: "meeting-summary",
    purpose: "meeting",
    meeting,
    instruction:
      "Clos la réunion : compte-rendu court (décisions prises, points ouverts, ce qui attend la validation du patron). Termine par une rubrique **PLAN D'ACTION** avec une ligne par tâche au format exact : `- [ ] @identifiant : tâche précise (échéance)`.",
  });
  if (res.ok) {
    const tasks = addTasksFrom(channelId, parseTaskLines(res.text, roster, /PLAN D'ACTION/i));
    if (tasks.length) systemNote(channelId, `📋 ${tasks.length} tâche(s) ajoutée(s) au tableau des tâches.`);
  }
}

async function runMission(
  channelId: string,
  lead: string,
  participants: string[],
  roster: RosterItem[],
  meeting: { spent: number },
) {
  const team = participants.length ? participants : roster.filter((r) => r.id !== lead).slice(0, 3).map((r) => r.id);
  const teamText = team.map((id) => `@${id} (${roster.find((r) => r.id === id)?.role ?? ""})`).join(", ");

  // 1. Découpage
  const plan = await streamReply(channelId, lead, {
    kind: "meeting-open",
    purpose: "meeting",
    meeting,
    instruction: `Tu es chef de mission. Équipe disponible : ${teamText}. Découpe la mission en 2 à 6 sous-tâches concrètes, chacune confiée au membre le plus compétent de cette équipe. Explique la logique en 2 phrases, puis termine par une rubrique **SOUS-TÂCHES** au format exact : \`- [ ] @identifiant : sous-tâche précise et livrable attendu\`. N'exécute pas les sous-tâches toi-même.`,
  });
  if (!plan.ok || !meetingActive(channelId)) return;
  let subtasks = parseTaskLines(plan.text, roster, /SOUS-T[AÂ]CHES/i).filter((t) => team.includes(t.assignee) || roster.some((r) => r.id === t.assignee));
  if (subtasks.length === 0) {
    const agenda = S().channels[channelId]?.meeting?.agenda ?? "";
    subtasks = team.map((id) => ({ assignee: id, title: `Ta contribution à la mission : ${agenda.slice(0, 200)}` }));
  }
  const tasks = addTasksFrom(channelId, subtasks, "doing");

  // 2. Exécution
  for (let i = 0; i < subtasks.length; i++) {
    if (!meetingActive(channelId)) return;
    const st = subtasks[i];
    const res = await streamReply(channelId, st.assignee, {
      kind: "meeting-turn",
      purpose: "meeting",
      meeting,
      instruction: `Ta sous-tâche dans cette mission : « ${st.title} ». Livre le résultat complet maintenant, prêt à l'emploi, en t'appuyant sur ce que tes collègues ont déjà livré. Si une info manque, fais une hypothèse raisonnable et signale-la.`,
    });
    if (res.ok && tasks[i]) S().patchTask(tasks[i].id, { status: "done" });
  }

  // 3. Contrôle qualité (un autre cerveau si possible)
  if (!meetingActive(channelId)) return;
  const reviewer = pickReviewer(lead, roster);
  if (reviewer) {
    await streamReply(channelId, reviewer, {
      kind: "review",
      purpose: "meeting",
      meeting,
      instruction:
        "Contrôle qualité de la mission : vérifie chaque livrable ci-dessus (exactitude, cohérence entre livrables, chiffres présentés comme réels sans source, promesses impossibles, risques juridiques, de sécurité ou d'image). Pour chacun : ✅ / ⚠️ / ❌ et la correction précise. Termine par ton verdict global.",
    });
  }

  // 4. Livraison consolidée
  if (!meetingActive(channelId)) return;
  const final = await streamReply(channelId, lead, {
    kind: "meeting-summary",
    purpose: "meeting",
    meeting,
    instruction:
      "Livre la mission au patron : synthèse finale consolidée qui intègre les corrections du contrôle qualité, le livrable final propre, puis ce qui attend sa validation. S'il reste des actions, termine par une rubrique **PLAN D'ACTION** au format exact : `- [ ] @identifiant : tâche (échéance)`.",
  });
  if (final.ok) {
    const next = addTasksFrom(channelId, parseTaskLines(final.text, roster, /PLAN D'ACTION/i));
    if (next.length) systemNote(channelId, `📋 ${next.length} action(s) de suivi ajoutée(s) au tableau des tâches.`);
  }
}

/** Le contrôleur qualité : Élise de préférence, sinon quelqu'un d'un autre cerveau que le chef. */
function pickReviewer(excludeId: string, roster: RosterItem[], authorProvider?: ProviderId): string | undefined {
  const s = S();
  const available = (p: ProviderId) => !s.status || s.status.demo || s.status.providers[p];
  const candidates = roster.map((r) => s.employees[r.id]).filter((e): e is Employee => Boolean(e) && e.id !== excludeId);
  const elise = candidates.find((e) => e.id === "elise");
  if (elise && (!authorProvider || elise.provider !== authorProvider || !candidates.some((e) => e.provider !== authorProvider && available(e.provider)))) return elise.id;
  const other = candidates.find((e) => e.provider !== authorProvider && available(e.provider) && e.department === "Direction")
    ?? candidates.find((e) => e.provider !== authorProvider && available(e.provider));
  return other?.id ?? elise?.id;
}

/* ---------------- Contre-expertise d'un message ---------------- */

export async function crossCheck(channelId: string, messageId: string) {
  const s = S();
  const ch = s.channels[channelId];
  const msg = (s.messages[channelId] ?? []).find((m) => m.id === messageId);
  if (!ch || !msg || halted()) return;
  const author = s.employees[msg.author];
  const roster = rosterFor(ch.companyId);
  const reviewer = pickReviewer(msg.author, roster, author?.provider);
  if (!reviewer) return;
  s.setBusy(channelId, true);
  try {
    await streamReply(channelId, reviewer, {
      kind: "review",
      instruction: `Contre-expertise demandée par le patron sur ce message de ${authorName(msg.author)} :\n"""\n${msg.content.slice(0, 6000)}\n"""\nVérifie-le avec un regard neuf : erreurs, oublis, chiffres douteux, risques. Dis clairement ce qui est juste, ce qui est faux et pourquoi, puis donne la version corrigée et consolidée si nécessaire.`,
    });
  } finally {
    S().setBusy(channelId, false);
  }
}

/* ---------------- Mémoire et résumés automatiques ---------------- */

export function pinToMemory(channelId: string, messageId: string, category: MemoryCategory = "autre") {
  const s = S();
  const ch = s.channels[channelId];
  const msg = (s.messages[channelId] ?? []).find((m) => m.id === messageId);
  if (!ch || !msg) return;
  const now = Date.now();
  s.addMemories([
    {
      id: uid("mem-"),
      companyId: ch.companyId,
      text: msg.content.slice(0, 1500),
      category,
      scope: "team",
      source: "pin",
      author: msg.author,
      channelId,
      pinned: true,
      createdAt: now,
      updatedAt: now,
    },
  ]);
}

async function afterExchange(channelId: string, fromIndex: number, whole = false) {
  if (halted()) return;
  await Promise.allSettled([extractMemories(channelId, fromIndex, whole), maybeSummarize(channelId)]);
}

async function extractMemories(channelId: string, fromIndex: number, whole: boolean) {
  const s = S();
  const ch = s.channels[channelId];
  if (!ch || !s.settings.autoMemory) return;
  const list = (s.messages[channelId] ?? []).slice(whole ? 0 : Math.max(0, fromIndex));
  const exchange = list.filter((m) => m.status === "done" && m.author !== "system" && m.content.trim());
  if (exchange.length < 2) return;
  const v = checkBudget(s.settings.budgets, s.usage, { companyId: ch.companyId });
  if (!v.ok) return;
  const transcript = exchange.map((m) => `[${authorName(m.author)}] ${m.content.slice(0, 2500)}`).join("\n\n");
  const known = memoriesFor(ch.companyId).slice(-30).map((m) => m.text);
  try {
    const res = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript, known, roster: rosterFor(ch.companyId), bossName: s.settings.bossName }),
    });
    const data = (await res.json()) as { memories?: { text: string; scope: string; category?: string }[]; usage?: UsageReport };
    record(data.usage, { companyId: ch.companyId, purpose: "memory" });
    const existing = memoriesFor(ch.companyId);
    const now = Date.now();
    const fresh: Memory[] = [];
    for (const m of data.memories ?? []) {
      if (isDuplicate(m.text, [...existing, ...fresh])) continue;
      fresh.push({
        id: uid("mem-"),
        companyId: ch.companyId,
        text: m.text,
        category: (m.category as MemoryCategory) || "autre",
        scope: m.scope,
        source: "auto",
        channelId,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (fresh.length) S().addMemories(fresh);
  } catch {
    /* la mémoire automatique est un bonus : un échec ne bloque rien */
  }
}

async function maybeSummarize(channelId: string) {
  const s = S();
  const ch = s.channels[channelId];
  if (!ch) return;
  const live = liveMessages(ch, s.messages[channelId] ?? []).filter((m) => m.status === "done");
  if (live.length < SUMMARY_TRIGGER) return;
  const v = checkBudget(s.settings.budgets, s.usage, { companyId: ch.companyId });
  if (!v.ok) return;
  const toFold = live.slice(0, live.length - KEEP_RECENT);
  const transcript = toFold.map((m) => `[${authorName(m.author)}] ${m.content.slice(0, 2000)}`).join("\n\n");
  try {
    const res = await fetch("/api/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ previous: ch.summary?.text, transcript, channelName: ch.name }),
    });
    const data = (await res.json()) as { summary?: string | null; usage?: UsageReport };
    record(data.usage, { companyId: ch.companyId, purpose: "summary" });
    if (data.summary) {
      S().setSummary(channelId, { text: data.summary, upTo: toFold[toFold.length - 1].createdAt, updatedAt: Date.now() });
    }
  } catch {
    /* on réessaiera au prochain échange */
  }
}
