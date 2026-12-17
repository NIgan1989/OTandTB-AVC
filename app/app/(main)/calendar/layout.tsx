import { requireSection } from "@/lib/access";

// Раздел закрывается целиком, если инженер ТБ закрыл его организации, пользователю или роли (пожарной службе).
export default async function SectionLayout({ children }: { children: React.ReactNode }) {
  await requireSection("calendar");
  return children;
}
