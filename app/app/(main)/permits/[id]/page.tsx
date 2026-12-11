import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getPermit, listPermitSigns } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";

// Карточка наряда-допуска. Печатная форма будет сделана по шаблону компании.
export default async function PermitPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const p = await getPermit(u, Number((await params).id));
  if (!p) notFound();
  const signs = await listPermitSigns(p.id);

  return (
    <>
      <PageHeader title={`${t(L, "permNumber")} ${p.number ?? p.id}`} sub={tk(L, "perm", p.kind)} />
      <section className="card">
        <dl className="dl">
          <div><dt>{t(L, "status")}</dt><dd>{tk(L, "permSt", p.status)}</dd></div>
          <div><dt>{t(L, "permOrg")}</dt><dd>{p.orgName}</dd></div>
          <div><dt>{t(L, "permCreated")}</dt><dd>{p.createdByName}, {fmtDate(p.createdAt)}</dd></div>
        </dl>
        <p className="hint">{t(L, "permTemplatePending")}</p>
      </section>
      {signs.length > 0 && (
        <section className="card">
          <h2>{t(L, "permSigns")}</h2>
          <ul className="list">
            {signs.map((s) => (
              <li key={s.id}>{s.fullName}{s.position && `, ${s.position}`} · {fmtDate(s.signedAt)}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
