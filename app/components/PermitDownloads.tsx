"use client";

import { useState } from "react";
import { FileDown, FileType2 } from "lucide-react";

/** Листы бланка на странице: наряд, АБВР, Приложение Д, схема. */
const papers = () => Array.from(document.querySelectorAll<HTMLElement>("article.paper"));

const save = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};

const toDataUrl = async (src: string) => {
  if (src.startsWith("data:")) return src;
  const blob = await (await fetch(src)).blob();
  return await new Promise<string>((ok) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.readAsDataURL(blob);
  });
};

/** Стили бланка со страницы, чтобы Word показал его так же, как на экране. */
function paperCss(): string {
  const out: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of Array.from(rules)) {
      if (r instanceof CSSStyleRule && r.selectorText.includes(".paper")) out.push(r.cssText);
    }
  }
  return out.join("\n");
}

/** Скачать итоговый бланк наряда в PDF (листы A4) или в Word. */
export function PermitDownloads({ fileName, labels }: { fileName: string; labels: { pdf: string; word: string; busy: string } }) {
  const [busy, setBusy] = useState<"" | "pdf" | "word">("");

  const pdf = async () => {
    setBusy("pdf");
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
      const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const W = 210, H = 297, M = 10, CW = W - 2 * M, CH = H - 2 * M;
      let first = true;
      document.documentElement.classList.add("paper-export");
      try {
        for (const el of papers()) {
          const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true });
          const ctx = canvas.getContext("2d")!;
          // Режем высокий лист на страницы A4 по пустой строке, чтобы не разрезать текст пополам.
          const pagePx = Math.floor((canvas.width * CH) / CW);
          const blankRow = (y: number) => {
            const row = ctx.getImageData(0, y, canvas.width, 1).data;
            for (let i = 0; i < row.length; i += 16) if (row[i] < 235 || row[i + 1] < 235 || row[i + 2] < 235) return false;
            return true;
          };
          let y = 0;
          while (y < canvas.height) {
            let h = Math.min(pagePx, canvas.height - y);
            if (y + h < canvas.height) {
              for (let cut = y + h; cut > y + h * 0.8; cut -= 2) {
                if (blankRow(cut)) { h = cut - y; break; }
              }
            }
            const part = document.createElement("canvas");
            part.width = canvas.width;
            part.height = h;
            part.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
            if (!first) doc.addPage();
            first = false;
            doc.addImage(part.toDataURL("image/jpeg", 0.92), "JPEG", M, M, CW, (h * CW) / canvas.width);
            y += h;
          }
        }
      } finally {
        document.documentElement.classList.remove("paper-export");
      }
      doc.save(`${fileName}.pdf`);
    } finally {
      setBusy("");
    }
  };

  const word = async () => {
    setBusy("word");
    try {
      const parts: string[] = [];
      for (const el of papers()) {
        const copy = el.cloneNode(true) as HTMLElement;
        const imgs = Array.from(copy.querySelectorAll("img"));
        await Promise.all(imgs.map(async (img) => {
          try { img.src = await toDataUrl(img.getAttribute("src") ?? ""); } catch { img.remove(); }
        }));
        copy.querySelectorAll(".noprint, button").forEach((n) => n.remove());
        // Word берёт рамки таблиц из атрибутов надёжнее, чем из стилей.
        copy.querySelectorAll("table").forEach((tb) => { tb.setAttribute("border", "1"); tb.setAttribute("cellspacing", "0"); tb.setAttribute("width", "100%"); });
        parts.push(copy.outerHTML);
      }
      const html = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${fileName}</title>
<style>@page { size: A4; margin: 15mm; } body { font-family: "Times New Roman", serif; font-size: 12pt; color: #000; }
${paperCss()}
.paper { border: 0; box-shadow: none; padding: 0; } .paper table { min-width: 0; width: 100%; } img { max-width: 100%; }
.pagebreak { page-break-before: always; }
.c { text-align: center; } .cap { font-size: 8pt; text-align: center; } .pl { margin-top: 6pt; }
.pl-fill, .fill { border-bottom: 1px solid #000; } .pl-label { font-weight: normal; }
table { border-collapse: collapse; } th, td { border: 1px solid #000; padding: 3pt; font-size: 10pt; vertical-align: top; }
img { height: auto; }</style></head><body>${parts.join('<br class="pagebreak" clear="all" style="page-break-before:always">')}</body></html>`;
      save(new Blob(["\ufeff", html], { type: "application/msword" }), `${fileName}.doc`);
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <button type="button" className="btn ghost small noprint" onClick={pdf} disabled={busy !== ""} aria-busy={busy === "pdf"}>
        <FileDown size={16} aria-hidden />{busy === "pdf" ? labels.busy : labels.pdf}
      </button>
      <button type="button" className="btn ghost small noprint" onClick={word} disabled={busy !== ""} aria-busy={busy === "word"} data-more>
        <FileType2 size={16} aria-hidden />{busy === "word" ? labels.busy : labels.word}
      </button>
    </>
  );
}
