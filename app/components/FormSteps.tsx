"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";

/**
 * Длинная форма по шагам на одной странице: сверху шаги-вкладки, внизу «Назад» и «Далее».
 * Все поля остаются в одной форме и отправляются вместе; если браузер находит незаполненное
 * обязательное поле на скрытом шаге, этот шаг открывается сам.
 */
export function FormSteps({
  steps, submit, labels,
}: {
  steps: { key: string; title: string; content: ReactNode }[];
  submit: ReactNode;
  labels: { next: string; back: string; step: string };
}) {
  const [cur, setCur] = useState(0);
  const [seen, setSeen] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const go = (i: number) => {
    setCur(i);
    setSeen((s) => Math.max(s, i));
    root.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  useEffect(() => {
    const form = root.current?.closest("form");
    if (!form) return;
    const onInvalid = (e: Event) => {
      const sec = (e.target as HTMLElement).closest<HTMLElement>("[data-step]");
      if (!sec) return;
      const i = Number(sec.dataset.step);
      setCur((c) => (c === i ? c : i));
    };
    form.addEventListener("invalid", onInvalid, true);
    return () => form.removeEventListener("invalid", onInvalid, true);
  }, []);
  const last = cur === steps.length - 1;
  return (
    <div ref={root} className="fsteps">
      <ol className="fsteps-nav" aria-label={labels.step}>
        {steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              className={i === cur ? "on" : i <= seen ? "done" : ""}
              aria-current={i === cur ? "step" : undefined}
              onClick={() => go(i)}
            >
              <span className="fsteps-dot">{i < cur || (i <= seen && i !== cur) ? <Check size={13} strokeWidth={3} aria-hidden /> : i + 1}</span>
              <span className="fsteps-label">{s.title}</span>
            </button>
          </li>
        ))}
      </ol>
      {steps.map((s, i) => (
        <div key={s.key} data-step={i} hidden={i !== cur}>
          {s.content}
        </div>
      ))}
      <div className="fsteps-foot">
        {cur > 0 && <button type="button" className="btn ghost" onClick={() => go(cur - 1)}>← {labels.back}</button>}
        {/* Разные ключи: иначе React переиспользует ту же кнопку, и щелчок «Далее» на предпоследнем шаге отправит форму. */}
        {last ? <span key="submit" className="fsteps-submit">{submit}</span> : <button key="next" type="button" className="btn" onClick={() => go(cur + 1)}>{labels.next} →</button>}
      </div>
    </div>
  );
}
