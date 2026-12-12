import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Strict Mode double-mounts Drei's DOM-rendered labels and is noisy in local
  // development with React 19. Production behavior is identical.
  reactStrictMode: false,
  devIndicators: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
