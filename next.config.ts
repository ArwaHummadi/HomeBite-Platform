import type { NextConfig } from "next";
import path from "node:path";

// Security headers for every response. Framing is allowed only by pages of
// this site (the mail viewer shows a mail in a frame); HSTS is added at run time by server.ts in
// production only, so a local http site is never told to switch to https.
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A second local copy (for example a check run on another port) can build into its own folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  outputFileTracingRoot: path.join(process.cwd()),
  images: { unoptimized: true },
  serverExternalPackages: ["@prisma/client", "bcryptjs", "ws", "pg"],
  experimental: {
    serverActions: { bodySizeLimit: "26mb" },
    // page requests pass the middleware first; without this it cuts a form at 10 MB
    middlewareClientMaxBodySize: "26mb",
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
