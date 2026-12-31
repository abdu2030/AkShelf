import { authProxy } from "@/lib/auth";
import { SHELF_UNAVAILABLE_MESSAGE, SIGNED_OUT_MESSAGE } from "@/lib/auth/errors";
import { buildContentPolicy } from "@/lib/security/content-policy";
import { NextResponse } from "next/server";

export function handleProxy(req: {
  auth?: { user?: unknown; unverified?: boolean } | null;
  method: string;
  headers: Headers;
  nextUrl: { pathname: string; search: string; origin: string };
}) {
  const isLoggedIn = !!req.auth;
  const { pathname, search } = req.nextUrl;
  const isLoginPage = pathname === "/login" || pathname.startsWith("/login/");

  const isChange = req.method !== "GET" && req.method !== "HEAD";

  // Next.js shows these texts to the visitor only if the type is exactly "text/plain".
  const refuseChange = (status: number, message: string) =>
    new NextResponse(message, { status, headers: { "Content-Type": "text/plain" } });

  // Pages say themselves that the shelf cannot be reached, but a change needs an answer.
  if (isLoggedIn && req.auth?.unverified && isChange) {
    return refuseChange(503, SHELF_UNAVAILABLE_MESSAGE);
  }

  if (!isLoginPage && !isLoggedIn) {
    // A change sent by a page that was open when the session ended. A redirect would send the
    // change on to /login.
    if (isChange) return refuseChange(401, SIGNED_OUT_MESSAGE);

    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (isLoginPage && isLoggedIn) {
    return NextResponse.redirect(new URL("/", req.nextUrl.origin));
  }

  // Next.js reads the nonce from the request's policy and puts it on its own scripts. The root
  // layout reads x-nonce for ours.
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = buildContentPolicy(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export default authProxy((req) => handleProxy(req));

// Every address except the API, which checks the session itself, and images in the site root.
// Do not exclude prefetch requests: anyone can send that header and would skip the sign-in check.
export const config = {
  matcher: ["/((?!api/|_next/|[^/]+\\.(?:ico|png|svg)$).*)"],
};
