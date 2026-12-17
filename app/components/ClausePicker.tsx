"use client";

import { FileText, Plus, Search, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { searchClausesAction } from "@/app/actions";
import type { ClauseHit } from "@/lib/docClauses";
import { stems } from "@/lib/stems";

type Labels = {
  title: string;
  suggested: string;
  found: string;
  hint: string;
  nothing: string;
  search: string;
  add: string;
  remove: string;
  selected: string;
  measuresAuto: string;
  more: string;
};

/** Подсветка слов запроса в тексте пункта (по тем же основам слов, что и подбор). */
function Marked({ text, query }: { text: string; query: string }) {
  const keys = new Set(stems(query));
  if (keys.size === 0) return <>{text}</>;
  const parts = text.split(/([A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]+)/);
  return (
    <>
      {parts.map((p, i) => {
        const w = p.toLowerCase().replace(/ё/g, "е");
        return i % 2 === 1 && w.length >= 3 && keys.has(stems(w)[0] ?? "") ? <mark key={i}>{p}</mark> : p;
      })}
    </>
  );
}

const field = (form: HTMLFormElement | null, name: string) => {
  const el = form?.elements.namedItem(name);
  return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el : null;
};

/**
 * Подбор пунктов действующих инструкций к предписанию. Пока инженер описывает нарушение,
 * подходящие пункты подтягиваются сами; можно найти пункт по слову или номеру.
 * Выбранные пункты уходят на сервер как `clause`, там сохраняются со ссылкой и текстом.
 */
export function ClausePicker({
  labels: L,
  context = "",
  initial = [],
}: {
  labels: Labels;
  /** Описание нарушения, если оно уже известно (страница сообщения о нарушении). */
  context?: string;
  initial?: ClauseHit[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ClauseHit[]>([]);
  const [search, setSearch] = useState("");
  const [desc, setDesc] = useState(context);
  const [hits, setHits] = useState<ClauseHit[]>(initial);
  const [asked, setAsked] = useState(context);
  const [pending, start] = useTransition();
  const [all, setAll] = useState(false);
  const autoMeasures = useRef("");

  // Описание нарушения и категория берутся из той же формы, если они в ней есть.
  useEffect(() => {
    const form = box.current?.closest("form") ?? null;
    const d = field(form, "description");
    const c = field(form, "categoryId");
    if (!d) return;
    const read = () => {
      const cat = c instanceof HTMLSelectElement && c.value ? c.selectedOptions[0]?.text ?? "" : "";
      // Категория помогает, только пока описания нет: иначе её общие слова перебивают суть нарушения.
      setDesc(d.value.trim() || cat);
    };
    read();
    d.addEventListener("input", read);
    c?.addEventListener("change", read);
    return () => {
      d.removeEventListener("input", read);
      c?.removeEventListener("change", read);
    };
  }, []);

  const query = search.trim() || desc.trim();
  useEffect(() => {
    if (query === asked) return;
    const id = setTimeout(() => {
      start(async () => {
        const res = query ? await searchClausesAction(query) : [];
        setHits(res);
        setAsked(query);
        setAll(false);
      });
    }, search.trim() ? 250 : 600);
    return () => clearTimeout(id);
  }, [query, asked, search]);

  // Мероприятия заполняются сами, пока инженер не написал их своими словами.
  const syncMeasures = (list: ClauseHit[]) => {
    const m = field(box.current?.closest("form") ?? null, "measures");
    if (!(m instanceof HTMLTextAreaElement)) return;
    if (m.value.trim() && m.value !== autoMeasures.current) return;
    const text = list.length ? L.measuresAuto.replace("{ref}", list.map((h) => h.ref).join(", ")) : "";
    m.value = text;
    autoMeasures.current = text;
  };

  const add = (h: ClauseHit) => {
    if (selected.some((s) => s.id === h.id || s.ref === h.ref) || selected.length >= 10) return;
    const next = [...selected, h];
    setSelected(next);
    syncMeasures(next);
  };
  const remove = (id: number) => {
    const next = selected.filter((s) => s.id !== id);
    setSelected(next);
    syncMeasures(next);
  };

  const shown = hits.filter((h) => !selected.some((s) => s.id === h.id || s.ref === h.ref));
  const caption = search.trim() ? L.found : L.suggested;

  return (
    <div className="cpick" ref={box}>
      <span className="cpick-title">{L.title}</span>
      {selected.length > 0 && (
        <div className="cpick-sel" aria-label={L.selected}>
          {selected.map((h) => (
            <div key={h.id} className="cpick-card">
              <input type="hidden" name="clause" value={h.id} />
              <div className="cpick-card-top">
                <b>{h.ref}</b>
                <button type="button" className="cpick-x" onClick={() => remove(h.id)} aria-label={`${L.remove}: ${h.ref}`}>
                  <X size={16} aria-hidden />
                </button>
              </div>
              <p>{h.text}</p>
            </div>
          ))}
        </div>
      )}

      <label className="cpick-search">
        <Search size={18} aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder={L.search}
          aria-label={L.search}
          enterKeyHint="search"
        />
      </label>

      {query ? (
        <>
          <p className="cpick-cap">
            {!search.trim() && <Sparkles size={14} aria-hidden />}
            {caption}
            {pending && <span className="cpick-spin" aria-hidden />}
          </p>
          {shown.length === 0 && !pending ? (
            <p className="hint">{L.nothing}</p>
          ) : (
            <ul className={`cpick-list ${pending ? "busy" : ""}`} aria-live="polite">
              {(all ? shown : shown.slice(0, 3)).map((h) => (
                <li key={h.id}>
                  <button type="button" className="cpick-row" onClick={() => add(h)} aria-label={`${L.add}: ${h.ref}`}>
                    <span className="vrow-ico blue" aria-hidden><FileText size={18} /></span>
                    <span className="cpick-body">
                      <b>
                        п. {h.num} <span className="muted">· {h.code || h.title}</span>
                      </b>
                      <span className="cpick-text"><Marked text={h.text} query={asked} /></span>
                      {h.code && <small>{h.title}</small>}
                    </span>
                    <span className="cpick-add" aria-hidden><Plus size={18} /></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!all && shown.length > 3 && (
            <button type="button" className="btn ghost small cpick-more" onClick={() => setAll(true)}>
              {L.more} {shown.length - 3}
            </button>
          )}
        </>
      ) : (
        <p className="hint">{L.hint}</p>
      )}
    </div>
  );
}
