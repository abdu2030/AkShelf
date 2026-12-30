import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import "./motion.css";
import { AmbientBackdrop } from "@/components/layout/ambient-backdrop";
import { ThemeScript } from "@/components/layout/theme";
import { PointerEffects } from "@/components/motion/pointer-effects";
import { ToastProvider } from "@/components/ui/toast";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "AkShelf | Personal Watch Tracker",
  description: "Private, personal movie, TV show, and anime tracker. Did I watch this?",
  icons: {
    icon: [
      { url: "/favicon.ico?v=archive-a", sizes: "16x16 32x32 48x48" },
      { url: "/icon.svg?v=archive-a", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=archive-a", sizes: "180x180", type: "image/png" }],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading the request also renders every page on demand, which a new nonce per request needs
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="en" suppressHydrationWarning className={inter.variable}>
      <body className="min-h-screen flex flex-col font-sans antialiased text-ink">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-accent-fill focus:text-accent-ink focus:rounded-md focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-accent"
        >
          Skip to content
        </a>
        <AmbientBackdrop />
        <PointerEffects />
        <ThemeScript nonce={nonce} />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
