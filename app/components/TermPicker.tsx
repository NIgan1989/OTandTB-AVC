"use client";

import { useState } from "react";

/** Выбор срока устранения: немедленно, через несколько дней или дата. */
export function TermPicker({
  labels,
  minDate,
}: {
  labels: { immediately: string; days: string; date: string };
  minDate: string;
}) {
  const [term, setTerm] = useState("");
  const options: [string, string][] = [
    ["now", labels.immediately],
    ["1", `1 ${labels.days}`],
    ["3", `3 ${labels.days}`],
    ["7", `7 ${labels.days}`],
    ["date", labels.date],
  ];
  return (
    <div>
      <div className="chips">
        {options.map(([v, l]) => (
          <label key={v} className="chip">
            <input type="radio" name="term" value={v} checked={term === v} onChange={() => setTerm(v)} />
            <span>{l}</span>
          </label>
        ))}
      </div>
      {term === "date" && <input type="date" name="dueDate" min={minDate} required className="mt" />}
    </div>
  );
}
