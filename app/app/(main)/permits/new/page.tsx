import Link from "next/link";
import { notFound } from "next/navigation";
import { FileClock } from "lucide-react";
import { createPermitAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { SignaturePad } from "@/components/SignaturePad";
import { Empty, PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getPermit, listOrgs, listPeopleNames, listPermits } from "@/lib/data";
import { t, tk } from "@/lib/i18n";
import { REPAIR_EXTRA_DEFAULT, REPAIR_MEASURES } from "@/lib/permitTemplate";
import { canWritePermit, canWritePermitFor, PERMIT_READY, type PermitKind } from "@/lib/rules";
import { FileDrop } from "@/components/FileDrop";

// Открытие наряда-допуска по шаблону компании. Участники вводятся один раз и подставляются во все пункты бланка.
export default async function NewPermitPage({ searchParams }: { searchParams: Promise<{ kind?: string; from?: string }> }) {
  const u = await requireUser();
  if (!canWritePermit(u)) notFound();
  const L = u.lang;
  const sp = await searchParams;
  const kind: PermitKind = (PERMIT_READY as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as PermitKind) : PERMIT_READY[0];
  const kindPicker = PERMIT_READY.length < 2 ? null : (
    <section className="card">
      <div className="field" style={{ margin: 0 }}>
        <span>{t(L, "permKind")}</span>
        <div className="pills">
          {PERMIT_READY.map((k) => (
            <Link key={k} href={`/permits/new?kind=${k}`} className={`pill ${k === kind ? "on" : ""}`}>{tk(L, "perm", k)}</Link>
          ))}
        </div>
      </div>
    </section>
  );

  if (!PERMIT_READY.includes(kind)) {
    return (
      <div className="form-wrap">
        <p className="back"><Link href="/permits">{t(L, "permTitle")}</Link></p>
        <PageHeader title={t(L, "permNew")} sub={tk(L, "perm", kind)} />
        {kindPicker}
        <Empty icon={FileClock} title={tk(L, "perm", kind)} text={t(L, "permGasPending")} />
      </div>
    );
  }

  const orgs = (await listOrgs()).filter((o) => o.active && canWritePermitFor(u, o));
  if (orgs.length === 0) notFound();
  const earlier = (await listPermits(u)).filter((p) => p.kind === kind).slice(0, 30);
  const src = sp.from ? await getPermit(u, Number(sp.from)) : null;
  const people = await listPeopleNames();
  const d = src?.data ?? {};
  const sig = { hint: t(L, "signHere"), clear: t(L, "clear"), useSaved: t(L, "useSaved") };
  const fio = (name: string, value: string, required = true) => (
    <label className="field">
      <span>{t(L, "permFio")}</span>
      <input type="text" name={name} list="permit-people" required={required} maxLength={200} defaultValue={value} />
    </label>
  );

  return (
    <div className="form-wrap">
      <p className="back"><Link href="/permits">{t(L, "permTitle")}</Link></p>
      <PageHeader title={t(L, "permNew")} sub={tk(L, "perm", kind)} />
      {kindPicker}

      {earlier.length > 0 && (
        <section className="card">
          <form method="get" className="row">
            <input type="hidden" name="kind" value={kind} />
            <select name="from" defaultValue={src?.id ?? ""} style={{ flex: 1, minWidth: 200 }} aria-label={t(L, "permCopy")}>
              <option value="">{t(L, "permCopy")}…</option>
              {earlier.map((p) => (
                <option key={p.id} value={p.id}>{p.number} · {(p.data.place ?? "").slice(0, 60)}</option>
              ))}
            </select>
            <button className="btn ghost">{t(L, "permCopy")}</button>
          </form>
          <p className="hint">{t(L, "permCopyHint")}</p>
        </section>
      )}

      <datalist id="permit-people">
        {people.map((p) => <option key={p.name} value={p.name}>{p.position}</option>)}
      </datalist>

      <ActionForm action={createPermitAction}>
        <input type="hidden" name="kind" value={kind} />

        <section className="card">
          <h2>{t(L, "permPeople")}</h2>
          <p className="hint">{t(L, "permPeopleHint")}</p>
          <label className="field">
            <span>{t(L, "permOrg")}</span>
            <select name="orgId" required defaultValue={src?.orgId ?? (orgs.some((o) => o.id === u.orgId) ? u.orgId : "")}>
              <option value="" disabled></option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </label>
          <h3 className="section-title">1. {t(L, "permProducer")}</h3>
          <div className="grid2">
            {fio("producerName", src?.producerName ?? "")}
            <label className="field">
              <span>{t(L, "permProducerInfo")}</span>
              <input type="text" name="producerInfo" maxLength={400} defaultValue={src?.producerInfo ?? ""} />
            </label>
          </div>
          <h3 className="section-title">3. {t(L, "permAdmitter")}</h3>
          <div className="grid2">
            {fio("admitterName", src?.admitterName ?? "")}
            <label className="field">
              <span>{t(L, "permPosition")}</span>
              <input type="text" name="admitterPosition" maxLength={200} defaultValue={src?.admitterPosition ?? ""} />
            </label>
          </div>
          <h3 className="section-title">4. {t(L, "permManager")}</h3>
          <div className="grid2">
            {fio("managerName", src?.managerName ?? "")}
            <label className="field">
              <span>{t(L, "permPosition")}</span>
              <input type="text" name="managerPosition" maxLength={200} defaultValue={src?.managerPosition ?? ""} />
            </label>
          </div>
          <h3 className="section-title">6. {t(L, "permIssuer")}</h3>
          <div className="grid2">
            {fio("issuerName", u.name)}
            <label className="field">
              <span>{t(L, "permPosition")}</span>
              <input type="text" name="issuerPosition" maxLength={200} defaultValue={u.position} />
            </label>
          </div>
        </section>

        <section className="card">
          <h2>{t(L, "permWork")}</h2>
          <label className="field">
            <span>2. Допускается к выполнению</span>
            <textarea name="place" rows={3} required maxLength={6000} defaultValue={d.place ?? ""}
              placeholder="Место работы, наименование оборудования, краткое содержание объема работ" />
          </label>
          <h3 className="section-title">5. Мероприятия для обеспечения безопасности работ</h3>
          {REPAIR_MEASURES.map((m) => (
            <label key={m.key} className="field">
              <span>{m.no}. {m.label.replace(/:$/, "")}</span>
              <textarea name={m.key} rows={m.key === "extra" ? 8 : 2} maxLength={6000} placeholder={m.cap.replace(/^\(|\)$/g, "")}
                defaultValue={d[m.key] ?? (m.key === "extra" ? REPAIR_EXTRA_DEFAULT : "")} />
            </label>
          ))}
        </section>

        <section className="card">
          <h2>{t(L, "permScheme")}</h2>
          <p className="hint">{t(L, "permSchemeHint")}</p>
          <FileDrop name="scheme" accept="image/jpeg,image/png,image/webp,application/pdf" label={t(L, "filePick")} hint={t(L, "fileDrag")} />
        </section>

        <section className="card">
          <h2>6. {t(L, "permIssuerSign")}</h2>
          <SignaturePad saved={u.signature} labels={sig} />
          <button className="btn wide mt">{t(L, "permCreate")}</button>
        </section>
      </ActionForm>
    </div>
  );
}
