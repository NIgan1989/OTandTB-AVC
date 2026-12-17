"use client";

import { FileCheck2, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Поле выбора файла в виде зоны «перетащите сюда или выберите» (как в HoneyBook и Upwork).
 * Настоящий input лежит поверх зоны прозрачным слоем, поэтому работают и нажатие, и перетаскивание,
 * а форма получает файл как обычно. После выбора видно имя и размер файла.
 */
export function FileDrop({
  name, accept, required, label, hint, multiple = false, many = "",
}: {
  /** Можно выбрать сразу несколько файлов. */
  multiple?: boolean;
  /** Подпись для нескольких файлов: «Выбрано файлов: {n}». */
  many?: string;
  name: string;
  accept?: string;
  required?: boolean;
  /** «Выберите файл» на языке пользователя. */
  label: string;
  /** Пояснение под надписью: «или перетащите сюда» и допустимые форматы. */
  hint?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; size: string } | null>(null);
  const [over, setOver] = useState(false);
  // После успешной отправки форма очищается через reset(), а он не вызывает onChange:
  // сбрасываем показанный файл вместе с формой, чтобы не казалось, что файл всё ещё приложен.
  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const onReset = () => { setFile(null); setOver(false); };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);
  const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);
  return (
    <div className={`fdrop ${over ? "over" : ""} ${file ? "has" : ""}`}>
      <input
        ref={ref}
        type="file"
        name={name}
        accept={accept}
        required={required}
        multiple={multiple}
        onChange={(e) => {
          const list = [...(e.currentTarget.files ?? [])];
          const f = list[0];
          if (list.length > 1) {
            setFile({ name: many.replace("{n}", String(list.length)), size: list.map((x) => x.name).join(", ") });
          } else {
            setFile(f ? { name: f.name, size: size(f.size) } : null);
          }
          setOver(false);
        }}
        onDragEnter={() => setOver(true)}
        onDragLeave={() => setOver(false)}
      />
      <span className="fdrop-ico" aria-hidden>{file ? <FileCheck2 size={22} /> : <UploadCloud size={22} />}</span>
      <span className="fdrop-text">
        <b>{file ? file.name : label}</b>
        <small>{file ? file.size : hint}</small>
      </span>
      {file && (
        <button
          type="button"
          className="fdrop-clear"
          aria-label="×"
          onClick={() => {
            if (ref.current) ref.current.value = "";
            setFile(null);
          }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
}
