import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Strict Mode double-mounts Drei's DOM-rendered labels and is noisy in local
  // development with React 19. Production behavior is identical.
  reactStrictMode: false,
  devIndicators: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
};

export default nextConfig;
