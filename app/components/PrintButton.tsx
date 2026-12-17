"use client";

import { Printer } from "lucide-react";

/** Кнопка печати: браузер печатает только лист документа, его же можно сохранить в PDF. */
export function PrintButton({ label, small = false }: { label: string; small?: boolean }) {
  return (
    <button type="button" className={`btn ghost noprint${small ? " small" : ""}`} onClick={() => window.print()} aria-label={label} title={label}>
      {small && <Printer size={16} aria-hidden />}
      <span className={small ? "pb-label" : undefined}>{label}</span>
    </button>
  );
}
