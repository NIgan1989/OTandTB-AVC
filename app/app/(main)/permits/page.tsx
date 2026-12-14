import Link from "next/link";
import { notFound } from "next/navigation";
import { FileCheck2, Plus } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listPermits } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { canWritePermit, PERMIT_READY, type PermitKind } from "@/lib/rules";

const TONE: Record<string, string> = { DRAFT: "", OPEN: "orange", CLOSED: "green", CANCELLED: "red" };

// Наряды-допуски на ремонтные и газоопасные работы: вкладки по виду наряда и список.
export default async function PermitsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const u = await requireUser();
  if (!canWritePermit(u)) notFound();
  const L = u.lang;
  const asked = (await searchParams).kind ?? "";
  const kind = (PERMIT_READY as readonly string[]).includes(asked) ? (asked as PermitKind) : undefined;
  const all = await listPermits(u);
  const list = kind ? all.filter((p) => p.kind === kind) : all;
  const tabs: [string, string, number][] = [
    ["", t(L, "permAll"), all.length],
    ...PERMIT_READY.map((k): [string, string, number] => [k, tk(L, "perm", k), all.filter((p) => p.kind === k).length]),
  ];
  const newHref = kind ? `/permits/new?kind=${kind}` : "/permits/new";

  return (
    <>
      <PageHeader title={t(L, "permTitle")} hint={t(L, "permSub")}>
        <Link href={newHref} className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "permNew")}</Link>
      </PageHeader>
      {PERMIT_READY.length > 1 && <div className="tabs" role="tablist">
        {tabs.map(([v, label, n]) => (
          <Link key={v || "all"} href={v ? `/permits?kind=${v}` : "/permits"} className={(kind ?? "") === v ? "on" : ""} aria-current={(kind ?? "") === v ? "page" : undefined}>
            {label}
            <span className="count">{n}</span>
          </Link>
        ))}
      </div>}
      {list.length === 0 ? (
        <Empty icon={FileCheck2} title={t(L, "permNone")} text={t(L, "permNoneText")} href={newHref} action={t(L, "permNew")} />
      ) : (
        <section className="card">
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(L, "permNumber")}</th>
                  <th>{t(L, "permKind")}</th>
                  <th>{t(L, "permOrg")}</th>
                  <th>{t(L, "permWork")}</th>
                  <th>{t(L, "status")}</th>
                  <th>{t(L, "date")}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id}>
                    <td><Link href={`/permits/${p.id}`}>{p.number}</Link></td>
                    <td>{tk(L, "perm", p.kind)}</td>
                    <td>{p.orgName}</td>
                    <td className="clip">{(p.data.place ?? "").slice(0, 90)}</td>
                    <td><span className={`pill dot ${TONE[p.status]}`}>{tk(L, "permSt", p.status)}</span></td>
                    <td>{fmtDate(p.createdAt.slice(0, 10))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
