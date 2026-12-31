import { cache } from "react";
import NextAuth, { CredentialsSignin, type Session } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { loginSchema } from "@/lib/validation/auth";
import { verifyOwnerCredentials, type VerifiedPassword } from "@/lib/auth/password";
import {
  isSecondStepProblem,
  LOGIN_THROTTLED_CODE,
  LOGIN_UNAVAILABLE_CODE,
  PasswordLookupError,
  SECOND_STEP_CODES,
  SessionLookupError,
  type SecondStepProblem,
} from "@/lib/auth/errors";
import {
  currentClient,
  describeClient,
  isKnownNetwork,
  recordRefusal,
} from "@/lib/auth/security-log";
import { readSessionCookie } from "@/lib/auth/session-cookie";
import {
  checkSession,
  endSession,
  SESSION_MAX_AGE_SECONDS,
  startSession,
} from "@/lib/auth/session-store";
import { checkSecondStep } from "@/lib/auth/two-factor";
import {
  claimAttempt,
  clearAttempts,
  getClientAddress,
  releaseAttempt,
  signInCounters,
  type Claim,
} from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

declare module "next-auth" {
  interface User {
    /** Set at sign in: the row in auth_sessions that keeps the cookie valid. */
    sessionId?: string;
  }
  interface Session {
    /** The cookie is genuine, but the database did not say whether the session was ended. */
    unverified?: boolean;
    /** Not a secret: it says which session this is, but only the encrypted cookie opens it. */
    sessionId?: string;
  }
}

class LoginThrottledError extends CredentialsSignin {
  code = LOGIN_THROTTLED_CODE;
}

class LoginUnavailableError extends CredentialsSignin {
  code = LOGIN_UNAVAILABLE_CODE;
}

class SecondStepError extends CredentialsSignin {
  constructor(problem: SecondStepProblem) {
    super();
    this.code = SECOND_STEP_CODES[problem];
  }
}

const nextAuth = NextAuth({
  trustHost: true,
  providers: [
    Credentials({
      name: "Owner Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        code: { label: "Code", type: "text" },
      },
      authorize: async (credentials, request) => {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password, code } = parsed.data;
        const ownerEmail = process.env.OWNER_EMAIL || "owner@akshelf.local";
        const client = describeClient(request.headers);

        // Throttled here rather than in the login form action, because the credentials endpoint
        // under /api/auth can be called directly.
        let counters: ReturnType<typeof signInCounters>;
        let claim: Claim | null;
        try {
          const isKnown = await isKnownNetwork(ownerEmail, client);
          counters = signInCounters(getClientAddress(request.headers), { isKnown });
          claim = await claimAttempt(counters);
        } catch (error) {
          safeLogger.error("[Auth] Database unavailable during sign in:", error);
          throw new LoginUnavailableError();
        }
        if (!claim) {
          throw new LoginThrottledError();
        }
        const { isLast } = claim;
        const recordBlock = async () => {
          if (isLast) await recordRefusal({ email: ownerEmail }, "sign_in_blocked", client);
        };

        // Verify single-owner credentials via bcrypt hash (fails fast if hash not configured)
        let verified: VerifiedPassword | null;
        try {
          verified = await verifyOwnerCredentials(email, password);
        } catch (error) {
          if (!(error instanceof PasswordLookupError)) throw error;
          // Nobody guessed anything, so an outage must not use up the owner's attempts.
          await releaseAttempt(counters);
          safeLogger.error("[Auth] Database unavailable during sign in:", error.cause);
          throw new LoginUnavailableError();
        }
        if (!verified) {
          await recordRefusal({ email: ownerEmail }, "wrong_password", client);
          await recordBlock();
          return null;
        }

        // Get or create the owner. A session needs the real record: one made up during an outage
        // would stay signed in afterwards with an empty shelf and fail to save anything.
        try {
          const owner = await withDbRetry(
            () =>
              prisma.user.upsert({
                where: { email: ownerEmail },
                update: {},
                create: {
                  email: ownerEmail,
                  name: "AkShelf Owner",
                },
                select: { id: true, email: true, name: true },
              }),
            { label: "authorize:owner" },
          );

          const secondStep = await checkSecondStep(owner.id, code, client);
          if (isSecondStepProblem(secondStep)) {
            // The password was right, and codes from the app have a limit of their own. If they
            // counted here too, five typing mistakes would also block the recovery codes.
            if (secondStep === "wrongRecoveryCode") await recordBlock();
            else await releaseAttempt(counters);
            throw new SecondStepError(secondStep);
          }

          const checked = { storedHash: verified.storedHash, secondStep };
          const sessionId = await startSession(owner.id, checked, client);
          if (!sessionId) return null;

          await clearAttempts(counters);
          return { ...owner, sessionId };
        } catch (error) {
          if (error instanceof SecondStepError) throw error;
          await releaseAttempt(counters);
          safeLogger.error("[Auth] Database unavailable during sign in:", error);
          throw new LoginUnavailableError();
        }
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.id = user.id;
        token.sessionId = user.sessionId;
        return token;
      }

      // Runs for every request. Returning null signs the visitor out. An outage must not do that,
      // so the cookie is kept, and auth() below refuses to go on.
      const status = await checkSession(token.sessionId, token.id);
      if (status === "ended") return null;
      token.unverified = status === "unverified";
      return token;
    },
    session: async ({ session, token }) => {
      if (token?.id && session.user) {
        session.user.id = token.id as string;
      }
      session.sessionId = token.sessionId as string;
      if (token.unverified) session.unverified = true;
      return session;
    },
  },
  events: {
    signOut: async (message) => {
      if ("token" in message) await endSession(message.token?.sessionId, await currentClient());
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SECONDS,
  },
});

export const { handlers, signIn, signOut } = nextAuth;

/** For src/proxy.ts only. It has to look at `req.auth.unverified` itself. */
export const authProxy = nextAuth.auth;

/**
 * The current session, or null for a visitor who is not signed in. Throws when the database cannot
 * tell whether the session was ended, so that nothing is shown or saved on a guess.
 * Within one page it is looked up once.
 */
export const auth = cache(async (): Promise<Session | null> => {
  const token = await readSessionCookie();
  if (!token) return null;

  const { id, sessionId, name, email, exp = 0 } = token;
  const status = await checkSession(sessionId, id);
  if (status === "unverified") throw new SessionLookupError("The session could not be checked");
  if (status === "ended") return null;
  return {
    user: { id: id as string, name, email },
    sessionId: sessionId as string,
    expires: new Date(exp * 1000).toISOString(),
  };
});
