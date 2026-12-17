import {
  BarChart3, BookOpen, CalendarDays, ClipboardList, FileCheck2, GraduationCap, HardHat, Inbox, Library, Megaphone, MessageSquareText, TriangleAlert, User, Users,
} from "lucide-react";

/** Значки разделов: боковая панель, нижняя панель и плитки меню «⋯». */
export const ICONS = {
  home: Inbox,
  news: Megaphone,
  items: TriangleAlert,
  calendar: CalendarDays,
  reports: BarChart3,
  workers: Users,
  briefings: GraduationCap,
  ppe: HardHat,
  hot: ClipboardList,
  permits: FileCheck2,
  lists: BookOpen,
  feedback: MessageSquareText,
  docs: Library,
  profile: User,
} as const;
