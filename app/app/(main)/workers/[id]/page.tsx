import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft, ChevronRight, ClipboardList, FilePlus2, FileText, HardHat, HeartPulse, History, Pencil, Phone, Plus, Printer, ShieldCheck, UserCheck,
} from "lucide-react";
import { removeCertAction } from "@/app/actions";
import { Empty, Pager, pagerLabels, SubTabs } from "@/components/ui";
import { CertPill, nameOf } from "@/components/Workers";
import { QuickActions, initials, type QuickAction } from "@/components/QuickActions";
import { SavedToast } from "@/components/SavedToast";
import { requireUser } from "@/lib/auth";
import { getWorker, listCertTypes, listKorgau, listProfessions, listWorkerPpe } from "@/lib/data";
import { sectionAllowed } from "@/lib/access";
import { KG_TYPES } from "@/lib/korgau";
import { certSoonDays, todayKz } from "@/lib/db";
import { fmtDate, t } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { certState, lendState } from "@/lib/rules";

const TABS = ["docs", "ppe", "korgau", "history"] as const;
type Tab = (typeof TABS)[number];

/**
 * Карточка сотрудника. Сверху шапка: инициалы, ФИО, должность, состояние документов, главные данные
 * и ряд кнопок (изменить, внести документ, выдать СИЗ, карта «Қорғау», позвонить).
 * Ниже вкладки по 10 строк. Правка данных, увольнение и удаление вынесены на отдельный экран «Изменить».
 */
export default async function WorkerPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; p?: string; saved?: string }>;
}) {
  const u = await requireUser();
  const w = await getWorker(u, Number((await params).id));
  if (!w) notFound();
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "docs";
  const L = u.lang;
  const today = todayKz();
  const soonDays = await certSoonDays();
  const types = await listCertTypes(true);
  const profs = await listProfessions();
  const tName = (id: number) => nameOf(L, types.find((x) => x.id === id) ?? { nameRu: "", nameKk: "" });
  const required = [...w.states].sort((a, b) => types.findIndex((x) => x.id === a[0]) - types.findIndex((x) => x.id === b[0]));
  const problems = required.filter(([, s]) => s !== "OK").length;
  const cards = await listKorgau(w.id);
  const ppe = await listWorkerPpe(w);
  const ppeOpen = await sectionAllowed(u, "ppe");
  const latest = (typeId: number) => w.certs.find((c) => c.typeId === typeId);
  const base = `/workers/${w.id}`;
  const tabHref = (k: Tab, p?: number) => urlWith(base, { tab: k === "docs" ? undefined : k, p });
  const scan = (c: { fileId: string | null }) =>
    c.fileId ? (
      <a className="icon-btn sm" href={`/files/${c.fileId}`} target="_blank" rel="noreferrer" title={t(L, "wkScan")}>
        <FileText size={17} aria-hidden /><span className="sr-only">{t(L, "wkScan")}</span>
      </a>
    ) : null;
  // В базе номер часто уже начинается с «№».
  const num = (n: string) => (n ? (/^№/.test(n.trim()) ? n.trim() : `№ ${n.trim()}`) : "");
  const bad = w.state === "EXPIRED" || w.state === "MISSING";
  const tone = !w.active ? "grey" : bad ? "red" : w.state === "SOON" ? "orange" : "green";

  const actions: QuickAction[] = [
    { href: `${base}/edit`, label: t(L, "edit"), icon: Pencil },
    ...(w.active ? [{ href: `${base}/doc`, label: t(L, "wkDocShort"), icon: FilePlus2, primary: problems > 0 }] : []),
    ...(ppeOpen && w.active ? [{ href: `/ppe/issue?worker=${w.id}`, label: t(L, "ppeTitle"), icon: HardHat }] : []),
    { href: `${base}/korgau/new`, label: "Қорғау", icon: ClipboardList },
    ...(w.phone ? [{ href: `tel:${w.phone.replace(/[^\d+]/g, "")}`, label: t(L, "wkCall"), icon: Phone }] : []),
  ];
  const profNames = w.professionIds.map((id) => profs.find((p) => p.id === id)).filter(Boolean).map((p) => nameOf(L, p!));
  const facts: [string, React.ReactNode][] = [
    [t(L, "wkIin"), w.iin],
    [t(L, "wkPhone"), w.phone ? <a className="link" href={`tel:${w.phone.replace(/[^\d+]/g, "")}`}>{w.phone}</a> : ""],
    [t(L, "wkProfessions"), profNames.join(", ")],
    [t(L, "note"), w.note],
  ];
  // Пустые поля не показываем: их можно заполнить кнопкой «Изменить».
  const shownFacts = facts.filter(([, v]) => v);

  const list = tab === "ppe" ? ppe.length : tab === "korgau" ? cards.length : tab === "history" ? w.certs.length : 0;
  const { page, pages, from, to } = pageOf(sp.p, list);

  return (
    <>
      {sp.saved && <SavedToast text={t(L, sp.saved === "doc" ? "wkDocAdded" : "saved")} />}
      <Link href="/workers" className="link back-m" style={{ marginBottom: 10 }}><ArrowLeft size={15} aria-hidden />{t(L, "navWorkers")}</Link>

      <section className={`card wk-hero ${bad && w.active ? "alert" : ""}`}>
        <div className="wk-hero-top">
          <span className={`avatar xl ${tone}`} aria-hidden>{initials(w.fullName)}</span>
          <div className="wk-hero-text">
            <h1>{w.fullName}</h1>
            <p className="wk-hero-sub">{[w.position, w.orgName].filter(Boolean).join(" · ")}</p>
            <div className="wk-hero-pills">
              {w.active ? <CertPill state={w.state} lang={L} /> : <span className="pill red">{t(L, "wkInactive")}</span>}
              {w.paramedic && <span className={`pill ${w.paramedicOk ? "blue" : "red"}`}><HeartPulse size={13} aria-hidden />{t(L, "profParamedic")}</span>}
            </div>
          </div>
        </div>
        {shownFacts.length > 0 && <dl className="wk-facts">
          {shownFacts.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>}
        <QuickActions items={actions} label={t(L, "wkActions")} />
      </section>

      <SubTabs
        label={t(L, "wkActions")}
        active={tab}
        tabs={[
          { key: "docs", href: tabHref("docs"), label: t(L, "wkDocsTitle"), icon: ShieldCheck, count: problems || undefined, warn: true },
          { key: "ppe", href: tabHref("ppe"), label: t(L, "ppeTitle"), icon: HardHat, count: ppe.length },
          { key: "korgau", href: tabHref("korgau"), label: "Қорғау", icon: ClipboardList, count: cards.length },
          { key: "history", href: tabHref("history"), label: t(L, "wkHistoryShort"), icon: History, count: w.certs.length },
        ]}
      />

      {tab === "docs" && (
        <section className="card flush">
          <div className="card-head pad">
            <div>
              <h2>{t(L, "wkRequired")}</h2>
              {required.length > 0 && (
                <p className={`small ${problems ? "miss" : "muted"}`} style={{ margin: "2px 0 0" }}>
                  {problems ? t(L, "wkNeedsN").replace("{n}", String(problems)) : t(L, "wkAllOk")}
                </p>
              )}
            </div>
            {w.active && <Link href={`${base}/doc`} className="btn small phone-hide"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "wkAddDoc")}</Link>}
          </div>
          {required.length === 0 ? (
            <Empty icon={ShieldCheck} title={t(L, "wkNoneRequired")} compact />
          ) : (
            <ul className="wk-docs">
              {required.map(([typeId, s]) => {
                const c = latest(typeId);
                return (
                  <li key={typeId} className={s === "EXPIRED" || s === "MISSING" ? "bad" : s === "SOON" ? "soon" : ""}>
                    <div className="wd-main">
                      <b>{tName(typeId)}</b>
                      <span className="small muted">
                        {c
                          ? [c.number && num(c.number), `${t(L, "wkUntil").toLowerCase()} ${c.validUntil ? fmtDate(c.validUntil) : t(L, "wkNoLimit")}`].filter(Boolean).join(" · ")
                          : t(L, "cs_MISSING")}
                      </span>
                      {s !== "MISSING" && <span className="wd-pill"><CertPill state={s} lang={L} /></span>}
                    </div>
                    <div className="wd-side">
                      {c && scan(c)}
                      {w.active && (
                        <Link href={`${base}/doc?type=${typeId}`} className={`btn small ${s === "OK" ? "ghost" : ""}`} title={t(L, "wkRenew")}>
                          {s === "MISSING" ? <Plus size={16} aria-hidden /> : null}
                          {t(L, s === "MISSING" ? "add" : "wkRenew")}
                        </Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {tab === "ppe" && (
        <section className="card flush">
          <div className="card-head pad">
            <h2>{t(L, "wkPpe")}</h2>
            {ppeOpen && w.active && <Link href={`/ppe/issue?worker=${w.id}`} className="btn small"><UserCheck size={16} aria-hidden />{t(L, "wkPpeIssue")}</Link>}
          </div>
          {ppe.length === 0 ? (
            <Empty icon={HardHat} title={t(L, "wkPpeNone")} compact />
          ) : (
            <ul className="stock-list pad">
              {ppe.slice(from, to).map((m) => (
                <li key={m.id}>
                  <div className="sl-name">
                    <b>{m.ppeName}</b>
                    <span className="small muted">{fmtDate(m.createdAt)} · {t(L, "ppeIssuedBy")}: {m.issuedBy}</span>
                  </div>
                  <div className="sl-qty">
                    <b>{m.qty}</b> {m.unit}
                    {m.kind === "LEND" && (() => {
                      const st = lendState(m, today);
                      return <div><span className={`pill ${st === "RETURNED" ? "green" : st === "OVERDUE" ? "red" : "orange"}`}>{t(L, "mk_LEND")} · {t(L, `lst_${st}`)}</span></div>;
                    })()}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.signature && <img className="sigimg phone-hide" src={m.signature} alt={t(L, "signature")} style={{ marginTop: 0, maxWidth: 90 }} />}
                  {ppeOpen && (
                    <Link href={`/ppe/move/${m.id}`} className="icon-btn sm" title={t(L, "ppeMoveOpen")} aria-label={t(L, "ppeMoveOpen")}><Pencil size={16} aria-hidden /></Link>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} total={list} labels={pagerLabels(L)} href={(n) => tabHref("ppe", n)} />
        </section>
      )}

      {tab === "korgau" && (
        <section className="card flush">
          <div className="card-head pad">
            <h2>{t(L, "kgTitle")}</h2>
            <div className="row">
              <Link href={`${base}/korgau/blank`} className="btn ghost small"><Printer size={16} aria-hidden />{t(L, "kgBlank")}</Link>
              <Link href={`${base}/korgau/new`} className="btn small"><Plus size={16} strokeWidth={2.4} aria-hidden />{t(L, "kgNew")}</Link>
            </div>
          </div>
          {cards.length === 0 ? (
            <Empty icon={ClipboardList} title={t(L, "kgNone")} compact />
          ) : (
            <ul className="list">
              {cards.slice(from, to).map((k) => (
                <li key={k.id}>
                  <Link href={`${base}/korgau/${k.id}`} className="item wk-link">
                    <div>
                      <b>{fmtDate(k.observedAt.slice(0, 10))}</b>
                      {k.types.length > 0 && <> · {k.types.map((i) => KG_TYPES[i]).join(", ")}</>}
                      <div className="small muted">
                        {[k.place, k.description.slice(0, 120)].filter(Boolean).join(" · ")}
                        {k.scanId && <> · {t(L, "kgOpenScan")}</>}
                        {k.ebdNumber && <> · ЭБД {k.ebdNumber}</>}
                      </div>
                    </div>
                    <ChevronRight size={18} className="muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} total={list} labels={pagerLabels(L)} href={(n) => tabHref("korgau", n)} />
        </section>
      )}

      {tab === "history" && (
        <section className="card flush">
          <div className="card-head pad"><h2>{t(L, "wkHistory")}</h2></div>
          {w.certs.length === 0 ? (
            <Empty icon={History} title={t(L, "empty")} compact />
          ) : (
            <ul className="wk-docs">
              {w.certs.slice(from, to).map((c) => (
                <li key={c.id}>
                  <div className="wd-main">
                    <b>{tName(c.typeId)}</b>
                    <span className="small muted">
                      {[c.number && num(c.number), c.issuedOn && `${t(L, "wkIssued").toLowerCase()} ${fmtDate(c.issuedOn)}`].filter(Boolean).join(" · ")}
                    </span>
                    <span className="small muted">{c.addedBy} · {fmtDate(c.createdAt)}</span>
                    <span className="wd-pill"><CertPill state={certState(c.validUntil, today, soonDays)} lang={L} label={c.validUntil ? fmtDate(c.validUntil) : t(L, "wkNoLimit")} /></span>
                  </div>
                  <div className="wd-side">
                    {scan(c)}
                    <form action={removeCertAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="btn ghost small">{t(L, "wkRemove")}</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Pager page={page} pages={pages} total={list} labels={pagerLabels(L)} href={(n) => tabHref("history", n)} />
        </section>
      )}
    </>
  );
}
