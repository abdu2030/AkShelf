import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Story } from "@/components/insights/story/story";
import { auth } from "@/lib/auth";
import { readReview } from "@/lib/insights/review";

export const dynamic = "force-dynamic";

interface ReviewPageProps {
  params: Promise<{ year: string }>;
}

export async function generateMetadata({ params }: ReviewPageProps): Promise<Metadata> {
  const { year } = await params;
  return { title: /^\d{4}$/.test(year) ? `Your ${year} in review | AkShelf` : undefined };
}

/** Year in Review, without the frame of the app: it fills the screen. */
export default async function ReviewPage({ params }: ReviewPageProps) {
  const { year } = await params;
  // Everything else is no year, and is not written back into an address
  if (!/^\d{4}$/.test(year)) redirect("/insights");
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=%2Finsights%2F${year}`);
  const review = await readReview(session.user.id, Number(year));
  if (!review) redirect("/insights");
  return <Story review={review} />;
}
