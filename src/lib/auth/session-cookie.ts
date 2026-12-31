import { cookies } from "next/headers";
import { decode, encode, type JWT } from "next-auth/jwt";
import { SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session-store";

/**
 * The cookie that Auth.js sets at sign in, encrypted with AUTH_SECRET.
 *
 * It is read here instead of with auth() of Auth.js, which looks at the headers of the request.
 * After an action has replaced the cookie, those still hold the old one, and the page that Next.js
 * sends back with the action would be the one for a visitor who is signed out.
 */

/** The first one is used over HTTPS. The name is also part of the encryption. */
const NAMES = ["__Secure-authjs.session-token", "authjs.session-token"];

const secret = () => process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "";

async function findCookie(): Promise<{ name: string; token: JWT } | null> {
  const jar = await cookies();
  for (const name of NAMES) {
    const value = jar.get(name)?.value;
    // Throws if the cookie was changed, has expired or was encrypted with another secret.
    const token =
      value && (await decode({ token: value, secret: secret(), salt: name }).catch(() => null));
    if (token) return { name, token };
  }
  return null;
}

/** What the cookie says. Whether the session was ended is only known to checkSession(). */
export async function readSessionCookie(): Promise<JWT | null> {
  return (await findCookie())?.token ?? null;
}

/** Makes the cookie of this browser open another session. Only works in an action or a route. */
export async function moveSessionCookie(sessionId: string): Promise<void> {
  const found = await findCookie();
  if (!found) return;

  const { name, token } = found;
  const maxAge = SESSION_MAX_AGE_SECONDS;
  const value = await encode({
    token: { ...token, sessionId },
    secret: secret(),
    salt: name,
    maxAge,
  });
  (await cookies()).set(name, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: name.startsWith("__Secure-"),
    path: "/",
    maxAge,
  });
}
