"use client";

import { useRef, useState } from "react";

const MAX_SIDE = 1600;

/** Уменьшает фото в браузере, чтобы снимки с телефона быстро уходили и по слабой связи. */
async function shrink(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.82));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function PhotoInput({ label, hint }: { label: string; hint: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);

  const sync = (next: File[]) => {
    const dt = new DataTransfer();
    next.forEach((f) => dt.items.add(f));
    inputRef.current!.files = dt.files;
    previews.forEach(URL.revokeObjectURL);
    setPreviews(next.map((f) => URL.createObjectURL(f)));
    setFiles(next);
  };

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
    e.target.value = "";
    const small = await Promise.all(picked.map(shrink));
    sync([...files, ...small].slice(0, 10));
  };

  return (
    <div className="photos">
      <input ref={inputRef} type="file" name="photos" multiple hidden readOnly />
      <input ref={pickRef} type="file" accept="image/*" multiple hidden onChange={onPick} />
      <div className="thumbs">
        {previews.map((src, i) => (
          <button
            type="button"
            key={src}
            className="thumb"
            onClick={() => sync(files.filter((_, j) => j !== i))}
            aria-label="×"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" />
            <span>×</span>
          </button>
        ))}
        <button type="button" className="thumb add" onClick={() => pickRef.current?.click()}>
          <b>+</b>
          {label}
        </button>
      </div>
      {files.length === 0 && <p className="hint">{hint}</p>}
    </div>
  );
}
