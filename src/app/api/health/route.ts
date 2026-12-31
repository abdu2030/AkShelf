import { NextResponse } from "next/server";
import { checkDatabaseConnection } from "@/lib/db/health";
import { safeLogger } from "@/lib/security/sanitizer";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

export async function GET() {
  const dbHealth = await checkDatabaseConnection();
  const isHealthy = dbHealth.connected;

  // This endpoint is public, so the reason (host names, driver output) stays in the server log.
  if (dbHealth.error) {
    safeLogger.error("[Health] Database check failed:", dbHealth.error);
  }

  const payload = {
    status: isHealthy ? "ok" : "degraded",
    app: "AkShelf",
    version: APP_VERSION,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    services: {
      database: {
        status: dbHealth.connected ? "connected" : "disconnected",
      },
    },
  };

  return NextResponse.json(payload, {
    status: isHealthy ? 200 : 503,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    },
  });
}
