"use client";

/** Кнопка печати: браузер печатает только лист документа, его же можно сохранить в PDF. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="btn ghost noprint" onClick={() => window.print()}>
      {label}
    </button>
  );
}
