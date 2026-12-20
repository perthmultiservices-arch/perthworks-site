"use client";

import { useEffect, useState } from "react";
import { inputCls } from "../ui";

/**
 * Champ numérique qui garde la saisie telle quelle pendant la frappe
 * et ne valide qu'à la sortie du champ (montants, pourcentages, quantités).
 */
export function ParsedInput({
  value,
  onChange,
  parse,
  format,
  placeholder,
  className = "",
  ariaLabel,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  parse: (s: string) => number | null;
  format: (v: number) => string;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(value === undefined ? "" : format(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(value === undefined ? "" : format(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      aria-label={ariaLabel}
      inputMode="decimal"
      className={`${inputCls} ${bad ? "border-red-400 focus:border-red-500 focus:ring-red-100" : ""} ${className}`}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value);
        setBad(false);
      }}
      onBlur={() => {
        if (!text.trim()) {
          onChange(undefined);
          return;
        }
        const v = parse(text);
        if (v === null) setBad(true);
        else onChange(v);
      }}
      title={bad ? "Nombre non reconnu (exemple : 1 234,50)" : undefined}
    />
  );
}

/** Format de saisie (sans symbole) : 1234,5 → « 1234,50 ». */
export const plainMoney = (c: number) => (c / 100).toFixed(2).replace(".", ",");
export const plainPercent = (bp: number) => String(bp / 100).replace(".", ",");
export const plainQty = (m: number) => String(m / 1000).replace(".", ",");
