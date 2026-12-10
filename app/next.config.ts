import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  experimental: {
    // Фото нарушений уменьшаются в браузере, но запас нужен.
    serverActions: { bodySizeLimit: "25mb" },
  },
};

export default nextConfig;
