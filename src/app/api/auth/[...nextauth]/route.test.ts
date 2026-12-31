import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { handlers } from "@/lib/auth";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({ handlers: { GET: vi.fn(), POST: vi.fn() } }));

const url = "http://localhost/api/auth/callback/credentials";
const send = (body: BodyInit, headers = {}) =>
  POST(new NextRequest(url, { method: "POST", headers, body, duplex: "half" } as never));

describe("POST /api/auth", () => {
  beforeEach(() => {
    vi.mocked(handlers.POST).mockReset().mockResolvedValue(new Response("signed in"));
  });

  it("passes a sign-in on unchanged", async () => {
    const form = "email=owner%40example.com&password=caf%C3%A9";
    const response = await send(form, {
      "content-type": "application/x-www-form-urlencoded",
      cookie: "authjs.csrf-token=x",
    });
    expect(await response.text()).toBe("signed in");

    const [request] = vi.mocked(handlers.POST).mock.calls[0];
    expect(await request.text()).toBe(form);
    expect(request.url).toBe(url);
    expect(request.headers.get("content-type")).toBe("application/x-www-form-urlencoded");
    expect(request.headers.get("cookie")).toBe("authjs.csrf-token=x");
  });

  it("refuses a huge password before Auth.js reads it", async () => {
    expect((await send("a".repeat(20_000))).status).toBe(413);
    expect((await send("small", { "content-length": "60000000" })).status).toBe(413);
    expect(handlers.POST).not.toHaveBeenCalled();
  });

  it("stops reading when the length was not given", async () => {
    let sent = 0;
    const endless = new ReadableStream({
      pull(controller) {
        sent += 1000;
        controller.enqueue(new Uint8Array(1000));
      },
    });
    expect((await send(endless)).status).toBe(413);
    expect(sent).toBeLessThan(30_000);
    expect(handlers.POST).not.toHaveBeenCalled();
  });
});
