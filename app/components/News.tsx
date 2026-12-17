import Link from "next/link";
import { ArrowRight, Ellipsis, Megaphone, Newspaper, Trash2, X } from "lucide-react";
import { archiveNewsAction, readNewsAction } from "@/app/actions";
import type { News } from "@/lib/data";
import { fmtDate, t, tk, type Lang } from "@/lib/i18n";

/** Текст длиннее этого прячется под «Читать полностью». */
const LONG = 260;

/** Одна публикация в ленте «Новости»: вид, заголовок, текст, фото, автор и дата. */
export function NewsEntry({ n, lang: L, canArchive }: { n: News; lang: Lang; canArchive: boolean }) {
  const alert = n.kind === "ALERT";
  const Icon = alert ? Megaphone : Newspaper;
  return (
    <li id={`n${n.id}`} className={`news ${alert ? "alert" : ""} ${n.read ? "" : "unread"}`}>
      <span className="news-ico" aria-hidden><Icon size={20} strokeWidth={2} /></span>
      <div className="news-main">
        <div className="news-top">
          <span className={`pill ${alert ? "red" : "blue"}`}>{tk(L, "nk", n.kind)}</span>
          {!n.read && <span className="pill dot orange">{t(L, "newsFresh")}</span>}
          {alert && n.showUntil && <span className="small muted">{t(L, "newsUntilShort")} {fmtDate(n.showUntil)}</span>}
          {canArchive && (
            <details className="news-menu">
              <summary className="icon-btn" aria-label={t(L, "newsArchive")} title={t(L, "newsArchive")}><Ellipsis size={18} aria-hidden /></summary>
              <form action={archiveNewsAction} className="news-pop">
                <input type="hidden" name="id" value={n.id} />
                <button className="btn danger small"><Trash2 size={16} aria-hidden />{t(L, "newsArchive")}</button>
              </form>
            </details>
          )}
        </div>
        <h3 className="news-title">{n.title}</h3>
        {n.body && (n.body.length > LONG ? (
          <details className="news-more">
            <summary>
              <span className="news-body clamp">{n.body}</span>
              <span className="link">{t(L, "newsMore")}</span>
            </summary>
            <p className="news-body">{n.body}</p>
          </details>
        ) : (
          <p className="news-body">{n.body}</p>
        ))}
        {n.files.length > 0 && (
          <div className="gallery">
            {n.files.map((f) => (
              <a key={f.id} href={`/files/${f.id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/files/${f.id}`} alt="" loading="lazy" />
              </a>
            ))}
          </div>
        )}
        <div className="news-meta small muted">
          {n.authorName}{n.authorPosition ? `, ${n.authorPosition}` : ""} · {n.orgName} · {fmtDate(n.createdAt)}
        </div>
      </div>
    </li>
  );
}

/** Оповещения вверху главного экрана: висят, пока пользователь не закроет «×». */
export function AlertBanners({ list, lang: L }: { list: News[]; lang: Lang }) {
  if (list.length === 0) return null;
  return (
    <div className="news-alerts">
      {list.map((n) => (
        <div key={n.id} className="card news-alert" role="status">
          <span className="news-ico" aria-hidden><Megaphone size={20} strokeWidth={2} /></span>
          <Link href={`/news?id=${n.id}#n${n.id}`} className="news-alert-text">
            <b>{n.title}</b>
            {n.body && <span className="clamp2">{n.body}</span>}
            <span className="small muted">{n.authorName} · {fmtDate(n.createdAt)}</span>
          </Link>
          <form action={readNewsAction}>
            <input type="hidden" name="id" value={n.id} />
            <button className="icon-btn" aria-label={t(L, "newsDismiss")} title={t(L, "newsDismiss")}><X size={18} aria-hidden /></button>
          </form>
        </div>
      ))}
    </div>
  );
}

/** Карточка «Новости» на главном экране: до трёх непрочитанных новостей и ссылка на ленту. */
export function NewsDigest({ list, total, lang: L }: { list: News[]; total: number; lang: Lang }) {
  if (list.length === 0) return null;
  return (
    <section className="card news-digest">
      <div className="card-head">
        <h2><Newspaper size={18} aria-hidden /> {t(L, "navNews")} <span className="count on">{total}</span></h2>
        <Link href="/news" className="link">{t(L, "newsAllLink")} <ArrowRight size={14} aria-hidden /></Link>
      </div>
      <ul className="news-rows">
        {list.map((n) => (
          <li key={n.id}>
            <Link href={`/news?id=${n.id}#n${n.id}`}>
              <span className="news-dot" aria-hidden />
              <span className="news-row-text">
                <b>{n.title}</b>
                <span className="small muted">{n.authorName} · {fmtDate(n.createdAt)}</span>
              </span>
              <ArrowRight size={16} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
