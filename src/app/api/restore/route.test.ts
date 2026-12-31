import { beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";
import { MAX_BACKUP_BYTES } from "@/lib/export/limits";
import { previewBackup, restoreBackup } from "@/lib/export/restore-service";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/export/restore-service", () => ({ previewBackup: vi.fn(), restoreBackup: vi.fn() }));

const backup = JSON.stringify({
  app: "AkShelf",
  version: "1.0.0",
  schemaVersion: 1,
  exportedAt: "2026-10-16T12:00:00.000Z",
  user: { email: "owner@akshelf.local" },
  stats: { totalTitles: 0, totalEpisodes: 0, totalHistory: 0 },
  titles: [],
  episodes: [],
  history: [],
});
const send = (body: BodyInit, { query = "", type = "application/json" } = {}) =>
  POST(
    new Request(`http://localhost/api/restore${query}`, {
      method: "POST",
      headers: { "Content-Type": type },
      body,
      duplex: "half",
    } as RequestInit),
  );

describe("POST /api/restore", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
  });

  it("refuses a request without a session before reading it", async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    expect((await send(backup)).status).toBe(401);
    expect(restoreBackup).not.toHaveBeenCalled();
  });

  it("restores nothing while the session cannot be checked", async () => {
    vi.mocked(auth).mockRejectedValue(new Error("The session could not be checked"));
    expect((await send(backup)).status).toBe(503);
    expect(restoreBackup).not.toHaveBeenCalled();
  });

  it("refuses types that another site could send without permission", async () => {
    for (const type of ["text/plain", "multipart/form-data", "application/x-www-form-urlencoded"]) {
      expect((await send(backup, { type })).status).toBe(415);
    }
    expect(restoreBackup).not.toHaveBeenCalled();
  });

  it("stops reading a file that is too large, even when its length is not given", async () => {
    const megabyte = new Uint8Array(1024 * 1024).fill(32);
    let sent = 0;
    const endless = new ReadableStream({
      pull(controller) {
        sent += megabyte.byteLength;
        controller.enqueue(megabyte);
      },
    });
    expect((await send(endless)).status).toBe(413);
    expect(sent).toBeLessThan(MAX_BACKUP_BYTES * 1.5);
  });

  it("explains why a file cannot be used and changes nothing", async () => {
    const response = await send('{"app":"Other"}');
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("not an AkShelf backup");
    expect(restoreBackup).not.toHaveBeenCalled();
  });

  it("only reports on the file when asked for a preview", async () => {
    vi.mocked(previewBackup).mockResolvedValue({ titles: 3 } as never);
    const response = await send(backup, { query: "?preview" });
    expect(await response.json()).toEqual({ titles: 3 });
    expect(restoreBackup).not.toHaveBeenCalled();
  });

  it("restores for the signed-in owner, not for the user named in the file", async () => {
    vi.mocked(restoreBackup).mockResolvedValue({ titles: 1, episodes: 0, history: 0, skipped: 0 });
    const response = await send(backup);
    expect(response.status).toBe(200);
    expect(vi.mocked(restoreBackup).mock.calls[0][0]).toBe("u1");
  });

  it("keeps database errors out of the answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(restoreBackup).mockRejectedValue(new Error("connect ECONNREFUSED db.internal:5432"));
    const response = await send(backup);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("db.internal");
  });
});
