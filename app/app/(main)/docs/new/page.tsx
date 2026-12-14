import Link from "next/link";
import { notFound } from "next/navigation";
import { createDocAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { DocFields } from "@/components/Docs";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listDocSections } from "@/lib/data";
import { t } from "@/lib/i18n";
import { canManageDocs } from "@/lib/rules";

export default async function NewDocPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const u = await requireUser();
  if (!canManageDocs(u)) notFound();
  const L = u.lang;
  const sections = await listDocSections();
  const s = Number((await searchParams).s);
  return (
    <div className="form-wrap">
      <p className="back"><Link href="/docs">{t(L, "navDocs")}</Link></p>
      <PageHeader title={t(L, "docAdd")} hint={t(L, "docNewSub")} />
      <ActionForm action={createDocAction}>
        <section className="card">
          <DocFields lang={L} sections={sections} defaultSection={Number.isInteger(s) ? s : undefined} />
          <button className="btn wide submit">{t(L, "docAdd")}</button>
        </section>
      </ActionForm>
    </div>
  );
}
