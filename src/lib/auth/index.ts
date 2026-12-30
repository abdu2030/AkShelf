import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/db";
import { loginSchema } from "@/lib/validation/auth";
import { verifyOwnerCredentials } from "@/lib/auth/password";
import { LOGIN_THROTTLED_CODE } from "@/lib/auth/errors";
import { getClientAddress, loginThrottle } from "@/lib/security/login-throttle";
import { safeLogger } from "@/lib/security/sanitizer";

class LoginThrottledError extends CredentialsSignin {
  code = LOGIN_THROTTLED_CODE;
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
        const isValid = await verifyOwnerCredentials(email, password);
        if (!isValid) {
          return null;
        }
        loginThrottle.recordSuccess(client);

        const ownerEmail = process.env.OWNER_EMAIL || "owner@akshelf.local";

        // Get or create the owner in PostgreSQL database with resilient fallback
        let userRecord: { id: string; email: string; name: string | null; image?: string | null } =
          {
            id: "owner-fallback-id",
            email: ownerEmail,
            name: "AkShelf Owner",
            image: null,
          };

        try {
          const user = await prisma.user.upsert({
            where: { email: ownerEmail },
            update: {},
            create: {
              email: ownerEmail,
              name: "AkShelf Owner",
            },
          });
          userRecord = user;
        } catch (dbError) {
          safeLogger.warn(
            "[Auth] Database unavailable during auth, using local owner session:",
            dbError,
          );
        }

        return userRecord;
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
