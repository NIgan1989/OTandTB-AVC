"use client";

import { useRouter } from "next/navigation";

/** Выпадающий фильтр: при выборе сразу открывает страницу с нужным адресом. */
export function FilterSelect({
  label, value, options,
}: {
  label: string;
  value: string;
  options: { href: string; value: string; label: string }[];
}) {
  const router = useRouter();
  return (
    <label className="toolbar-select">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => {
          const o = options.find((x) => x.value === e.target.value);
          if (o) router.push(o.href);
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  );
}
