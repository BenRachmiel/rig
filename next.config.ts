import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Unused, and /_next/image is otherwise a live endpoint
  images: { unoptimized: true },
  poweredByHeader: false,
  redirects: async () => [{ source: "/listening", destination: "/stats", permanent: false }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
  serverExternalPackages: ["music-metadata"],
  allowedDevOrigins: ["192.168.108.108", "0.0.0.0"],
};

export default nextConfig;
