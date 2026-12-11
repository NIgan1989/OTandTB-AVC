import { requireSection } from "@/lib/access";

// Раздел закрывается целиком, если инженер ТБ закрыл его организации или пользователю.
export default async function SectionLayout({ children }: { children: React.ReactNode }) {
  await requireSection("briefings");
  return children;
}
