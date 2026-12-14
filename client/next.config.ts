import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Keep visited pages in the browser's router cache for 30 seconds, so going back or
    // revisiting a page is instant instead of re-fetching it. Saving something still
    // refreshes the affected pages straight away (server actions revalidate).
    staleTimes: { dynamic: 30, static: 180 },
    // Public job applications upload several documents (up to 5 MB each)
    // through a Server Action; the 1 MB default would reject them.
    serverActions: { bodySizeLimit: "30mb" },
  },
}

export default nextConfig
