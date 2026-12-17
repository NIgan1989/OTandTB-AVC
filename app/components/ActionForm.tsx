"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2 } from "lucide-react";
import type { FormState } from "@/app/actions";

/**
 * Форма с серверным действием. Показывает ошибку или подтверждение.
 * При ошибке введённые данные и фото сохраняются, при успехе форма очищается.
 */
export function ActionForm({
  action,
  children,
  className,
}: {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!state?.ok) return;
    ref.current?.reset();
    setToast(state.ok);
    const timer = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(timer);
  }, [state]);
  // Окно с этой формой (components/Modal) закрывается само, когда отправка завершилась без ошибки.
  // Часть действий при успехе возвращает null (без сообщения), поэтому смотрим на завершение отправки.
  const sent = useRef(false);
  useEffect(() => {
    if (pending || !sent.current) return;
    sent.current = false;
    if (!state?.error) ref.current?.dispatchEvent(new CustomEvent("action-ok", { bubbles: true }));
  }, [pending, state]);
  return (
    <form
      ref={ref}
      className={className}
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        sent.current = true;
        startTransition(() => dispatch(fd));
      }}
    >
      {children}
      {state?.error && <p className="msg err" role="alert">{state.error}</p>}
      {state?.ok && <p className="msg ok sr-only" role="status">{state.ok}</p>}
      {/* Подтверждение всплывает снизу экрана и само скрывается, как в мобильных приложениях. */}
      {toast && typeof document !== "undefined" &&
        createPortal(
          <div className="toast" aria-hidden onClick={() => setToast(null)}>
            <CheckCircle2 size={18} strokeWidth={2.2} />
            <span>{toast}</span>
          </div>,
          document.body,
        )}
    </form>
  );
}
