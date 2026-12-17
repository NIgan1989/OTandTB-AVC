import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Boxes, Handshake, History, PackageMinus, PackagePlus, UserCheck } from "lucide-react";
import { deletePpeAction, recountPpeAction, updatePpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, Empty, PageHeader, Pager, pagerLabels, Stat } from "@/components/ui";
import { listPpeMoves } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { loadPpe, moveSign, moveText, moveTone, pageOf } from "../shared";

/** Карточка позиции склада СИЗ: показатели, движение, правка, пересчёт и удаление. */
export default async function PpeItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { L, ppe, many } = await loadPpe();
  const id = Number((await params).id);
  const p = ppe.find((x) => x.id === id);
  if (!p) notFound();
  const moves = await listPpeMoves([p], [], p.id);
  const { page, pages, from, to } = pageOf((await searchParams).p, moves.length);
  const href = (n: number) => urlWith(`/ppe/${p.id}`, { p: n });

  return (
    <>
      <Link href="/ppe" className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "ppeTitle")}</Link>
      <PageHeader title={p.name} sub={[many && p.orgName, `${t(L, "ppeUnit")} ${p.unit}`, `${t(L, "ppeMin").toLowerCase()}: ${p.minQty}`].filter(Boolean).join(" · ")}>
        {p.stock > 0 && <Link href={`/ppe/lend?ppe=${p.id}`} className="btn ghost small"><Handshake size={16} aria-hidden />{t(L, "ppeTabLend")}</Link>}
        {p.stock > 0 && <Link href={`/ppe/writeoff?ppe=${p.id}`} className="btn ghost small"><PackageMinus size={16} aria-hidden />{t(L, "ppeTabWriteoff")}</Link>}
        <Link href={`/ppe/receive?ppe=${p.id}`} className="btn ghost small"><PackagePlus size={16} aria-hidden />{t(L, "ppeTabReceive")}</Link>
        {p.stock > 0 && <Link href={`/ppe/issue?ppe=${p.id}`} className="btn small"><UserCheck size={16} aria-hidden />{t(L, "ppeIssueShort")}</Link>}
      </PageHeader>

      <div className="stats tight">
        <Stat icon={Boxes} label={t(L, "ppeLeft")} value={p.stock} tone={p.low ? "red" : "green"} />
        <Stat icon={UserCheck} label={t(L, "ppeGiven")} value={p.issued} tone="blue" />
        <Stat icon={Handshake} label={t(L, "ppeAtSubs")} value={p.lent} tone="orange" href={p.lent ? "/ppe/lend" : undefined} />
        <Stat icon={PackageMinus} label={t(L, "ppeWrittenOffCol")} value={p.writtenOff} href={p.writtenOff ? "/ppe/writeoff" : undefined} />
      </div>

      <div className="ppe-issue">
        <section className="card">
          <CardHead title={<>{t(L, "ppeHistory")} <span className="count">{moves.length}</span></>} />
          {moves.length === 0 ? (
            <Empty icon={History} title={t(L, "empty")} compact />
          ) : (
            <ul className="move-list">
              {moves.slice(from, to).map((m) => (
                <li key={m.id}>
                  <span className={`pill ${moveTone[m.kind]}`}>{tk(L, "mk", m.kind)}</span>
                  <div className="ml-body">
                    <span>{moveText(L, m) || "—"}</span>
                    <span className="small muted">{fmtDate(m.createdAt)} · {m.issuedBy}</span>
                  </div>
                  <b className={`ml-qty ${moveSign(m) === "+" ? "plus" : ""}`}>{moveSign(m)}{m.qty}</b>
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} href={href} total={moves.length} labels={pagerLabels(L)} />
        </section>

        <div>
          <section className="card">
            <details>
              <summary>{t(L, "ppeEdit")}</summary>
              <ActionForm action={updatePpeAction}>
                <input type="hidden" name="id" value={p.id} />
                <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="name" required maxLength={200} defaultValue={p.name} /></label>
                <div className="grid2">
                  <label className="field"><span>{t(L, "ppeUnit")}</span><input type="text" name="unit" maxLength={20} defaultValue={p.unit} /></label>
                  <label className="field"><span>{t(L, "ppeMin")}</span><input type="number" name="minQty" min={0} defaultValue={p.minQty} inputMode="numeric" /></label>
                </div>
                <button className="btn">{t(L, "save")}</button>
              </ActionForm>
            </details>
          </section>
          <section className="card">
            <details>
              <summary>{t(L, "ppeRecount")}</summary>
              <p className="hint">{t(L, "ppeRecountHint")}</p>
              <ActionForm action={recountPpeAction}>
                <input type="hidden" name="id" value={p.id} />
                <div className="grid2">
                  <label className="field"><span>{t(L, "ppeActual")}, {p.unit}</span><input type="number" name="actual" min={0} required inputMode="numeric" placeholder={String(p.stock)} /></label>
                  <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
                </div>
                <button className="btn">{t(L, "save")}</button>
              </ActionForm>
            </details>
          </section>
          <section className="card">
            <details className="danger-zone">
              <summary>{t(L, "ppeDelete")}</summary>
              <p className="hint">
                {t(L, "ppeDeleteHint")} {p.lent > 0 ? t(L, "ppeLentOut") : p.stock > 0 ? `${t(L, "ppeDeleteStock")}: ${p.stock} ${p.unit}.` : ""}
              </p>
              {p.lent === 0 && (
                <ActionForm action={deletePpeAction}>
                  <input type="hidden" name="id" value={p.id} />
                  {p.stock > 0 && <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>}
                  <button className="btn danger">{t(L, "ppeDeleteConfirm")}</button>
                </ActionForm>
              )}
            </details>
          </section>
        </div>
      </div>
    </>
  );
}
