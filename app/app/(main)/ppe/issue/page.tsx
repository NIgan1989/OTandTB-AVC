import Link from "next/link";
import { PackageOpen } from "lucide-react";
import { issuePpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { CardHead, Empty, PageHeader } from "@/components/ui";
import { fmtDate, t } from "@/lib/i18n";
import { loadPpe, PpeSelect, PpeTabs } from "../shared";

/** СИЗ, вкладка «Выдать»: форма выдачи под подпись и последние выдачи рядом. */
export default async function PpeIssuePage({ searchParams }: { searchParams: Promise<{ ppe?: string }> }) {
  const { L, ppe, issues, many } = await loadPpe();
  const pre = Number((await searchParams).ppe) || undefined;
  const inStock = ppe.filter((p) => p.stock > 0);
  const recent = issues.slice(0, 6);
  return (
    <>
      <PageHeader title={t(L, "ppeTitle")} hint={t(L, "ppeSub")} />
      <PpeTabs active="issue" L={L} ppe={ppe} issues={issues.length} />
      <div className="ppe-issue">
        <section className="card">
          <h2>{t(L, "ppeIssue")}</h2>
          {inStock.length === 0 ? (
            <Empty icon={PackageOpen} title={t(L, "ppeNothing")} text={t(L, "ppeNothingText")} href="/ppe/receive" action={t(L, "ppeReceive")} compact />
          ) : (
            /* key сбрасывает поле подписи после каждой выдачи */
            <ActionForm action={issuePpeAction} key={issues.length}>
              <div className="grid2">
                <label className="field"><span>{t(L, "ppeItem")}</span><PpeSelect list={inStock} L={L} many={many} value={pre} /></label>
                <label className="field"><span>{t(L, "ppeQty")}</span><input type="number" name="qty" min={1} defaultValue={1} required /></label>
                <label className="field"><span>{t(L, "ppeRecipient")}</span><input type="text" name="recipientName" required maxLength={200} autoComplete="off" /></label>
                <label className="field"><span>{t(L, "position")}</span><input type="text" name="recipientPosition" maxLength={200} autoComplete="off" /></label>
              </div>
              <SignaturePad labels={{ hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: "" }} />
              <button className="btn wide mt submit">{t(L, "ppeIssue")}</button>
            </ActionForm>
          )}
        </section>
        <section className="card">
          <CardHead title={t(L, "ppeRecent")}>
            {issues.length > 0 && <Link href="/ppe/journal" className="link">{t(L, "showAll")} →</Link>}
          </CardHead>
          {recent.length === 0 ? (
            <p className="muted small">{t(L, "empty")}</p>
          ) : (
            <ul className="mini-list">
              {recent.map((i) => (
                <li key={i.id}>
                  <div>
                    <b>{i.recipientName}</b>
                    <div className="small muted">{i.ppeName} · {i.qty} {i.unit}</div>
                  </div>
                  <span className="small muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(i.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
