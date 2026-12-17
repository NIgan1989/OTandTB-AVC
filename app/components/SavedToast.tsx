"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2 } from "lucide-react";

/**
 * Подтверждение после возврата с экрана правки («Сохранено», «Документ внесён»).
 * Всплывает снизу, как в ActionForm, и убирает отметку из адреса, чтобы при обновлении страницы не появиться снова.
 */
export function SavedToast({ text }: { text: string }) {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("saved")) {
      url.searchParams.delete("saved");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const timer = setTimeout(() => setShown(false), 3800);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <p className="msg ok sr-only" role="status">{text}</p>
      {shown && typeof document !== "undefined" &&
        createPortal(
          <div className="toast" aria-hidden onClick={() => setShown(false)}>
            <CheckCircle2 size={18} strokeWidth={2.2} />
            <span>{text}</span>
          </div>,
          document.body,
        )}
    </>
  );
}
