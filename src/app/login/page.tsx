"use client";

import { useActionState, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, AlertTriangle } from "lucide-react";
import { loginAction } from "@/actions/auth";
import { LoginWall } from "@/components/login/login-wall";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils/cn";

const LINK =
  "min-h-11 cursor-pointer rounded-md text-sm font-semibold text-ink-soft underline underline-offset-4 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** The second step. A recovery code replaces the app when the phone is lost. */
function CodeField() {
  const [isRecovery, setIsRecovery] = useState(false);
  return (
    <div className="spotlight-reveal flex flex-col items-start">
      <label htmlFor="code" className="mb-2 select-none text-sm font-semibold text-ink">
        {isRecovery ? "Recovery code" : "Code from your authenticator app"}
      </label>
      <input
        // A new field for each kind, because phones pick the keyboard when it gets the focus.
        key={isRecovery ? "recovery" : "app"}
        id="code"
        name="code"
        required
        autoFocus
        autoComplete={isRecovery ? "off" : "one-time-code"}
        inputMode={isRecovery ? "text" : "numeric"}
        autoCapitalize="characters"
        spellCheck={false}
        // Long enough for both, because either kind is accepted in either field.
        maxLength={24}
        placeholder={isRecovery ? "XXXXX-XXXXX-XXXXX" : "123456"}
        className={cn(
          "h-14 w-full rounded-[12px] border border-[var(--input-border)] bg-surface px-4 text-center font-mono text-ink transition-all placeholder:font-normal placeholder:text-ink-muted placeholder:opacity-50 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-accent",
          isRecovery ? "text-lg uppercase tracking-wider" : "text-2xl tracking-[0.3em]",
        )}
      />
      <button type="button" onClick={() => setIsRecovery(!isRecovery)} className={LINK}>
        {isRecovery ? "Use my authenticator app" : "Use a recovery code"}
      </button>
    </div>
  );
}

function LoginForm({ onStartOver }: { onStartOver: () => void }) {
  const [state, formAction, isPending] = useActionState(loginAction, undefined);
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "/";

  const [showPassword, setShowPassword] = useState(false);

  // Sent again together with the code, because React empties the form after every answer. They are
  // unknown if the form was sent before the page was ready. Then the fields stay visible.
  const [typed, setTyped] = useState<{ email: string; password: string }>();
  const needsCode = state?.needsCode === true;
  const isCodeOnly = needsCode && typed !== undefined;

  return (
    <main id="main-content" className="stagger w-full max-w-[380px] flex flex-col items-start">
      {/* AkShelf Mark */}
      <div className="mb-6">
        <Logo size={44} showSubtitle={false} />
      </div>

      <p className="eyebrow mb-3">Your private archive</p>
      {/* Header */}
      <div className="text-left mb-8">
        <h1 className="page-heading text-ink">{needsCode ? "One more step" : "Welcome back"}</h1>
        <p className="text-sm md:text-base text-ink-soft font-medium mt-2 leading-relaxed">
          {isCodeOnly
            ? "Your password is right. Now show that it is you."
            : needsCode
              ? "Type your email and password again, together with a code."
              : "Your movies, shows and anime, on one shelf."}
        </p>
      </div>

      {/* Sign In Form */}
      <form
        action={formAction}
        onSubmit={(event) => {
          const form = new FormData(event.currentTarget);
          setTyped({ email: String(form.get("email")), password: String(form.get("password")) });
        }}
        className="w-full space-y-5"
      >
        <input type="hidden" name="callbackUrl" value={callbackUrl} />

        {/* Email Field */}
        <div className="flex flex-col" hidden={isCodeOnly}>
          <label htmlFor="email" className="text-sm font-semibold text-ink mb-2 select-none">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="username"
            defaultValue={typed?.email}
            placeholder="owner@akshelf.local"
            className="w-full h-12 rounded-[12px] px-4 text-base text-ink placeholder:text-ink-muted placeholder:font-normal bg-surface border border-[var(--input-border)] focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all"
          />
        </div>

        {/* Password Field with Show/Hide Toggle */}
        <div className="flex flex-col" hidden={isCodeOnly}>
          <label htmlFor="password" className="text-sm font-semibold text-ink mb-2 select-none">
            Password
          </label>
          <div className="relative flex items-center">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              defaultValue={needsCode ? typed?.password : undefined}
              placeholder="Enter password"
              className="w-full h-12 rounded-[12px] px-4 pr-12 text-base text-ink placeholder:text-ink-muted placeholder:font-normal bg-surface border border-[var(--input-border)] focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent transition-all"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-1 text-ink-soft hover:text-ink transition-colors h-11 w-11 flex items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {showPassword ? (
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Eye className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {needsCode && <CodeField />}

        {/* One generic error message above the button */}
        {state?.error && (
          <div
            role="alert"
            className="login-shake flex items-center gap-2.5 p-3.5 rounded-[12px] bg-red-500/15 border border-red-500/30 text-error text-xs sm:text-sm font-medium"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-error" aria-hidden="true" />
            <span>{state.error}</span>
          </div>
        )}

        {/* Large primary button */}
        <div className="pt-2">
          <Button type="submit" variant="primary" size="large" fullWidth isLoading={isPending}>
            Sign in
          </Button>
        </div>
      </form>

      {needsCode && (
        <button type="button" onClick={onStartOver} className={cn(LINK, "mt-2 self-center")}>
          Start over
        </button>
      )}
    </main>
  );
}

export default function LoginPage() {
  // A new key makes a new form, which has forgotten the password.
  const [attempt, setAttempt] = useState(0);
  return (
    <div className="login-layout">
      <aside className="login-art" aria-label="AkShelf private archive">
        <LoginWall />
        <div className="stagger relative mt-auto">
          <h2 className="editorial text-[clamp(2.8rem,4.5vw,5rem)] max-w-[12ch]">
            Your stories.
            <br />
            Your shelf.
          </h2>
          <p className="mt-6 text-base text-[#c9cdcf] max-w-sm leading-relaxed">
            A private place for the films, series and anime that stay with you.
          </p>
        </div>
      </aside>
      <div className="login-form-wrap">
        <Suspense
          fallback={
            <div className="w-full max-w-[400px] h-[480px] glass-3 rounded-[18px] animate-pulse" />
          }
        >
          <LoginForm key={attempt} onStartOver={() => setAttempt(attempt + 1)} />
        </Suspense>
      </div>
    </div>
  );
}
