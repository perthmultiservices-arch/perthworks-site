"use client";

import { memo, useState } from "react";
import { Avatar, BossAvatar } from "./Avatar";
import { Markdown } from "./Markdown";
import { Pill, timeLabel } from "./ui";
import { formatUsd } from "@/lib/models";
import { crossCheck, pinToMemory, streamReply } from "@/lib/orchestrator";
import type { Message } from "@/lib/types";
import { useUi } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

const KIND_LABEL: Record<NonNullable<Message["kind"]>, { label: string; color: string }> = {
  "meeting-open": { label: "Ouverture", color: "#6366f1" },
  "meeting-turn": { label: "Contribution", color: "#0ea5e9" },
  "meeting-summary": { label: "Compte-rendu", color: "#16a34a" },
  handoff: { label: "Passage de relais", color: "#a855f7" },
  review: { label: "Contre-expertise", color: "#ea580c" },
};

function MessageItemImpl({ m, channelId, compact }: { m: Message; channelId: string; compact: boolean }) {
  const employee = useWorkspace((s) => s.employees[m.author]);
  const bossName = useWorkspace((s) => s.settings.bossName);
  const busy = useWorkspace((s) => s.busy[channelId]);
  const deleteMessage = useWorkspace((s) => s.deleteMessage);
  const openProfile = useUi((s) => s.openProfile);
  const [copied, setCopied] = useState(false);
  const [pinned, setPinned] = useState(false);

  if (m.author === "system") {
    return (
      <div className="my-2 flex justify-center px-4">
        <span className="rounded-full bg-slate-100 px-3 py-1 text-center text-xs text-slate-600">{m.content}</span>
      </div>
    );
  }

  const isBoss = m.author === "boss";
  const name = isBoss ? bossName : employee ? `${employee.firstName} ${employee.lastName}` : "Ancien salarié";
  const kind = m.kind ? KIND_LABEL[m.kind] : null;

  async function copy() {
    await navigator.clipboard.writeText(m.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  }

  async function retry() {
    deleteMessage(channelId, m.id);
    useWorkspace.getState().setBusy(channelId, true);
    try {
      await streamReply(channelId, m.author, { kind: m.kind });
    } finally {
      useWorkspace.getState().setBusy(channelId, false);
    }
  }

  return (
    <div className={`group relative flex gap-3 px-5 hover:bg-slate-50 ${compact ? "py-0.5" : "pt-3 pb-1"}`}>
      <div className="w-9 shrink-0">
        {!compact &&
          (isBoss ? (
            <BossAvatar name={bossName} />
          ) : (
            <button onClick={() => employee && openProfile(employee.id)} className="block">
              <Avatar employee={employee} />
            </button>
          ))}
      </div>
      <div className="min-w-0 flex-1">
        {!compact && (
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <button
              onClick={() => employee && openProfile(employee.id)}
              className="text-sm font-bold text-slate-900 hover:underline"
              style={employee ? { color: employee.color } : undefined}
            >
              {name}
            </button>
            {employee && <span className="text-xs text-slate-500">{employee.role}</span>}
            <span className="text-[11px] text-slate-400">{timeLabel(m.createdAt)}</span>
            {kind && <Pill color={kind.color}>{kind.label}</Pill>}
          </div>
        )}
        {m.status === "streaming" && !m.content ? (
          <div className="flex h-6 items-center gap-1 text-slate-400">
            <span className="typing-dot">●</span>
            <span className="typing-dot">●</span>
            <span className="typing-dot">●</span>
          </div>
        ) : (
          <div className={`text-[14.5px] text-slate-800 ${m.status === "streaming" ? "caret" : ""}`}>
            {isBoss ? <p className="whitespace-pre-wrap">{m.content}</p> : <Markdown text={m.content} />}
          </div>
        )}
        {m.status === "error" && (
          <div className="mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>⚠️ {m.error || "Erreur"}</span>
            {employee && !busy && (
              <button onClick={retry} className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-100">
                Réessayer
              </button>
            )}
          </div>
        )}
        {!isBoss && m.status === "done" && (m.model || (m.cost ?? 0) > 0) && (
          <div className="mt-0.5 text-[11px] text-slate-400 opacity-0 transition group-hover:opacity-100">
            {m.model}
            {m.cost !== undefined && m.cost !== null && ` · ${formatUsd(m.cost)}`}
          </div>
        )}
      </div>

      {m.status !== "streaming" && m.content && (
        <div className="absolute -top-3 right-4 hidden gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm group-hover:flex">
          <button onClick={copy} className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100" title="Copier">
            {copied ? "✓" : "📋"}
          </button>
          <button
            onClick={() => {
              pinToMemory(channelId, m.id);
              setPinned(true);
            }}
            className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100"
            title="Épingler dans la mémoire de l'équipe"
          >
            {pinned ? "✓" : "📌"}
          </button>
          {employee && (
            <button
              onClick={() => crossCheck(channelId, m.id)}
              disabled={busy}
              className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100 disabled:opacity-40"
              title="Contre-expertise : un collègue avec un autre cerveau vérifie ce message"
            >
              🔍
            </button>
          )}
          <button
            onClick={() => confirm("Supprimer ce message ?") && deleteMessage(channelId, m.id)}
            className="rounded px-1.5 py-0.5 text-xs hover:bg-slate-100"
            title="Supprimer"
          >
            🗑️
          </button>
        </div>
      )}
    </div>
  );
}

export const MessageItem = memo(MessageItemImpl);
