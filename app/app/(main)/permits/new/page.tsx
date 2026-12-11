import Link from "next/link";
import { notFound } from "next/navigation";
import { FileClock } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { t, tk } from "@/lib/i18n";
import { canWritePermit, PERMIT_KINDS, type PermitKind } from "@/lib/rules";

// Открытие наряда-допуска. Поля бланка появятся здесь строго по шаблонам компании.
export default async function NewPermitPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const u = await requireUser();
  if (!canWritePermit(u)) notFound();
  const L = u.lang;
  const asked = (await searchParams).kind ?? "";
  const kind: PermitKind = (PERMIT_KINDS as readonly string[]).includes(asked) ? (asked as PermitKind) : PERMIT_KINDS[0];

  return (
    <>
      <PageHeader title={t(L, "permNew")} sub={tk(L, "perm", kind)} />
      <section className="card">
        <div className="field">
          <span>{t(L, "permKind")}</span>
          <div className="pills">
            {PERMIT_KINDS.map((k) => (
              <Link key={k} href={`/permits/new?kind=${k}`} className={`pill ${k === kind ? "on" : ""}`}>{tk(L, "perm", k)}</Link>
            ))}
          </div>
        </div>
      </section>
      <Empty icon={FileClock} title={tk(L, "perm", kind)} text={t(L, "permTemplatePending")} href="/permits" action={t(L, "permTitle")} />
    </>
  );
}
