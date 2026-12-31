import { NextRequest } from "next/server";
import { handlers } from "@/lib/auth";
import { readLimited } from "@/lib/security/read-limited";

/** Far more than a sign-in needs. */
const MAX_BODY_BYTES = 16 * 1024;

export const { GET } = handlers;

/**
 * Anyone can call this, and Auth.js reads a body of any size. Without the limit, one sign-in with a
 * password of 60 MB takes 1.5 GB of memory, which stops a small server.
 */
export async function POST(request: NextRequest) {
  const body = await readLimited(request, MAX_BODY_BYTES);
  if (!body) return new Response("This request is too large.", { status: 413 });

  const { url, headers } = request;
  return handlers.POST(new NextRequest(url, { method: "POST", headers, body }));
}
