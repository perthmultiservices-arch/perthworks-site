"use client";

import { useMemo, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { normalize } from "@/lib/memory";
import type { RosterItem } from "@/lib/types";
import { useWorkspace } from "@/store/workspace";

interface Props {
  placeholder: string;
  roster: RosterItem[];
  disabled?: boolean;
  busy?: boolean;
  onSend: (text: string) => void;
  onStop?: () => void;
  allowMentions?: boolean;
}

export default function Composer({ placeholder, roster, disabled, busy, onSend, onStop, allowMentions = true }: Props) {
  const [text, setText] = useState("");
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const employees = useWorkspace((s) => s.employees);

  const options = useMemo(() => {
    if (!mention) return [];
    const q = normalize(mention.query);
    const list: { id: string; label: string; sub: string }[] = [
      { id: "equipe", label: "equipe", sub: "toute l'équipe répond" },
      ...roster.map((r) => ({ id: r.id, label: r.id, sub: `${r.name} — ${r.role}` })),
    ];
    return list.filter((o) => normalize(o.label).startsWith(q) || normalize(o.sub).includes(q)).slice(0, 8);
  }, [mention, roster]);

  function resize() {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }

  function detect(value: string, caret: number) {
    if (!allowMentions) return setMention(null);
    const before = value.slice(0, caret);
    const m = /(^|\s)@([\p{L}0-9_-]*)$/u.exec(before);
    if (m) {
      setMention({ start: caret - m[2].length - 1, query: m[2] });
      setSel(0);
    } else setMention(null);
  }

  function pick(id: string) {
    if (!mention || !ref.current) return;
    const caret = ref.current.selectionStart;
    const next = `${text.slice(0, mention.start)}@${id} ${text.slice(caret)}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const pos = mention.start + id.length + 2;
      ref.current?.setSelectionRange(pos, pos);
      ref.current?.focus();
      resize();
    });
  }

  function send() {
    const t = text.trim();
    if (!t || disabled || busy) return;
    onSend(t);
    setText("");
    setMention(null);
    requestAnimationFrame(resize);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (mention && options.length) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSel((s) => (s + 1) % options.length);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSel((s) => (s - 1 + options.length) % options.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pick(options[sel].id);
        return;
      }
      if (e.key === "Escape") {
        setMention(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  }

  return (
    <div className="relative border-t border-slate-200 bg-white px-4 pb-3 pt-2">
      {mention && options.length > 0 && (
        <div className="absolute bottom-full left-4 right-4 mb-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg sm:right-auto sm:w-96">
          {options.map((o, i) => (
            <button
              key={o.id}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o.id);
              }}
              className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${i === sel ? "bg-indigo-50" : "hover:bg-slate-50"}`}
            >
              {o.id === "equipe" ? (
                <span className="flex h-6 w-6 items-center justify-center rounded bg-slate-800 text-xs text-white">👥</span>
              ) : (
                <Avatar employee={employees[o.id]} size={24} />
              )}
              <span className="font-semibold">@{o.label}</span>
              <span className="truncate text-xs text-slate-500">{o.sub}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => {
            setText(e.target.value);
            detect(e.target.value, e.target.selectionStart);
            resize();
          }}
          onKeyDown={onKeyDown}
          onClick={(e) => detect(text, e.currentTarget.selectionStart)}
          className="max-h-56 flex-1 resize-none bg-transparent py-1 text-[15px] outline-none placeholder:text-slate-400 disabled:opacity-60"
        />
        {busy && onStop ? (
          <button onClick={onStop} className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-700" title="Arrêter les réponses en cours dans ce fil">
            ■ Stop
          </button>
        ) : (
          <button
            onClick={send}
            disabled={!text.trim() || disabled || busy}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            Envoyer
          </button>
        )}
      </div>
      <p className="mt-1 hidden px-1 text-[11px] text-slate-400 sm:block">
        {allowMentions ? "@prénom pour appeler quelqu'un · @equipe pour tout le monde · " : ""}Entrée pour envoyer · Maj+Entrée pour aller à la ligne
      </p>
    </div>
  );
}
