import type { NextConfig } from "next";

// El navegador habla solo con esta página; las llamadas a /api se pasan al servidor NestJS.
// Así la cookie de sesión funciona igual en tu compu, en Vercel y en el VPS.
const apiUrl = process.env.API_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
