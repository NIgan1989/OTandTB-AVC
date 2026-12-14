import {
  BarChart3, BookOpen, CalendarDays, FileCheck2, Flame, GraduationCap, HardHat, Inbox, Library, MessageSquareText, TriangleAlert, User, Users,
} from "lucide-react";

/** Значки разделов: боковая панель, нижняя панель и плитки меню «⋯». */
export const ICONS = {
  home: Inbox,
  items: TriangleAlert,
  calendar: CalendarDays,
  reports: BarChart3,
  workers: Users,
  briefings: GraduationCap,
  ppe: HardHat,
  hot: Flame,
  permits: FileCheck2,
  lists: BookOpen,
  feedback: MessageSquareText,
  docs: Library,
  profile: User,
} as const;
