import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Boxes, Handshake, History, PackageMinus, PackagePlus, Pencil, UserCheck } from "lucide-react";
import { CardHead, Empty, Pager, pagerLabels, Stat } from "@/components/ui";
import { QuickActions, type QuickAction } from "@/components/QuickActions";
import { SavedToast } from "@/components/SavedToast";
import { listPpeMoves } from "@/lib/data";
import { fmtDate, t, tk } from "@/lib/i18n";
import { urlWith } from "@/lib/paging";
import { loadPpe, MoveEdit, moveSign, moveText, moveTone, pageOf } from "../shared";

/**
 * Карточка позиции склада СИЗ: кнопки действий сразу под названием, показатели и движение по 10 строк.
 * Правка, пересчёт и удаление открываются кнопкой «Изменить» на отдельном экране.
 */
export default async function PpeItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string; saved?: string; removed?: string }> }) {
  const { L, ppe, many } = await loadPpe();
  const id = Number((await params).id);
  const p = ppe.find((x) => x.id === id);
  if (!p) notFound();
  const sp = await searchParams;
  const moves = await listPpeMoves([p], [], p.id);
  const { page, pages, from, to } = pageOf(sp.p, moves.length);
  const href = (n: number) => urlWith(`/ppe/${p.id}`, { p: n });
  const actions: QuickAction[] = [
    ...(p.stock > 0 ? [{ href: `/ppe/issue?ppe=${p.id}`, label: t(L, "ppeIssueShort"), icon: UserCheck, primary: true }] : []),
    { href: `/ppe/receive?ppe=${p.id}`, label: t(L, "ppeTabReceive"), icon: PackagePlus, primary: p.stock === 0 },
    ...(p.stock > 0 ? [{ href: `/ppe/lend?ppe=${p.id}`, label: t(L, "ppeTabLend"), icon: Handshake }] : []),
    ...(p.stock > 0 ? [{ href: `/ppe/writeoff?ppe=${p.id}`, label: t(L, "ppeTabWriteoff"), icon: PackageMinus }] : []),
    { href: `/ppe/${p.id}/edit`, label: t(L, "edit"), icon: Pencil },
  ];

  return (
    <>
      {sp.saved && <SavedToast text={t(L, sp.saved === "recount" ? "ppeRecounted" : "saved")} />}
      <Link href="/ppe" className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "ppeTitle")}</Link>
      <section className={`card wk-hero ${p.low ? "alert" : ""}`}>
        <div className="wk-hero-top">
          <span className={`avatar xl ${p.low ? "red" : "green"}`} aria-hidden><Boxes size={28} strokeWidth={1.9} /></span>
          <div className="wk-hero-text">
            <h1>{p.name}</h1>
            <p className="wk-hero-sub">{[many && p.orgName, `${t(L, "ppeUnit")} ${p.unit}`, `${t(L, "ppeMin").toLowerCase()}: ${p.minQty}`].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <QuickActions items={actions} label={t(L, "ppeTitle")} />
      </section>

      {sp.removed === "1" && <p className="msg ok" role="status">{t(L, "ppeMoveRemoved")}</p>}
      <div className="stats tight">
        <Stat icon={Boxes} label={t(L, "ppeLeft")} value={p.stock} tone={p.low ? "red" : "green"} />
        <Stat icon={UserCheck} label={t(L, "ppeGiven")} value={p.issued} tone="blue" />
        <Stat icon={Handshake} label={t(L, "ppeAtSubs")} value={p.lent} tone="orange" href={p.lent ? "/ppe/lend" : undefined} />
        <Stat icon={PackageMinus} label={t(L, "ppeWrittenOffCol")} value={p.writtenOff} href={p.writtenOff ? "/ppe/writeoff" : undefined} />
      </div>

      <div>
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
                  <span className="ml-end">
                    <b className={`ml-qty ${moveSign(m) === "+" ? "plus" : ""}`}>{moveSign(m)}{m.qty}</b>
                    <MoveEdit L={L} id={m.id} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} href={href} total={moves.length} labels={pagerLabels(L)} />
        </section>

      </div>
    </>
  );
}
