"use client";

/** Выпадающий список, который сохраняет выбор сразу: при смене значения отправляет свою форму. */
export function AutoSelect({
  name, value, options, label,
}: {
  name: string; value: string; options: { value: string; label: string }[]; label: string;
}) {
  return (
    <select name={name} defaultValue={value} aria-label={label} className="inline-select" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
