import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { canManageLists, canSubmitHotwork } from "@/lib/rules";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const L = u.lang;
  return (
    <div className="shell" lang={L}>
      <header className="top">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="AVC Group" />
          <span>{t(L, "appName")}</span>
        </Link>
        <Link href="/profile" className="who">
          {u.name}
          <br />
          {u.orgName}
        </Link>
      </header>
      <nav className="nav">
        <Link href="/">{t(L, "navHome")}</Link>
        <Link href="/items">{t(L, "navItems")}</Link>
        <Link href="/items/new" className="primary">+ {t(L, "navNew")}</Link>
        {u.role !== "STAFF" && <Link href="/briefings">{t(L, "navBriefings")}</Link>}
        {u.role !== "STAFF" && <Link href="/ppe">{t(L, "navPpe")}</Link>}
        {canSubmitHotwork(u) && <Link href="/hotworks">{t(L, "navHot")}</Link>}
        {canManageLists(u) && <Link href="/lists">{t(L, "navLists")}</Link>}
        <Link href="/profile">{t(L, "navProfile")}</Link>
      </nav>
      <main>{children}</main>
    </div>
  );
}
