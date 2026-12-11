"use client";

/**
 * Выбор документа из базы инструкций: номер и название дописываются в поле «Основание»,
 * пункт инженер ТБ уточняет сам.
 */
export function BasisPicker({ label, options }: { label: string; options: { ref: string; group: string }[] }) {
  if (options.length === 0) return null;
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <div className="basis-pick">
      <select
        aria-label={label}
        value=""
        onChange={(e) => {
          const ref = e.target.value;
          const area = e.target.form?.elements.namedItem("basis");
          if (!ref || !(area instanceof HTMLTextAreaElement)) return;
          area.value = area.value.trim() ? `${area.value.trim()}; ${ref}` : ref;
          area.focus();
          area.setSelectionRange(area.value.length, area.value.length);
        }}
      >
        <option value="">{label}</option>
        {groups.map((g) => (
          <optgroup key={g} label={g}>
            {options.filter((o) => o.group === g).map((o) => (
              <option key={o.ref} value={o.ref}>{o.ref}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
