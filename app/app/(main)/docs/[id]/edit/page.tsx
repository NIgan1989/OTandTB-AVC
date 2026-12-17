import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Archive, ArchiveRestore } from "lucide-react";
import { toggleDocArchiveAction, updateDocAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocFields } from "@/components/Docs";
import { CardHead, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDoc, listDocSections } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageDocs } from "@/lib/rules";

/** Правка карточки документа отдельным экраном: данные, новая редакция файла, перенос в архив. */
export default async function EditDocPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  if (!canManageDocs(u)) notFound();
  const d = await getDoc(Number((await params).id));
  if (!d) notFound();
  const L = u.lang;
  const sections = await listDocSections();
  const back = `/docs/${d.id}`;
  return (
    <div className="form-wrap">
      <Link href={back} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{d.code || d.title}</Link>
      <PageHeader title={t(L, "editTitle")} sub={[d.code, d.title].filter(Boolean).join(" · ")} />
      <ActionForm action={updateDocAction}>
        <input type="hidden" name="id" value={d.id} />
        <input type="hidden" name="back" value={back} />
        <section className="card">
          <DocFields lang={L} sections={sections} doc={d} editing />
        </section>
        <div className="form-actions">
          <Link href={back} className="btn ghost">{t(L, "cancel")}</Link>
          <button className="btn submit">{t(L, "save")}</button>
        </div>
      </ActionForm>

      <section className="card mt">
        <CardHead title={t(L, d.archived ? "docRestore" : "docToArchive")} />
        <ActionForm action={toggleDocArchiveAction}>
          <input type="hidden" name="id" value={d.id} />
          <button className={`btn ${d.archived ? "ghost" : "danger"} small`}>
            {d.archived ? <ArchiveRestore size={16} aria-hidden /> : <Archive size={16} aria-hidden />}
            {t(L, d.archived ? "docRestore" : "docToArchive")}
          </button>
        </ActionForm>
      </section>
    </div>
  );
}
