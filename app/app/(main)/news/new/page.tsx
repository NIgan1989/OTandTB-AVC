import { notFound } from "next/navigation";
import { publishNewsAction } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { PhotoInput } from "@/components/PhotoInput";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { todayKz } from "@/lib/db";
import { t, tk } from "@/lib/i18n";
import { canPublishNews, NEWS_KINDS } from "@/lib/rules";
import { telegramEnabled } from "@/lib/telegram";

export default async function NewNewsPage() {
  const u = await requireUser();
  if (!canPublishNews(u)) notFound();
  const L = u.lang;
  const today = todayKz();
  return (
    <div className="form-wrap">
      <PageHeader title={t(L, "newsNewTitle")} hint={t(L, "newsHint")} />
      <ActionForm action={publishNewsAction} className="news-form">
        <section className="card">
          <div className="field" role="radiogroup" aria-label={t(L, "newsKind")}>
            <span>{t(L, "newsKind")}</span>
            <div className="opts">
              {NEWS_KINDS.map((k) => (
                <label key={k} className="opt">
                  <input type="radio" name="kind" value={k} required defaultChecked={k === "NEWS"} />
                  <span className="opt-body">
                    <b>{tk(L, "nk", k)}</b>
                    <span className="small muted">{tk(L, "nh", k)}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label className="field">
            <span>{t(L, "newsTitle")}</span>
            <input type="text" name="title" maxLength={200} required placeholder={t(L, "newsTitleHint")} />
          </label>
          <label className="field">
            <span>{t(L, "newsBody")}</span>
            <textarea name="body" rows={6} maxLength={5000} />
          </label>
          <div className="field">
            <span>{t(L, "newsPhotos")}</span>
            <PhotoInput label={t(L, "newsAddPhoto")} hint={t(L, "newsPhotoHint")} />
          </div>
          <label className="field news-until">
            <span>{t(L, "newsUntil")}</span>
            <input type="date" name="showUntil" min={today} />
            <small className="muted">{t(L, "newsUntilHint")}</small>
          </label>
          {telegramEnabled() && (
            <label className="check">
              <input type="checkbox" name="telegram" value="1" />
              <span>{t(L, "newsTelegram")}</span>
            </label>
          )}
        </section>
        <button className="btn wide submit">{t(L, "newsPublish")}</button>
      </ActionForm>
    </div>
  );
}
