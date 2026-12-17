"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Всплывающее окно на нативном <dialog> (как «Add custom item» в Shopify).
 * На телефоне выезжает шторкой снизу. Закрывается крестиком, Esc, кликом по фону
 * и само после успешного сохранения формы внутри (событие action-ok из ActionForm).
 * Открыть можно своей кнопкой (trigger) или извне через <OpenModal target="id">.
 */
export function Modal({
  id,
  title,
  trigger,
  triggerClass = "btn small",
  closeLabel = "Закрыть",
  fab,
  children,
}: {
  id: string;
  title: ReactNode;
  trigger?: ReactNode;
  triggerClass?: string;
  closeLabel?: string;
  /** На телефоне кнопка становится центральной кнопкой нижней панели. */
  fab?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const done = () => d.close();
    d.addEventListener("action-ok", done);
    return () => d.removeEventListener("action-ok", done);
  }, []);
  return (
    <>
      {trigger && (
        <button type="button" className={triggerClass} data-fab={fab ? "" : undefined} onClick={() => openModal(id)}>
          {trigger}
        </button>
      )}
      <dialog
        id={id}
        ref={ref}
        className="modal"
        aria-labelledby={`${id}-t`}
        onClick={(e) => {
          // Клик по затемнённому фону (сам <dialog>, не его содержимое) закрывает окно.
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="modal-box">
          <header className="modal-head">
            <h2 id={`${id}-t`}>{title}</h2>
            <button type="button" className="modal-x" aria-label={closeLabel} onClick={() => ref.current?.close()}>
              <X size={18} aria-hidden />
            </button>
          </header>
          <div className="modal-body">{children}</div>
        </div>
      </dialog>
    </>
  );
}

/** Открывает окно и подставляет значения в поля формы внутри (например, выбранную позицию). */
export function openModal(id: string, values?: Record<string, string | number>) {
  const d = document.getElementById(id) as HTMLDialogElement | null;
  if (!d) return;
  for (const [key, v] of Object.entries(values ?? {})) {
    // «ph:поле» задаёт подсказку внутри поля (например, текущий остаток), остальное — значение.
    const ph = key.startsWith("ph:");
    const name = ph ? key.slice(3) : key;
    if (ph) {
      d.querySelectorAll<HTMLInputElement>(`[name="${name}"]`).forEach((el) => (el.placeholder = String(v)));
      continue;
    }
    d.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`).forEach((el) => {
      el.value = String(v);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }
  d.showModal();
  d.querySelector<HTMLElement>(".modal-body input:not([type=hidden]):not([readonly]), .modal-body select, .modal-body textarea")?.focus();
}

/** Кнопка в строке списка, открывающая общее окно с нужными значениями. */
export function OpenModal({
  target,
  values,
  className = "btn ghost small",
  children,
  title,
}: {
  target: string;
  values?: Record<string, string | number>;
  className?: string;
  children: ReactNode;
  title?: string;
}) {
  return (
    <button type="button" className={className} title={title} onClick={() => openModal(target, values)}>
      {children}
    </button>
  );
}

/** «Отмена» в подвале формы окна: сбрасывает форму и закрывает окно. */
export function ModalCancel({ label }: { label: string }) {
  return (
    <button
      type="reset"
      className="btn ghost"
      onClick={(e) => e.currentTarget.closest("dialog")?.close()}
    >
      {label}
    </button>
  );
}

/** Открывает окно сразу после загрузки страницы (ссылка вида ?open=receive&ppe=5) и убирает параметр из адреса. */
export function AutoOpen({ target, values }: { target: string; values?: Record<string, string | number> }) {
  const first = useRef({ target, values });
  useEffect(() => {
    // Только один раз: после сохранения страница перерисовывается, окно не должно открыться снова.
    openModal(first.current.target, first.current.values);
    const u = new URL(window.location.href);
    u.searchParams.delete("open");
    u.searchParams.delete("ppe");
    window.history.replaceState(null, "", u.pathname + u.search);
  }, []);
  return null;
}
