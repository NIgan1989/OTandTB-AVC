import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import { deletePpeAction, updatePpeAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui";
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
      <PageHeader title={t(L, "ppeEdit")} sub={p.name} />
      {/* Одна карточка: данные позиции, пересчёт остатка, кнопки и удаление (как в Shopify/Midday). */}
      <section className="card edit-card">
        <ActionForm action={updatePpeAction}>
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="back" value={back} />
          <div className="fields-row ppe-row">
            <label className="field"><span>{t(L, "ppeItem")}</span><input type="text" name="name" required maxLength={200} defaultValue={p.name} /></label>
            <label className="field"><span>{t(L, "ppeUnit")}</span><input type="text" name="unit" maxLength={20} defaultValue={p.unit} /></label>
            <label className="field"><span>{t(L, "ppeMin")}</span><input type="number" name="minQty" min={0} defaultValue={p.minQty} inputMode="numeric" /></label>
          </div>
          <div className="form-sep row-sep">
            <h2>{t(L, "ppeRecount")}</h2>
            <span className="pill">{t(L, "ppeLeft")}: {p.stock} {p.unit}</span>
          </div>
          <div className="fields-row recount-row">
            <label className="field"><span>{t(L, "ppeActual")}, {p.unit}</span><input type="number" name="actual" min={0} inputMode="numeric" placeholder={String(p.stock)} /></label>
            <label className="field"><span>{t(L, "note")}</span><input type="text" name="note" maxLength={300} /></label>
          </div>
          <p className="hint">{t(L, "ppeRecountHint")}</p>
          <div className="form-actions">
            <Link href={back} className="btn ghost">{t(L, "cancel")}</Link>
            <button className="btn submit">{t(L, "save")}</button>
          </div>
        </ActionForm>

        <details className="danger-zone flat card-foot">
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
