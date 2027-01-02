import { NextResponse } from "next/server";
import { refreshDueReleases } from "@/lib/releases/refresh";
import { hasJobSecret } from "@/lib/security/job-secret";
import { safeLogger } from "@/lib/security/sanitizer";

const answer = (status: number, body: object) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Refreshes the release dates and the lengths of a few titles. The scheduler (.github/workflows/daily-jobs.yml)
 * calls it with the `next` of every answer until there is none.
 */
export async function POST(request: Request) {
  if (!hasJobSecret(request)) return answer(401, { error: "Unauthorized" });

  try {
    const after = new URL(request.url).searchParams.get("after") ?? "";
    return answer(200, await refreshDueReleases(after));
  } catch (error) {
    safeLogger.error("[Releases] Refresh failed:", error);
    return answer(503, { error: "The shelf cannot be reached." });
  }
}
