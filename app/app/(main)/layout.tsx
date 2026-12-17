import { Suspense } from "react";
import { Nav, type NavItem } from "@/components/Nav";
import { NavProgress } from "@/components/NavProgress";
import { requireUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { sectionAllowed } from "@/lib/access";
import { canManageLists, canUseFeedback } from "@/lib/rules";
import { listItems, needsMyAction, unreadNewsCount } from "@/lib/data";

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const L = u.lang;
  const open = async (s: Parameters<typeof sectionAllowed>[1]) => sectionAllowed(u, s);
  const canItems = await open("items");
  const items: NavItem[] = [];
  if (canItems) items.push({ href: "/", label: t(L, "navHome"), icon: "home" });
  if (await open("news")) items.push({ href: "/news", label: t(L, "navNews"), icon: "news", count: await unreadNewsCount(u.id) });
  if (canItems) items.push({ href: "/items", label: t(L, "navItems"), icon: "items" });
  if (await open("calendar")) items.push({ href: "/calendar", label: t(L, "navCalendar"), icon: "calendar" });
  if (await open("workers")) items.push({ href: "/workers", label: t(L, "navWorkers"), icon: "workers" });
  if (await open("briefings")) items.push({ href: "/briefings", label: t(L, "navBriefings"), icon: "briefings" });
  if (await open("ppe")) items.push({ href: "/ppe", label: t(L, "navPpe"), icon: "ppe" });
  if (await open("docs")) items.push({ href: "/docs", label: t(L, "navDocs"), icon: "docs" });
  if (await open("hotworks")) items.push({ href: "/hotworks", label: t(L, "navHot"), icon: "hot" });
  if (await open("permits")) items.push({ href: "/permits", label: t(L, "navPermits"), icon: "permits" });
  if (await open("reports")) items.push({ href: "/reports", label: t(L, "navReports"), icon: "reports" });
  if (canManageLists(u)) items.push({ href: "/lists", label: t(L, "navLists"), icon: "lists" });
  if (canUseFeedback(u)) items.push({ href: "/feedback", label: t(L, "navFeedback"), icon: "feedback" });
  items.push({ href: "/profile", label: t(L, "navProfile"), icon: "profile" });
  // Число на значке «Задачи»: сколько дел ждут действия пользователя.
  const mine = canItems ? (await listItems(u)).filter((i) => needsMyAction(u, i)).length : 0;
  return (
    <div className="shell" lang={L}>
      <Suspense fallback={null}>
        <NavProgress />
      </Suspense>
      <Nav
        items={items}
        appName={t(L, "appName")}
        newLabel={canItems ? t(L, "navNew") : ""}
        moreLabel={t(L, "navMore")}
        themeLabels={{ dark: t(L, "themeDark"), light: t(L, "themeLight") }}
        closeLabel={t(L, "close")}
        menuLabel={t(L, "navMenu")}
        backLabel={t(L, "back")}
        user={{ name: u.name, org: u.orgName, initials: initials(u.name) }}
        mine={mine}
        actionsLabel={t(L, "pageActions")}
      />
      <main>{children}</main>
    </div>
  );
}
