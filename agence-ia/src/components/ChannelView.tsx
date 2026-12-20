"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import Composer from "./Composer";
import { MessageItem } from "./MessageItem";
import { Button, Pill } from "./ui";
import { handleBossMessage, rosterFor, runMeeting, stopChannel } from "@/lib/orchestrator";
import { presenceOf } from "@/lib/presence";
import { GROUP_ID, type Message } from "@/lib/types";
import { useUi } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";

const EMPTY: Message[] = [];

export default function ChannelView({ channelId }: { channelId: string }) {
  const channel = useWorkspace((s) => s.channels[channelId]);
  const messages = useWorkspace((s) => s.messages[channelId] ?? EMPTY);
  const typing = useWorkspace((s) => s.typing[channelId]);
  const busy = useWorkspace((s) => Boolean(s.busy[channelId]));
  const halted = useWorkspace((s) => s.halted);
  const employees = useWorkspace((s) => s.employees);
  const status = useWorkspace((s) => s.status);
  const allTyping = useWorkspace((s) => s.typing);
  const channels = useWorkspace((s) => s.channels);
  const companies = useWorkspace((s) => s.companies);
  const { renameChannel, deleteChannel, clearChannel, updateMeeting } = useWorkspace.getState();
  const { openChannel, openProfile, setSidebar } = useUi();

  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [menu, setMenu] = useState(false);

  const roster = useMemo(() => (channel ? rosterFor(channel.companyId) : []), [channel]);
  const company = companies.find((c) => c.id === channel?.companyId);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  useEffect(() => {
    stick.current = true;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    setMenu(false);
  }, [channelId]);

  if (!channel) return null;

  const dmEmployee = channel.kind === "dm" ? employees[channel.members?.[0] ?? ""] : undefined;
  const meeting = channel.meeting;
  const isGeneral = channel.id.startsWith("general-");
  const summarizedCount = channel.summary ? messages.filter((m) => m.createdAt <= channel.summary!.upTo).length : 0;

  const placeholder = dmEmployee
    ? `Écrire à ${dmEmployee.firstName}…`
    : meeting
      ? meeting.status === "running"
        ? "La séance est en cours…"
        : `Relancer la discussion (${employees[meeting.facilitator]?.firstName ?? "l'animateur"} répond)…`
      : `Écrire dans #${channel.name} — l'équipe choisit qui répond`;

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-white">
      {/* En-tête */}
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5">
        <button className="rounded-md p-1 text-slate-600 hover:bg-slate-100 md:hidden" onClick={() => setSidebar(true)} aria-label="Menu">
          ☰
        </button>
        {dmEmployee ? (
          <button onClick={() => openProfile(dmEmployee.id)} className="flex min-w-0 items-center gap-2 text-left">
            <Avatar employee={dmEmployee} size={32} dot={presenceOf(dmEmployee, { status, typing: allTyping, channels }).dot} />
            <span className="min-w-0">
              <span className="block truncate font-bold">
                {dmEmployee.firstName} {dmEmployee.lastName}
              </span>
              <span className="block truncate text-xs text-slate-500">
                {dmEmployee.role} · {presenceOf(dmEmployee, { status, typing: allTyping, channels }).label}
              </span>
            </span>
          </button>
        ) : (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate font-bold">
                {meeting ? (meeting.mode === "mission" ? "🎯 " : "🗓️ ") : "# "}
                {channel.name}
              </span>
              {company && company.id !== GROUP_ID && <Pill color={company.color}>{company.short}</Pill>}
              {meeting && (
                <Pill color={meeting.status === "running" ? "#16a34a" : meeting.status === "stopped" ? "#dc2626" : "#64748b"}>
                  {meeting.status === "running" ? "en cours" : meeting.status === "stopped" ? "arrêtée" : "terminée"}
                </Pill>
              )}
            </div>
            <p className="truncate text-xs text-slate-500">{meeting ? meeting.agenda : channel.topic}</p>
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          {meeting && (
            <div className="hidden -space-x-1.5 sm:flex">
              {meeting.participants.slice(0, 6).map((id) => (
                <Avatar key={id} employee={employees[id]} size={26} className="ring-2 ring-white rounded-lg" />
              ))}
            </div>
          )}
          {meeting?.status === "stopped" && !busy && (
            <Button
              variant="soft"
              onClick={() => {
                updateMeeting(channel.id, { status: "running" });
                void runMeeting(channel.id);
              }}
              disabled={halted}
            >
              ↻ Recommencer
            </Button>
          )}
          <div className="relative">
            <button onClick={() => setMenu((v) => !v)} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Options du canal">
              ⋯
            </button>
            {menu && (
              <div className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-lg">
                {channel.kind === "channel" && (
                  <button
                    className="block w-full px-3 py-2 text-left hover:bg-slate-50"
                    onClick={() => {
                      const name = prompt("Nom du canal :", channel.name);
                      if (name === null) return;
                      const topic = prompt("Sujet du canal :", channel.topic ?? "") ?? channel.topic;
                      renameChannel(channel.id, name || channel.name, topic || undefined);
                      setMenu(false);
                    }}
                  >
                    ✏️ Renommer / changer le sujet
                  </button>
                )}
                <button
                  className="block w-full px-3 py-2 text-left hover:bg-slate-50"
                  onClick={() => {
                    if (confirm("Vider ce fil ? Les messages seront effacés (la mémoire de l'équipe est conservée).")) clearChannel(channel.id);
                    setMenu(false);
                  }}
                >
                  🧹 Vider le fil
                </button>
                {!isGeneral && (
                  <button
                    className="block w-full px-3 py-2 text-left text-red-600 hover:bg-red-50"
                    onClick={() => {
                      if (!confirm("Supprimer définitivement ce fil et ses messages ?")) return;
                      deleteChannel(channel.id);
                      openChannel(`general-${channel.companyId}`);
                    }}
                  >
                    🗑️ Supprimer
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Messages */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto pb-4"
      >
        {messages.length === 0 && (
          <div className="mx-auto max-w-lg px-6 py-16 text-center text-slate-500">
            {dmEmployee ? (
              <>
                <Avatar employee={dmEmployee} size={72} className="mx-auto mb-3" />
                <p className="font-semibold text-slate-800">
                  {dmEmployee.firstName} {dmEmployee.lastName}
                </p>
                <p className="mt-1 text-sm">{dmEmployee.bio}</p>
                <p className="mt-3 text-sm italic">« {dmEmployee.quote} »</p>
              </>
            ) : (
              <>
                <p className="text-3xl">💬</p>
                <p className="mt-2 font-semibold text-slate-800">Début de #{channel.name}</p>
                <p className="mt-1 text-sm">Donne un brief ou pose une question : l&apos;équipe choisit qui répond. Tu peux aussi appeler quelqu&apos;un avec @prénom.</p>
              </>
            )}
          </div>
        )}
        {summarizedCount > 0 && (
          <div className="mx-5 mt-3 rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
            🧠 Les {summarizedCount} premiers messages de ce fil sont résumés dans la mémoire du fil : l&apos;équipe s&apos;en souvient sans tout relire.
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const compact =
            !!prev && prev.author === m.author && m.author !== "system" && prev.status !== "error" && m.createdAt - prev.createdAt < 5 * 60_000 && !m.kind && !prev.kind;
          return <MessageItem key={m.id} m={m} channelId={channelId} compact={compact} />;
        })}
        {typing && typing.length > 0 && !messages.some((m) => m.status === "streaming" && !m.content) && (
          <div className="px-5 pt-2 text-xs text-slate-500">
            {typing.map((id) => employees[id]?.firstName).filter(Boolean).join(", ")} {typing.length > 1 ? "écrivent" : "écrit"}…
          </div>
        )}
      </div>

      {halted && (
        <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-sm text-red-700">
          ⏸️ Arrêt d&apos;urgence enclenché : aucune IA ne travaille. Clique sur « Reprendre le travail » en bas à gauche pour relancer.
        </div>
      )}
      <Composer
        placeholder={placeholder}
        roster={roster}
        disabled={meeting?.status === "running"}
        busy={busy}
        allowMentions={channel.kind !== "dm"}
        onSend={(t) => {
          stick.current = true;
          void handleBossMessage(channel.id, t);
        }}
        onStop={() => stopChannel(channel.id)}
      />
    </div>
  );
}
