import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Keep visited pages in the browser's router cache for 30 seconds, so going back or
    // revisiting a page is instant instead of re-fetching it. Saving something still
    // refreshes the affected pages straight away (server actions revalidate).
    staleTimes: { dynamic: 30, static: 180 },
    // Public job applications upload several documents (up to 5 MB each)
    // and bulk imports upload CSV/XLSX files of up to 50 MB, both through
    // Server Actions; the 1 MB default would reject them. A little above
    // 50 MB to leave room for the multipart form overhead.
    serverActions: { bodySizeLimit: "60mb" },
    // middleware.ts runs on /admin/*, and Next buffers request bodies that
    // pass through it — only the first 10 MB by default, so any larger
    // upload arrived cut short and failed. Match the Server Action limit.
    proxyClientMaxBodySize: "60mb",
  },
}

export default nextConfig
