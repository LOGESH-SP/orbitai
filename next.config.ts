import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["20wzbu6t8c-3000.agent37.app", "*.agent37.app"],
  experimental: {
    // The orbital catalog engine is CPU-heavy; keep it out of the client bundle.
    serverSourceMaps: false,
  },
};

export default nextConfig;
