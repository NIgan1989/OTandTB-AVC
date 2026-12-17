import { BookOpenText, CalendarCheck, Hash } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createDocAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { sectionName } from "@/components/Docs";
import { FileDrop } from "@/components/FileDrop";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listDocSections } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageDocs } from "@/lib/rules";

// Добавление в реестр инструкций: только файлы. Карточку и пункты система заполняет из текста.
export default async function NewDocPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const u = await requireUser();
  if (!canManageDocs(u)) notFound();
  const L = u.lang;
  const sections = await listDocSections();
  const s = Number((await searchParams).s);
  const preset = Number.isInteger(s) && sections.some((x) => x.id === s) ? s : null;
  const auto = [
    { Icon: Hash, text: t(L, "docAuto1") },
    { Icon: CalendarCheck, text: t(L, "docAuto2") },
    { Icon: BookOpenText, text: t(L, "docAuto3") },
  ];
  return (
    <div className="form-wrap">
      <p className="back"><Link href="/docs">{t(L, "navDocs")}</Link></p>
      <PageHeader title={t(L, "docAdd")} hint={t(L, "docAddSub")} />
      <ActionForm action={createDocAction}>
        <section className="card">
          <div className="fdrop-big">
            <FileDrop
              name="file"
              multiple
              accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"
              label={t(L, "docDropLabel")}
              hint={t(L, "docDropHint")}
              many={t(L, "docDropMany")}
            />
          </div>
          <ul className="auto-list" aria-label={t(L, "docAddSub")}>
            {auto.map(({ Icon, text }) => (
              <li key={text}><span className="vrow-ico green" aria-hidden><Icon size={16} /></span>{text}</li>
            ))}
          </ul>
          <div className="field">
            <span>{t(L, "docSection")}</span>
            <div className="chips">
              <label className="chip">
                <input type="radio" name="sectionId" value="auto" defaultChecked={!preset} />
                <span>{t(L, "docSectionAuto")}</span>
              </label>
              {sections.map((x) => (
                <label key={x.id} className="chip">
                  <input type="radio" name="sectionId" value={x.id} defaultChecked={preset === x.id} />
                  <span>{sectionName(x, L)}</span>
                </label>
              ))}
            </div>
          </div>
          <details className="mt">
            <summary>{t(L, "docByLink")}</summary>
            <label className="field">
              <span>{t(L, "docTitle")}</span>
              <input type="text" name="title" maxLength={300} />
            </label>
            <label className="field">
              <span>{t(L, "docLink")}</span>
              <input type="url" name="link" maxLength={500} placeholder="https://" />
            </label>
          </details>
          <button className="btn wide submit mt">{t(L, "docAddToRegistry")}</button>
        </section>
      </ActionForm>
    </div>
  );
}
