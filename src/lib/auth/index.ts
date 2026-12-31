import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import { loginSchema } from "@/lib/validation/auth";
import { verifyOwnerCredentials } from "@/lib/auth/password";
import {
  LOGIN_THROTTLED_CODE,
  LOGIN_UNAVAILABLE_CODE,
  PasswordLookupError,
} from "@/lib/auth/errors";
import { getClientAddress, loginThrottle } from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

class LoginThrottledError extends CredentialsSignin {
  code = LOGIN_THROTTLED_CODE;
}

class LoginUnavailableError extends CredentialsSignin {
  code = LOGIN_UNAVAILABLE_CODE;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  providers: [
    Credentials({
      name: "Owner Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials, request) => {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) {
          return null;
        }

        const { email, password } = parsed.data;

        // Throttled here rather than in the login form action, because the credentials endpoint
        // under /api/auth can be called directly.
        const client = getClientAddress(request.headers);
        if (!loginThrottle.check(client).allowed) {
          throw new LoginThrottledError();
        }
        loginThrottle.recordAttempt(client);

        // Verify single-owner credentials via bcrypt hash (fails fast if hash not configured)
        let isValid: boolean;
        try {
          isValid = await verifyOwnerCredentials(email, password);
        } catch (error) {
          if (!(error instanceof PasswordLookupError)) throw error;
          // Nobody guessed anything, so an outage must not use up the owner's attempts.
          loginThrottle.cancelAttempt(client);
          safeLogger.error("[Auth] Database unavailable during sign in:", error.cause);
          throw new LoginUnavailableError();
        }
        if (!isValid) {
          return null;
        }
        loginThrottle.recordSuccess(client);

        const ownerEmail = process.env.OWNER_EMAIL || "owner@akshelf.local";

        // Get or create the owner. A session needs the real record: one made up during an outage
        // would stay signed in afterwards with an empty shelf and fail to save anything.
        try {
          return await withDbRetry(
            () =>
              prisma.user.upsert({
                where: { email: ownerEmail },
                update: {},
                create: {
                  email: ownerEmail,
                  name: "AkShelf Owner",
                },
              }),
            { label: "authorize:owner" },
          );
        } catch (dbError) {
          safeLogger.error("[Auth] Database unavailable during sign in:", dbError);
          throw new LoginUnavailableError();
        }
      },
    }),
  ],
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user?.id) {
        token.id = user.id;
      }
      return token;
    },
    session: async ({ session, token }) => {
      if (token?.id && session.user) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
  },
});
