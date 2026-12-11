import { FileImage, FileSpreadsheet, FileText, Link2 } from "lucide-react";
import type { Doc, DocFile, DocSection } from "@/lib/data";
import { t, type Lang } from "@/lib/i18n";
import { FileDrop } from "./FileDrop";

/** Значок и цвет по виду файла: PDF, Word, Excel, скан или ссылка. */
export function docKind(f: DocFile): { Icon: typeof FileText; tone: string; label: string } {
  const m = f.fileMime ?? "";
  if (!f.fileId && f.link) return { Icon: Link2, tone: "blue", label: "URL" };
  if (m === "application/pdf") return { Icon: FileText, tone: "red", label: "PDF" };
  if (m.includes("word")) return { Icon: FileText, tone: "blue", label: "DOC" };
  if (m.includes("excel") || m.includes("sheet")) return { Icon: FileSpreadsheet, tone: "green", label: "XLS" };
  if (m.startsWith("image/")) return { Icon: FileImage, tone: "orange", label: m === "image/png" ? "PNG" : "JPG" };
  return { Icon: FileText, tone: "", label: "" };
}

export function fileSize(n: number | null): string {
  if (!n) return "";
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}

/** Адрес, по которому открывается файл или ссылка документа. */
export const docHref = (f: DocFile) => (f.fileId ? `/files/${f.fileId}` : f.link ?? "");

export const sectionName = (s: { nameRu: string; nameKk: string }, L: Lang) => (L === "kk" && s.nameKk ? s.nameKk : s.nameRu);

/** Поля карточки документа. При правке файл необязателен: пустое поле оставляет текущую редакцию. */
export function DocFields({
  lang: L, sections, doc, defaultSection, editing = false,
}: {
  lang: Lang;
  sections: DocSection[];
  doc?: Doc;
  defaultSection?: number;
  editing?: boolean;
}) {
  return (
    <>
      <div className="field">
        <span>{t(L, "docSection")}</span>
        <div className="chips">
          {sections.map((s, i) => (
            <label key={s.id} className="chip">
              <input
                type="radio"
                name="sectionId"
                value={s.id}
                required
                defaultChecked={doc ? doc.sectionId === s.id : defaultSection ? defaultSection === s.id : i === 0}
              />
              <span>{sectionName(s, L)}</span>
            </label>
          ))}
        </div>
      </div>
      <div className="grid2">
        <label className="field">
          <span>{t(L, "docCode")}</span>
          <input type="text" name="code" maxLength={100} placeholder={t(L, "docCodeHint")} defaultValue={doc?.code} />
        </label>
        <label className="field">
          <span>{t(L, "docIssuer")}</span>
          <input type="text" name="issuer" maxLength={200} defaultValue={doc ? doc.issuer : "ТОО «ПНХЗ»"} />
        </label>
      </div>
      <label className="field">
        <span>{t(L, "docTitle")}</span>
        <input type="text" name="title" required maxLength={300} defaultValue={doc?.title} />
      </label>
      <div className="grid3">
        <label className="field">
          <span>{t(L, "docEdition")}</span>
          <input type="text" name="edition" maxLength={100} placeholder={t(L, "docEditionHint")} defaultValue={doc?.edition} />
        </label>
        <label className="field">
          <span>{t(L, "docEffective")}</span>
          <input type="date" name="effectiveOn" defaultValue={doc?.effectiveOn ?? ""} />
        </label>
        <label className="field">
          <span>{t(L, "docReview")}</span>
          <input type="date" name="reviewOn" defaultValue={doc?.reviewOn ?? ""} />
        </label>
      </div>
      <label className="field">
        <span>{t(L, "docSummary")}</span>
        <textarea name="summary" rows={3} maxLength={2000} defaultValue={doc?.summary} />
      </label>
      <div className="grid2">
        <label className="field">
          <span>{t(L, editing ? "docNewEdition" : "docFile")}</span>
          <FileDrop name="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
          <small className="hint">{t(L, editing ? "docNewEditionHint" : "docFileHint")}</small>
        </label>
        <label className="field">
          <span>{t(L, "docLink")}</span>
          <input type="url" name="link" maxLength={500} placeholder="https://" />
        </label>
      </div>
    </>
  );
}
