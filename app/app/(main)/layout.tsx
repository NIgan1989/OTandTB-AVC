import { Suspense } from "react";
import { Nav, type NavItem } from "@/components/Nav";
import { NavProgress } from "@/components/NavProgress";
import { requireUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { canManageLists, canSubmitHotwork, canUseFeedback, canWritePermit } from "@/lib/rules";

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const L = u.lang;
  const items: NavItem[] = [
    { href: "/", label: t(L, "navHome"), icon: "home" },
    { href: "/items", label: t(L, "navItems"), icon: "items" },
  ];
  if (u.role !== "STAFF") {
    items.push({ href: "/workers", label: t(L, "navWorkers"), icon: "workers" });
    items.push({ href: "/briefings", label: t(L, "navBriefings"), icon: "briefings" });
    items.push({ href: "/ppe", label: t(L, "navPpe"), icon: "ppe" });
  }
  items.push({ href: "/docs", label: t(L, "navDocs"), icon: "docs" });
  if (canSubmitHotwork(u)) items.push({ href: "/hotworks", label: t(L, "navHot"), icon: "hot" });
  if (canWritePermit(u)) items.push({ href: "/permits", label: t(L, "navPermits"), icon: "permits" });
  if (canManageLists(u)) items.push({ href: "/lists", label: t(L, "navLists"), icon: "lists" });
  if (canUseFeedback(u)) items.push({ href: "/feedback", label: t(L, "navFeedback"), icon: "feedback" });
  items.push({ href: "/profile", label: t(L, "navProfile"), icon: "profile" });
  return (
    <div className="shell" lang={L}>
      <Suspense fallback={null}>
        <NavProgress />
      </Suspense>
      <Nav
        items={items}
        appName={t(L, "appName")}
        newLabel={t(L, "navNew")}
        moreLabel={t(L, "navMore")}
        closeLabel={t(L, "close")}
        menuLabel={t(L, "navMenu")}
        backLabel={t(L, "back")}
        user={{ name: u.name, org: u.orgName, initials: initials(u.name) }}
      />
      <main>{children}</main>
    </div>
  );
}
