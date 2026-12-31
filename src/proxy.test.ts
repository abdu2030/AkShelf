import { readdirSync } from "node:fs";
import path from "node:path";
import { unstable_doesMiddlewareMatch as doesProxyRun } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { SHELF_UNAVAILABLE_MESSAGE } from "@/lib/auth/errors";
import { config, handleProxy } from "./proxy";

const origin = "http://localhost:3000";
const owner = { user: { id: "user-1", email: "owner@akshelf.local" } };

function visit(
  pathname: string,
  {
    auth = null as Parameters<typeof handleProxy>[0]["auth"],
    method = "GET",
    search = "",
    headers = {},
  } = {},
) {
  return handleProxy({
    auth,
    method,
    headers: new Headers(headers),
    nextUrl: { pathname, search, origin },
  });
}

const runsOn = (pathname: string, headers = {}) =>
  doesProxyRun({ config, url: `${origin}${pathname}`, headers });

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
  it("keeps every page except /login behind sign-in", () => {
    const routes = listPageRoutes().filter((route) => route !== "/login");
    expect(routes).toContain("/");
    expect(routes).toContain("/title/sample");

    const unprotected = routes.filter((route) => !runsOn(route) || visit(route).status !== 307);
    expect(unprotected).toEqual([]);
  });

  it("sends signed-out visitors to /login and remembers where they were going", () => {
    expect(visit("/").headers.get("location")).toBe(`${origin}/login?callbackUrl=%2F`);
    expect(visit("/title/tmdb-550").headers.get("location")).toBe(
      `${origin}/login?callbackUrl=%2Ftitle%2Ftmdb-550`,
    );
    expect(visit("/search", { search: "?q=oppenheimer&type=MOVIE" }).headers.get("location")).toBe(
      `${origin}/login?callbackUrl=%2Fsearch%3Fq%3Doppenheimer%26type%3DMOVIE`,
    );
  });

  it("refuses a change without a session with a message the page can show", async () => {
    const response = visit("/title/tmdb-550", { method: "POST" });

    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(response.headers.get("location")).toBeNull();
    expect(await response.text()).toBe("You are signed out. Sign in to save your changes.");

    expect(visit("/login", { method: "POST" }).status).toBe(200);
    expect(visit("/title/tmdb-550", { method: "POST", auth: owner }).status).toBe(200);
  });

  it("refuses a change, but not a page, while a session cannot be checked", async () => {
    const auth = { ...owner, unverified: true };
    const change = visit("/title/tmdb-550", { method: "POST", auth });

    expect(change.status).toBe(503);
    expect(change.headers.get("content-type")).toBe("text/plain");
    expect(await change.text()).toBe(SHELF_UNAVAILABLE_MESSAGE);
    // The page says so itself. Sending the owner to /login would look like being signed out.
    expect(visit("/library", { auth }).status).toBe(200);
  });

  it("protects addresses that have no page yet", () => {
    expect(runsOn("/not-a-page")).toBe(true);
    expect(visit("/not-a-page").status).toBe(307);
  });

  it("cannot be skipped with a file extension or a prefetch header", () => {
    expect(runsOn("/title/sample.png")).toBe(true);
    expect(runsOn("/library", { "next-router-prefetch": "1", purpose: "prefetch" })).toBe(true);
  });

  it("lets signed-out visitors reach /login, the API and public images", () => {
    expect(visit("/login").status).toBe(200);
    expect(runsOn("/api/health")).toBe(false);

    const images = readdirSync(path.resolve(__dirname, "../public"));
    expect(images.length).toBeGreaterThan(0);
    expect(images.filter((file) => runsOn(`/${file}`))).toEqual([]);
  });

  it("lets the owner in everywhere and away from /login", () => {
    for (const route of listPageRoutes().filter((page) => page !== "/login")) {
      expect(visit(route, { auth: owner }).status).toBe(200);
    }
    for (const pathname of ["/login", "/login/verify"]) {
      const response = visit(pathname, { auth: owner });
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`${origin}/`);
    }
  });
});

describe("Script nonce", () => {
  const nonceOf = (response: Response) =>
    response.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];

  it("is new for every request and reaches the page", () => {
    const first = visit("/library", { auth: owner });
    const second = visit("/library", { auth: owner });

    expect(nonceOf(first)).toBeTruthy();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
    // How NextResponse.next() hands changed request headers to the page
    expect(first.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(first));
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(
      first.headers.get("content-security-policy"),
    );
  });

  it("cannot be chosen by the visitor", () => {
    const response = visit("/login", {
      headers: { "x-nonce": "chosen", "content-security-policy": "script-src 'nonce-chosen'" },
    });

    expect(nonceOf(response)).not.toBe("chosen");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(response));
  });
});
