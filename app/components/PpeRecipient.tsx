"use client";

import { useId, useState } from "react";
import { UserCheck } from "lucide-react";

export interface RecipientRef { id: number; fullName: string; position: string; orgName: string }

const norm = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * ФИО и должность получателя СИЗ с подсказками из базы сотрудников.
 * Выбранный сотрудник запоминается, и выдача появляется в его карточке.
 */
export function PpeRecipient({
  workers, labels, initial, defaultName = "", defaultPosition = "",
}: {
  workers: RecipientRef[];
  labels: { name: string; position: string; linked: string };
  /** Сотрудник из базы, уже выбранный получателем. */
  initial?: RecipientRef;
  /** ФИО и должность из записи, если сотрудник не из базы. */
  defaultName?: string;
  defaultPosition?: string;
}) {
  const list = useId();
  const [name, setName] = useState(initial?.fullName ?? defaultName);
  const [position, setPosition] = useState(initial?.position ?? defaultPosition);
  const [linked, setLinked] = useState<RecipientRef | null>(initial ?? null);

  const onName = (v: string) => {
    setName(v);
    const same = workers.filter((w) => norm(w.fullName) === norm(v));
    const w = same.length === 1 ? same[0] : null;
    setLinked(w);
    if (w && w.position) setPosition(w.position);
  };

  return (
    <>
      <label className="field">
        <span>{labels.name}</span>
        <input type="text" name="recipientName" required maxLength={200} autoComplete="off" list={list}
          value={name} onChange={(e) => onName(e.target.value)} />
        <datalist id={list}>
          {workers.map((w) => <option key={w.id} value={w.fullName}>{[w.position, w.orgName].filter(Boolean).join(" · ")}</option>)}
        </datalist>
        {linked && <span className="linked-chip"><UserCheck size={13} aria-hidden />{labels.linked}</span>}
      </label>
      <label className="field">
        <span>{labels.position}</span>
        <input type="text" name="recipientPosition" maxLength={200} autoComplete="off" value={position} onChange={(e) => setPosition(e.target.value)} />
      </label>
      <input type="hidden" name="workerId" value={linked?.id ?? ""} />
    </>
  );
}
