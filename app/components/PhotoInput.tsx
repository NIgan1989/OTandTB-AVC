"use client";

import { Camera, ImagePlus, X } from "lucide-react";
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

const MAX = 10;

/**
 * Несколько фото: сетка снимков с крестиком удаления, плитка «Снять» (сразу камера телефона)
 * и плитка «Из галереи» (выбор сразу нескольких снимков). До 10 фото, счётчик «3 / 10».
 */
export function PhotoInput({ label, hint, camera }: { label: string; hint: string; camera?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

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
    if (!picked.length) return;
    setBusy(true);
    const small = await Promise.all(picked.map(shrink));
    setBusy(false);
    sync([...files, ...small].slice(0, MAX));
  };

  const full = files.length >= MAX;
  return (
    <div className="photos">
      <input ref={inputRef} type="file" name="photos" multiple hidden readOnly />
      <input ref={pickRef} type="file" accept="image/*" multiple hidden onChange={onPick} />
      {camera && <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={onPick} />}
      <div className="thumbs">
        {previews.map((src, i) => (
          <div key={src} className="thumb">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" />
            <button type="button" className="thumb-x" onClick={() => sync(files.filter((_, j) => j !== i))} aria-label="×">
              <X size={14} strokeWidth={2.6} />
            </button>
          </div>
        ))}
        {busy && <div className="thumb sk" aria-hidden />}
        {!full && camera && (
          <button type="button" className="thumb add cam" onClick={() => camRef.current?.click()}>
            <Camera size={24} strokeWidth={1.9} />
            {camera}
          </button>
        )}
        {!full && (
          <button type="button" className="thumb add" onClick={() => pickRef.current?.click()}>
            <ImagePlus size={24} strokeWidth={1.9} />
            {label}
          </button>
        )}
      </div>
      <p className="hint photo-hint">
        {files.length > 0 ? <b className="photo-count">{files.length} / {MAX}</b> : null}
        {hint}
      </p>
    </div>
  );
}
