import Link from "next/link";
import { CircleDot, Megaphone, Newspaper, Plus } from "lucide-react";
import { MarkNewsRead } from "@/components/MarkNewsRead";
import { NewsEntry } from "@/components/News";
import { Empty, PageHeader, Pager, pagerLabels, SubTabs, type SubTab } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listNews } from "@/lib/data";
import { todayKz } from "@/lib/db";
import { t } from "@/lib/i18n";
import { pageOf, urlWith } from "@/lib/paging";
import { alertActive, canArchiveNews, canPublishNews } from "@/lib/rules";

/**
 * Лента «Новости»: новости и оповещения инженеров ТБ для всех участников системы.
 * Вкладки «Все», «Новые» (непрочитанные), «Оповещения» (действующие), по 10 публикаций на странице.
 */
export default async function NewsPage({ searchParams }: { searchParams: Promise<{ tab?: string; p?: string }> }) {
  const u = await requireUser();
  const L = u.lang;
  const sp = await searchParams;
  const all = await listNews(u.id);
  const today = todayKz();
  const lists: Record<string, typeof all> = {
    all,
    unread: all.filter((n) => !n.read),
    alerts: all.filter((n) => alertActive(n, today)),
  };
  const tabs: SubTab[] = [
    { key: "all", href: "/news", label: t(L, "newsAll"), icon: Newspaper, count: all.length },
    { key: "unread", href: "/news?tab=unread", label: t(L, "newsUnread"), icon: CircleDot, count: lists.unread.length, warn: true },
    { key: "alerts", href: "/news?tab=alerts", label: t(L, "newsAlerts"), icon: Megaphone, count: lists.alerts.length },
  ];
  const tab = tabs.some((x) => x.key === sp.tab) ? sp.tab! : "all";
  const list = lists[tab];
  const { page, pages, from, to } = pageOf(sp.p, list.length);
  const shown = list.slice(from, to);
  const publisher = canPublishNews(u);

  return (
    <>
      <PageHeader title={t(L, "navNews")} hint={t(L, "newsHint")}>
        {publisher && (
          <Link className="btn" href="/news/new"><Plus size={18} aria-hidden />{t(L, "newsPublish")}</Link>
        )}
      </PageHeader>
      <SubTabs tabs={tabs} active={tab} label={t(L, "navNews")} />
      <section className="card">
        {shown.length === 0 ? (
          <Empty
            icon={Newspaper}
            title={t(L, "newsNone")}
            text={t(L, publisher ? "newsNoneTb" : "newsNoneText")}
            href={publisher ? "/news/new" : undefined}
            action={publisher ? t(L, "newsPublish") : undefined}
          />
        ) : (
          <>
            <ul className="list news-list">
              {shown.map((n) => <NewsEntry key={n.id} n={n} lang={L} canArchive={canArchiveNews(u, n.userId)} />)}
            </ul>
            <Pager page={page} pages={pages} total={list.length} labels={pagerLabels(L)} href={(n) => urlWith("/news", { tab: tab === "all" ? undefined : tab, p: n })} />
          </>
        )}
      </section>
      <MarkNewsRead ids={shown.filter((n) => !n.read).map((n) => n.id)} />
    </>
  );
}
