import type { MetadataRoute } from "next";

// Позволяет установить платформу на телефон как приложение.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Безопасность труда",
    short_name: "ТБ и ОТ",
    start_url: "/",
    display: "standalone",
    background_color: "#F3F4F6",
    theme_color: "#16202B",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
