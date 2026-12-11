"use client";

import { useEffect, useRef, useState } from "react";

/** Поле для подписи пальцем или мышью. Результат уходит в скрытое поле signature (PNG). */
export function SignaturePad({
  saved,
  labels,
  name = "signature",
}: {
  saved?: string | null;
  labels: { hint: string; clear: string; useSaved: string };
  /** Имя скрытого поля, если на форме несколько подписей. */
  name?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [value, setValue] = useState("");

  /** Подгоняет холст под его размер на экране. Поле может быть в свёрнутом блоке, где его размер сначала нулевой. */
  const fit = () => {
    const c = canvasRef.current;
    if (!c || !c.clientWidth) return;
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(c.clientWidth * ratio);
    const h = Math.round(c.clientHeight * ratio);
    if (c.width === w && c.height === h) return;
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#2D2E2B";
    setValue("");
  };

  useEffect(() => {
    fit();
    const ro = new ResizeObserver(() => {
      // После подписи размер не трогаем, чтобы не стереть её.
      if (!drawing.current && !canvasRef.current?.classList.contains("signed")) fit();
    });
    ro.observe(canvasRef.current!);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pos = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };

  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    fit();
    canvasRef.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = canvasRef.current!.getContext("2d")!;
    const [x, y] = pos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current!.getContext("2d")!;
    const [x, y] = pos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };
  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    setValue(canvasRef.current!.toDataURL("image/png"));
  };

  const clear = () => {
    const c = canvasRef.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setValue("");
  };

  const applySaved = () => {
    if (!saved) return;
    const c = canvasRef.current!;
    const img = new Image();
    img.onload = () => {
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.clientWidth, c.clientHeight);
      setValue(saved);
    };
    img.src = saved;
  };

  return (
    <div className="sigpad">
      <p className="hint">{labels.hint}</p>
      <canvas
        ref={canvasRef}
        className={value ? "signed" : ""}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <input type="hidden" name={name} value={value} />
      <div className="row">
        <button type="button" className="btn ghost small" onClick={clear}>
          {labels.clear}
        </button>
        {saved && (
          <button type="button" className="btn ghost small" onClick={applySaved}>
            {labels.useSaved}
          </button>
        )}
      </div>
    </div>
  );
}
