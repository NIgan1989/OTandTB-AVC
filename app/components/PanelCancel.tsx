"use client";

/** «Отмена» в раскрывающейся форме добавления: очищает поля и сворачивает панель. */
export function PanelCancel({ label }: { label: string }) {
  return (
    <button
      type="reset"
      className="btn ghost"
      onClick={(e) => {
        const d = e.currentTarget.closest("details");
        if (d) d.open = false;
      }}
    >
      {label}
    </button>
  );
}
