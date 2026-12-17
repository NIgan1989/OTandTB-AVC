import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { deletePpeAction, recountPpeAction, updatePpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CardHead, PageHeader } from "@/components/ui";
import { t } from "@/lib/i18n";
import { loadPpe } from "../../shared";

/** Правка позиции склада отдельным экраном: название и минимум, пересчёт остатка, удаление. */
export default async function EditPpePage({ params }: { params: Promise<{ id: string }> }) {
  const { L, ppe } = await loadPpe();
  const id = Number((await params).id);
  const p = ppe.find((x) => x.id === id);
  if (!p) notFound();
  const back = `/ppe/${p.id}`;
  return (
    <div className="form-wrap">
      <Link href={back} className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{p.name}</Link>
      <PageHeader title={t(L, "ppeEdit")} sub={`${p.name} · ${t(L, "ppeLeft").toLowerCase()}: ${p.stock} ${p.unit}`} />
      <ActionForm action={updatePpeAction}>
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="back" value={back} />
        <section className="card">
          <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="name" required maxLength={200} defaultValue={p.name} /></label>
          <div className="grid2">
            <label className="field"><span>{t(L, "ppeUnit")}</span><input type="text" name="unit" maxLength={20} defaultValue={p.unit} /></label>
            <label className="field"><span>{t(L, "ppeMin")}</span><input type="number" name="minQty" min={0} defaultValue={p.minQty} inputMode="numeric" /></label>
          </div>
        </section>
        <div className="form-actions">
          <Link href={back} className="btn ghost">{t(L, "cancel")}</Link>
          <button className="btn submit">{t(L, "save")}</button>
        </div>
      </ActionForm>

      <section className="card mt">
        <CardHead title={t(L, "ppeRecount")} />
        <p className="hint" style={{ marginTop: -6 }}>{t(L, "ppeRecountHint")}</p>
        <ActionForm action={recountPpeAction}>
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="back" value={back} />
          <div className="grid2">
            <label className="field"><span>{t(L, "ppeActual")}, {p.unit}</span><input type="number" name="actual" min={0} required inputMode="numeric" placeholder={String(p.stock)} /></label>
            <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
          </div>
          <button className="btn ghost">{t(L, "save")}</button>
        </ActionForm>
      </section>

      <section className="card">
        <details className="danger-zone">
          <summary><Trash2 size={16} aria-hidden />{t(L, "ppeDelete")}</summary>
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
  );
}
