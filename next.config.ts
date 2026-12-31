import type { NextConfig } from "next";
import withBundleAnalyzerFactory from "@next/bundle-analyzer";
import { TMDB_WIDTHS } from "./src/lib/images/loader";
import { buildContentPolicy } from "./src/lib/security/content-policy";

const withBundleAnalyzer = withBundleAnalyzerFactory({
  enabled: process.env.ANALYZE === "true",
});

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Pictures come straight from TMDB and AniList; which hosts may is decided by the content policy.
    loader: "custom",
    loaderFile: "./src/lib/images/loader.ts",
    imageSizes: TMDB_WIDTHS.filter((width) => width <= 500),
    deviceSizes: TMDB_WIDTHS.filter((width) => width > 500),
  },
  experimental: {
    optimizePackageImports: ["lucide-react"],
    // Kept in memory for every request, also from strangers. Actions accept 1 MB, so more is of no
    // use. A backup is larger, but goes to /api, which the proxy does not cover.
    proxyClientMaxBodySize: "1mb",
  },
  headers: async () => {
    return [
      {
        // Pages get their policy from src/proxy.ts, with a nonce for each request.
        source: "/:path(api/.*|_next/.*|[^/]+\\.(?:ico|png|svg))",
        headers: [{ key: "Content-Security-Policy", value: buildContentPolicy() }],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Referrer-Policy",
            // The picture services do not need to know the address of this app.
            value: "same-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), browsing-topics=(), interest-cohort=()",
          },
        ],
      },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
