import { Download } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";

/**
 * Наглядный пример файла для загрузки сотрудников: мини-таблица в стиле Excel
 * (буквы колонок, номера строк, шапка в первой строке) и кнопка скачать шаблон.
 * Профессию передаём из справочника (prof), иначе загрузка её не узнает.
 * На телефоне таблица прокручивается вбок, первая колонка (ФИО) закреплена.
 */
export function ExcelSample({ lang: L, docCol, prof = "", compact = false, download = true }: { lang: Lang; docCol?: string; prof?: string; compact?: boolean; download?: boolean }) {
  const head = [`${t(L, "impColName")} *`, t(L, "impColIin"), t(L, "impColPos"), t(L, "impColPhone"), t(L, "impColProf"), t(L, "impColOrg")];
  const rows = [
    ["Иванов Иван Иванович", "900101300123", "Машинист автокрана", "+7 700 123 45 67", prof, "ТОО «ГидТек»"],
    ["Сапарова Алия Маратовна", "880512400456", "Электромонтёр", "", "", ""],
    ["Ким Сергей Олегович", "", "", "", "", ""],
  ];
  if (docCol) {
    head.push(docCol);
    rows[0].push("31.12.2027");
    rows[1].push("бессрочно");
    rows[2].push("");
  }
  const letters = head.map((_, i) => String.fromCharCode(65 + i));
  return (
    <figure className={`xs ${compact ? "compact" : ""}`}>
      <figcaption className="xs-cap">
        <b>{t(L, "impSampleTitle")}</b>
        <span className="muted small">{t(L, "impSampleText")}</span>
      </figcaption>
      <div className="xs-scroll" tabIndex={0} role="region" aria-label={t(L, "impSampleTitle")}>
        <table className="xs-table" data-keep>
          <thead>
            <tr className="xs-letters" aria-hidden>
              <th className="xs-n" />
              {letters.map((l) => <th key={l}>{l}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr className="xs-head">
              <td className="xs-n">1</td>
              {head.map((h) => <th key={h} scope="col">{h}</th>)}
            </tr>
            {rows.map((r, n) => (
              <tr key={n}>
                <td className="xs-n">{n + 2}</td>
                {r.map((c, i) => <td key={i} className={c ? "" : "xs-empty"}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="xs-notes muted small">
        <li>{t(L, "impSampleNote1")}</li>
        <li>{t(L, "impSampleNote2")}</li>
        <li>{t(L, "impSampleNote3")}</li>
      </ul>
      {download && (
      <div className="row xs-actions">
        <a className="btn small" href="/workers-template" download><Download size={16} aria-hidden />{t(L, "impDownloadXlsx")}</a>
        <a className="link small" href="/workers-template?csv=1" download>{t(L, "impDownloadCsv")}</a>
      </div>
      )}
    </figure>
  );
}
