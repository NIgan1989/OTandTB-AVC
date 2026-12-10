import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  experimental: {
    // Фото нарушений уменьшаются в браузере, но запас нужен.
    serverActions: { bodySizeLimit: "25mb" },
  },
};

export default nextConfig;
