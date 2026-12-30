import { readdirSync } from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch as doesProxyRun } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { config, handleProxy } from "./proxy";

/** Every page in src/app as a real address, for example "/title/sample". */
function listPageRoutes(): string[] {
  return readdirSync(path.resolve(__dirname, "app"), { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /(^|\/)page\.tsx$/.test(file))
    .map((file) => {
      const segments = file
        .split("/")
        .slice(0, -1)
        .filter((segment) => !segment.startsWith("("))
        .map((segment) => (segment.startsWith("[") ? "sample" : segment));
      return `/${segments.join("/")}`;
    });
}

describe("Route protection in the proxy", () => {
  const origin = "http://localhost:3000";

  // A new page is public until it is added to both the matcher and the protected list
  it("keeps every page except /login behind sign-in", () => {
    const routes = listPageRoutes().filter((route) => route !== "/login");
    expect(routes).toContain("/");
    expect(routes).toContain("/title/sample");

    const unprotected = routes.filter((pathname) => {
      const runs = doesProxyRun({ config, url: `${origin}${pathname}` });
      const response = handleProxy({ auth: null, nextUrl: { pathname, search: "", origin } });
      return !runs || response.status !== 307;
    });
    expect(unprotected).toEqual([]);
  });

  describe("Unauthenticated Visitors", () => {
    it("redirects root path '/' to /login with callbackUrl", () => {
      const response = handleProxy({
        auth: null,
        nextUrl: { pathname: "/", search: "", origin },
      });

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`${origin}/login?callbackUrl=%2F`);
    });

    it("redirects '/search' with query params intact", () => {
      const response = handleProxy({
        auth: null,
        nextUrl: { pathname: "/search", search: "?q=oppenheimer&type=MOVIE", origin },
      });

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(
        `${origin}/login?callbackUrl=%2Fsearch%3Fq%3Doppenheimer%26type%3DMOVIE`,
      );
    });

    it("redirects protected subpaths: /library, /watchlist, /history, /settings, /dev", () => {
      const paths = ["/library", "/watchlist", "/history", "/settings", "/dev/palette"];

      for (const pathname of paths) {
        const response = handleProxy({
          auth: null,
          nextUrl: { pathname, search: "", origin },
        });

        expect(response.status).toBe(307);
        expect(response.headers.get("location")).toBe(
          `${origin}/login?callbackUrl=${encodeURIComponent(pathname)}`,
        );
      }
    });

    it("redirects title details path '/title/:id'", () => {
      const response = handleProxy({
        auth: null,
        nextUrl: { pathname: "/title/tmdb-550", search: "", origin },
      });

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(
        `${origin}/login?callbackUrl=%2Ftitle%2Ftmdb-550`,
      );
    });

    it("allows unauthenticated visitor to reach /login", () => {
      const response = handleProxy({
        auth: null,
        nextUrl: { pathname: "/login", search: "", origin },
      });

      // Should not redirect
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    });

    it("allows unauthenticated visitor to reach non-protected public routes", () => {
      const response = handleProxy({
        auth: null,
        nextUrl: { pathname: "/api/health", search: "", origin },
      });

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    });
  });

  describe("Authenticated Users", () => {
    const mockSession = { user: { id: "user-1", email: "owner@akshelf.local" } };

    it("permits access to protected routes without redirecting", () => {
      const protectedPaths = [
        "/",
        "/search",
        "/library",
        "/watchlist",
        "/history",
        "/title/123",
        "/settings",
      ];

      for (const pathname of protectedPaths) {
        const response = handleProxy({
          auth: mockSession,
          nextUrl: { pathname, search: "", origin },
        });

        expect(response.status).toBe(200);
        expect(response.headers.get("location")).toBeNull();
      }
    });

    it("redirects logged-in user away from /login back to '/'", () => {
      const response = handleProxy({
        auth: mockSession,
        nextUrl: { pathname: "/login", search: "", origin },
      });

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`${origin}/`);
    });

    it("redirects logged-in user away from nested /login/ subpaths back to '/'", () => {
      const response = handleProxy({
        auth: mockSession,
        nextUrl: { pathname: "/login/verify", search: "", origin },
      });

      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`${origin}/`);
    });
  });
});
