import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { buildContentPolicy } from "./content-policy";

describe("Production Security Headers (next.config.ts)", () => {
  it("configures security headers for all routes (/:path*)", async () => {
    if (typeof nextConfig.headers !== "function") {
      throw new Error("headers configuration is not defined on nextConfig");
    }

    const headerConfigs = await nextConfig.headers();
    expect(headerConfigs.length).toBeGreaterThan(0);

    const rootConfig = headerConfigs.find((c) => c.source === "/:path*");
    expect(rootConfig).toBeDefined();

    const headersMap = new Map<string, string>();
    for (const h of rootConfig!.headers) {
      headersMap.set(h.key, h.value);
    }

    // 1. Content Security Policy: pages get theirs from src/proxy.ts. A second one here would
    //    block their scripts, because browsers enforce every policy they receive.
    expect(headersMap.has("Content-Security-Policy")).toBe(false);
    const apiConfig = headerConfigs.find((c) => c.source.includes("api/"));
    expect(apiConfig!.headers).toEqual([
      { key: "Content-Security-Policy", value: buildContentPolicy() },
    ]);
    expect(headersMap.get("Cross-Origin-Opener-Policy")).toBe("same-origin");

    // 2. Strict Transport Security (HSTS)
    const hsts = headersMap.get("Strict-Transport-Security");
    expect(hsts).toBeDefined();
    expect(hsts).toContain("max-age=63072000");
    expect(hsts).toContain("includeSubDomains");
    expect(hsts).toContain("preload");

    // 3. Framing & MIME Protections
    expect(headersMap.get("X-Frame-Options")).toBe("DENY");
    expect(headersMap.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headersMap.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");

    // 4. Permissions Policy
    const permPolicy = headersMap.get("Permissions-Policy");
    expect(permPolicy).toBeDefined();
    expect(permPolicy).toContain("camera=()");
    expect(permPolicy).toContain("microphone=()");
    expect(permPolicy).toContain("geolocation=()");
  });
});

describe("Content Security Policy", () => {
  const directive = (policy: string, name: string) =>
    policy.split("; ").find((part) => part.startsWith(`${name} `));

  it("runs only scripts that carry the nonce", () => {
    expect(directive(buildContentPolicy("abc"), "script-src")).toBe(
      "script-src 'self' 'nonce-abc' 'strict-dynamic'",
    );
  });

  it("allows no inline scripts without a nonce", () => {
    expect(directive(buildContentPolicy(), "script-src")).toBe("script-src 'self'");
  });

  it("keeps everything else on this origin, apart from posters", () => {
    const policy = buildContentPolicy("abc");
    expect(directive(policy, "default-src")).toBe("default-src 'self'");
    expect(directive(policy, "connect-src")).toBe("connect-src 'self'");
    expect(directive(policy, "object-src")).toBe("object-src 'none'");
    expect(directive(policy, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(policy, "img-src")).toContain("https://image.tmdb.org");
    expect(directive(policy, "img-src")).toContain("https://s4.anilist.co");
    expect(policy).toContain("upgrade-insecure-requests");
  });
});
