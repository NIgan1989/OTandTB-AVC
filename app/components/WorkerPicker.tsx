"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export interface PickedWorker { id: number; label: string }

/**
 * Выбор сотрудников по ФИО: набираете фамилию, выбираете из подсказки, человек встаёт меткой под полем.
 * Список подсказок общий на страницу (<datalist id=listId>, у каждого option есть data-id).
 */
export function WorkerPicker({
  listId, name, selected, placeholder, removeLabel,
}: {
  listId: string; name: string; selected: PickedWorker[]; placeholder: string; removeLabel: string;
}) {
  const [picked, setPicked] = useState(selected);
  const [text, setText] = useState("");
  // Сохранённый список изменился (после сохранения) — показываем его.
  const savedKey = selected.map((w) => w.id).join(",");
  const [key, setKey] = useState(savedKey);
  if (key !== savedKey) { setKey(savedKey); setPicked(selected); }
  // «Отмена» сбрасывает форму: возвращаем сохранённый выбор, иначе отменённые правки уйдут при следующем сохранении.
  const box = useRef<HTMLDivElement>(null);
  const saved = useRef(selected);
  useEffect(() => { saved.current = selected; });
  useEffect(() => {
    const form = box.current?.closest("form");
    if (!form) return;
    const onReset = () => { setPicked(saved.current); setText(""); };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);
  const onText = (v: string) => {
    const opt = Array.from(document.querySelectorAll<HTMLOptionElement>(`#${listId} option`)).find((o) => o.value === v);
    const id = Number(opt?.dataset.id);
    if (!opt || !id) return setText(v);
    setPicked((p) => (p.some((x) => x.id === id) ? p : [...p, { id, label: v }]));
    setText("");
  };
  return (
    <div className="wk-pick" ref={box}>
      <input type="search" list={listId} value={text} placeholder={placeholder} autoComplete="off" onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      {picked.length > 0 && (
        <div className="wk-picked">
          {picked.map((w) => (
            <span key={w.id} className="pill">
              <input type="hidden" name={name} value={w.id} />
              {w.label}
              <button type="button" aria-label={`${removeLabel}: ${w.label}`} onClick={() => setPicked((p) => p.filter((x) => x.id !== w.id))}><X size={13} aria-hidden /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
