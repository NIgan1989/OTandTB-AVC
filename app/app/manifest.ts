import type { MetadataRoute } from "next";

// Позволяет установить платформу на телефон как приложение.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Безопасность труда",
    short_name: "ТБ и ОТ",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#8E1638",
    orientation: "portrait",
    lang: "ru",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Сообщить о нарушении", short_name: "Сообщить", url: "/items/new", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Нарушения", url: "/items", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
