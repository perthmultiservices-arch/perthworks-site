"use client";

import { memo, useMemo } from "react";
import { createAvatar, type StyleOptions } from "@dicebear/core";
import * as notionists from "@dicebear/notionists";
import type { Employee } from "@/lib/types";

type Opts = StyleOptions<notionists.Options>;

const cache = new Map<string, string>();

function avatarUri(seed: string, style?: Employee["avatarStyle"], face = false) {
  const key = `${seed}|${style?.hair ?? ""}|${style?.beard ?? ""}|${style?.glasses ?? ""}|${face}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const opts: Opts = { seed, gestureProbability: 0, bodyIconProbability: 0 };
  if (face) {
    // en petit, on zoome sur le visage pour qu'il reste lisible
    opts.scale = 150;
    opts.translateY = 14;
  }
  if (style?.hair) opts.hair = [style.hair as NonNullable<notionists.Options["hair"]>[number]];
  if (style?.beard) {
    opts.beard = [style.beard as NonNullable<notionists.Options["beard"]>[number]];
    opts.beardProbability = 100;
  } else opts.beardProbability = 0;
  if (style?.glasses) {
    opts.glasses = [style.glasses as NonNullable<notionists.Options["glasses"]>[number]];
    opts.glassesProbability = 100;
  } else opts.glassesProbability = 0;
  const uri = createAvatar(notionists, opts).toDataUri();
  cache.set(key, uri);
  return uri;
}

export const HAIR_OPTIONS = Array.from({ length: 63 }, (_, i) => `variant${String(i + 1).padStart(2, "0")}`).concat("hat");
export const BEARD_OPTIONS = Array.from({ length: 12 }, (_, i) => `variant${String(i + 1).padStart(2, "0")}`);
export const GLASSES_OPTIONS = Array.from({ length: 11 }, (_, i) => `variant${String(i + 1).padStart(2, "0")}`);

interface Props {
  employee?: Pick<Employee, "avatarSeed" | "avatarStyle" | "avatarImage" | "color" | "firstName">;
  size?: number;
  dot?: "on" | "busy" | "off" | "away" | null;
  className?: string;
}

const DOT: Record<string, string> = {
  on: "bg-emerald-500",
  busy: "bg-amber-400",
  away: "bg-sky-400",
  off: "bg-slate-400",
};

function AvatarImpl({ employee, size = 36, dot, className = "" }: Props) {
  const src = useMemo(() => {
    if (!employee) return "";
    return employee.avatarImage || avatarUri(employee.avatarSeed, employee.avatarStyle, size <= 28);
  }, [employee, size]);
  return (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }}>
      {employee ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={employee.firstName}
          width={size}
          height={size}
          className="h-full w-full rounded-lg object-cover"
          style={{ background: `${employee.color}22` }}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-lg bg-slate-800 text-xs font-bold text-white">
          ★
        </span>
      )}
      {dot && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 block rounded-full ring-2 ring-white ${DOT[dot]}`}
          style={{ width: Math.max(8, size / 4), height: Math.max(8, size / 4) }}
        />
      )}
    </span>
  );
}

export const Avatar = memo(AvatarImpl);

export function BossAvatar({ size = 36, name }: { size?: number; name: string }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-800 to-slate-600 font-bold text-amber-300"
      style={{ width: size, height: size, fontSize: size / 2.6 }}
    >
      {initials || "P"}
    </span>
  );
}
