"use client";

import { useEffect, useState } from "react";

/**
 * Показывает страницы PDF картинками, чтобы схема в PDF попадала в печать бланка.
 * Библиотека чтения PDF загружается только когда схема в PDF действительно есть.
 */
export function PdfPages({ src, alt }: { src: string; alt: string }) {
  const [pages, setPages] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const data = await (await fetch(src)).arrayBuffer();
        const doc = await pdfjs.getDocument({ data }).promise;
        const out: string[] = [];
        for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
          const page = await doc.getPage(i);
          const view = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = view.width;
          canvas.height = view.height;
          await page.render({ canvas, viewport: view }).promise;
          out.push(canvas.toDataURL("image/png"));
        }
        if (!stop) setPages(out);
      } catch {
        if (!stop) setFailed(true);
      }
    })();
    return () => {
      stop = true;
    };
  }, [src]);

  if (failed) return <a href={src} target="_blank" rel="noreferrer">{alt} (PDF)</a>;
  // eslint-disable-next-line @next/next/no-img-element
  return <>{pages.map((p, i) => <img key={i} src={p} alt={`${alt} ${i + 1}`} />)}</>;
}
