"use client";

import { useRef } from "react";

export interface PersonOption {
  name: string;
  position: string;
  org: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Ф.И.О. и должность участника наряда. Когда выбирают зарегистрированного пользователя,
 * должность подставляется из его регистрации. Введённую вручную должность не трогаем.
 */
export function PersonFields({
  people,
  nameField,
  posField,
  nameLabel,
  posLabel,
  name,
  pos,
  withOrg = false,
}: {
  people: PersonOption[];
  nameField: string;
  posField: string;
  nameLabel: string;
  posLabel: string;
  name: string;
  pos: string;
  /** Для производителя работ: «Организация, должность». */
  withOrg?: boolean;
}) {
  const posRef = useRef<HTMLInputElement>(null);
  const auto = useRef<string | null>(null);

  const fill = (value: string) => {
    const el = posRef.current;
    if (!el) return;
    // Однофамильцы с разными должностями: не угадываем, должность вводят вручную.
    const variants = new Set(
      people.filter((x) => norm(x.name) === norm(value)).map((p) => (withOrg ? [p.org, p.position].filter(Boolean).join(", ") : p.position))
    );
    const next = variants.size === 1 ? [...variants][0] : "";
    const untouched = el.value.trim() === "" || el.value === auto.current;
    if (!untouched) return;
    if (next) {
      el.value = next;
      auto.current = next;
    } else if (auto.current !== null) {
      el.value = "";
      auto.current = null;
    }
  };

  return (
    <div className="grid2">
      <label className="field">
        <span>{nameLabel}</span>
        <input type="text" name={nameField} list="permit-people" required maxLength={200} defaultValue={name} autoComplete="off"
          onChange={(e) => fill(e.currentTarget.value)} />
      </label>
      <label className="field">
        <span>{posLabel}</span>
        <input ref={posRef} type="text" name={posField} maxLength={400} defaultValue={pos} />
      </label>
    </div>
  );
}
