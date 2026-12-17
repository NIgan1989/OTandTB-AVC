import type { Metadata, Viewport } from "next";
// Шрифты фирменного стиля: Montserrat для заголовков, PT Sans для текста.
// Наборы cyrillic-ext нужны для казахских букв.
import "@fontsource/pt-sans/latin-400.css";
import "@fontsource/pt-sans/latin-700.css";
import "@fontsource/pt-sans/cyrillic-400.css";
import "@fontsource/pt-sans/cyrillic-700.css";
import "@fontsource/pt-sans/cyrillic-ext-400.css";
import "@fontsource/pt-sans/cyrillic-ext-700.css";
import "@fontsource/montserrat/latin-500.css";
import "@fontsource/montserrat/latin-600.css";
import "@fontsource/montserrat/latin-700.css";
import "@fontsource/montserrat/cyrillic-500.css";
import "@fontsource/montserrat/cyrillic-600.css";
import "@fontsource/montserrat/cyrillic-700.css";
import "@fontsource/montserrat/cyrillic-ext-500.css";
import "@fontsource/montserrat/cyrillic-ext-600.css";
import "@fontsource/montserrat/cyrillic-ext-700.css";
import "./globals.css";
import "./mobile.css";
import "./glass.css";
import { THEME_SCRIPT } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  title: "Безопасность труда",
  description: "ТБ, ОТ, пожарная и промышленная безопасность",
  robots: { index: false, follow: false },
  // Установка на телефон как приложение: значок, название и строка состояния на iPhone.
  appleWebApp: { capable: true, title: "ТБ и ОТ", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Содержимое под вырезом и закруглёнными углами экрана; отступы задают env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: "#E3E2DE",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
