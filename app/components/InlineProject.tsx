"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { setOrgProjectAction } from "@/app/actions";

/** Ячейка «Проект» в справочнике: нажал — поле ввода, Enter или уход с поля — сохранено, Esc — отмена. */
export function InlineProject({ id, value, listId, label, setLabel, canEdit }: {
  id: number; value: string; listId: string; label: string; setLabel: string; canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!canEdit) return <>{value}</>;
  const save = () => {
    setEditing(false);
    if (text.trim() === value) return;
    start(async () => {
      await setOrgProjectAction(id, text);
      router.refresh();
    });
  };
  if (editing) {
    return (
      <input
        className="cell-input"
        autoFocus
        list={listId}
        aria-label={label}
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); save(); }
          if (e.key === "Escape") { setText(value); setEditing(false); }
        }}
      />
    );
  }
  return (
    <button type="button" className={`cell-edit${value ? "" : " empty"}`} onClick={() => setEditing(true)} disabled={pending} title={label}>
      <span>{pending ? text : value || setLabel}</span>
      <Pencil size={13} aria-hidden />
    </button>
  );
}
