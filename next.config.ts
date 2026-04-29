import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "pdf-parse",
    "pdfjs-dist",
    "mammoth",
    "word-extractor",
  ],
  experimental: {
    preloadEntriesOnStart: false,
    turbopackFileSystemCacheForDev: false,
    webpackMemoryOptimizations: true,
  },
};

export default nextConfig;
