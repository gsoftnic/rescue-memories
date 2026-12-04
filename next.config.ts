import type { NextConfig } from "next";

// Security headers are set in src/proxy.ts (see src/server/privacy/headers.ts).
const nextConfig: NextConfig = { poweredByHeader: false };

export default nextConfig;
