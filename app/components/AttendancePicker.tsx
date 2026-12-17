"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { Check, History, Search } from "lucide-react";
import { saveAttendanceAction } from "@/app/actions";
import { t, type Lang } from "@/lib/i18n";
import { PAGE_SIZE } from "@/lib/paging";

interface W { id: number; name: string; position: string }

/**
 * Выбор вышедших на работу из базы сотрудников: поиск, вкладки «все / вышли / не отмечены»,
 * «выбрать всех», «как в прошлый раз», список по 10 строк и закреплённая снизу кнопка сохранения.
 */
export function AttendancePicker({
  orgId, day, workers, initial, prefilled = false, prev, prevLabel, lang: L,
}: {
  orgId: number;
  day: string;
  workers: W[];
  initial: number[];
  /** Выбор заполнен по прошлому дню и ещё не сохранён. */
  prefilled?: boolean;
  prev: number[];
  prevLabel: string;
  lang: Lang;
}) {
  const [sel, setSel] = useState(() => new Set(initial));
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "on" | "off">("all");
  const [page, setPage] = useState(1);
  const [state, dispatch, pending] = useActionState(saveAttendanceAction, null);
  const [savedSig, setSavedSig] = useState(() => (prefilled ? "-" : [...initial].sort().join(",")));
  const sig = [...sel].sort().join(",");
  const dirty = sig !== savedSig;
  const submitted = useRef("");
  useEffect(() => {
    if (state?.ok) setSavedSig(submitted.current);
  }, [state]);

  const ql = query.trim().toLowerCase();
  const found = useMemo(
    () => workers.filter((w) => !ql || `${w.name} ${w.position}`.toLowerCase().includes(ql)),
    [workers, ql]
  );
  const list = found.filter((w) => (tab === "on" ? sel.has(w.id) : tab === "off" ? !sel.has(w.id) : true));
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const p = Math.min(page, pages);
  const shown = list.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE);
  const allFound = found.length > 0 && found.every((w) => sel.has(w.id));
  const prevValid = prev.filter((id) => workers.some((w) => w.id === id));

  const toggle = (id: number) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const setAll = (on: boolean) => setSel((s) => {
    const n = new Set(s);
    for (const w of found) if (on) n.add(w.id); else n.delete(w.id);
    return n;
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const fd = new FormData();
        fd.set("orgId", String(orgId));
        fd.set("day", day);
        for (const id of sel) fd.append("w", String(id));
        submitted.current = sig;
        startTransition(() => dispatch(fd));
      }}
    >
      {prefilled && dirty && (
        <p className="msg prefill-note" role="status">
          <History size={16} aria-hidden /> {t(L, "calPrefilled").replace("{d}", prevLabel)}
        </p>
      )}
      <section className="card flush picker">
        <div className="picker-top">
          <label className="search">
            <Search size={18} aria-hidden />
            <input type="search" enterKeyHint="search" value={query} placeholder={t(L, "wkSearch")}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
          </label>
          <div className="tabs picker-tabs" role="tablist">
            {([["all", t(L, "all"), found.length], ["on", t(L, "calTabOn"), found.filter((w) => sel.has(w.id)).length], ["off", t(L, "calTabOff"), found.filter((w) => !sel.has(w.id)).length]] as const).map(([k, label, n]) => (
              <a key={k} href="#" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""}
                onClick={(e) => { e.preventDefault(); setTab(k); setPage(1); }}>
                {label}<span className="count">{n}</span>
              </a>
            ))}
          </div>
          <div className="row picker-acts">
            <button type="button" className="btn ghost small" onClick={() => setAll(!allFound)} disabled={found.length === 0}>
              <Check size={16} aria-hidden />{allFound ? t(L, "calClearAll") : t(L, "calSelectAll")}
            </button>
            {prevValid.length > 0 && (
              <button type="button" className="btn ghost small" onClick={() => setSel(new Set(prevValid))}>
                <History size={16} aria-hidden />{t(L, "calLikePrev")} {prevLabel} · {prevValid.length}
              </button>
            )}
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="muted picker-empty">{t(L, "itemsNoneFilter")}</p>
        ) : (
          <ul className="picker-list">
            {shown.map((w) => {
              const on = sel.has(w.id);
              return (
                <li key={w.id}>
                  <label className={`pick ${on ? "on" : ""}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle(w.id)} />
                    <span className="box" aria-hidden><Check size={16} strokeWidth={3} /></span>
                    <span className="who"><b>{w.name}</b>{w.position && <small>{w.position}</small>}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        {pages > 1 && (
          <nav className="pager">
            <span className="muted small">{t(L, "pgTotal")}: {list.length}</span>
            <div className="row">
              <button type="button" className="btn ghost small" disabled={p <= 1} onClick={() => setPage(p - 1)}>← {t(L, "pgPrev")}</button>
              <span className="pager-n">{p} {t(L, "pgOf")} {pages}</span>
              <button type="button" className="btn ghost small" disabled={p >= pages} onClick={() => setPage(p + 1)}>{t(L, "pgNext")} →</button>
            </div>
          </nav>
        )}
      </section>

      <div className="savebar sticky">
        <div className="savebar-n">
          <b>{sel.size}</b> <span>{t(L, "calOf")} {workers.length}</span>
          <small>{state?.ok && !dirty ? state.ok : dirty ? t(L, "calUnsaved") : t(L, "calCameToWork")}</small>
        </div>
        {state?.ok && !dirty ? (
          <Link className="btn ghost" href={`/calendar?d=${day}`}>{t(L, "calOpenCalendar")}</Link>
        ) : (
          <button className="btn" disabled={pending}>{pending ? <span className="spin" aria-hidden /> : <Check size={18} aria-hidden />}{t(L, "save")}</button>
        )}
      </div>
      {state?.error && <p className="msg err" role="alert">{state.error}</p>}
    </form>
  );
}
