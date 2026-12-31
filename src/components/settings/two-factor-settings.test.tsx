import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TwoFactorSettings } from "./two-factor-settings";

vi.mock("@/actions/two-factor", () => ({
  connectTwoFactorAction: vi.fn(),
  removeTwoFactorAction: vi.fn(),
  startTwoFactorAction: vi.fn(),
}));

describe("<TwoFactorSettings />", () => {
  it.each([
    ["off", "Set up", "Connect an authenticator app"],
    ["connected", "Remove app", "App connected"],
    ["no-key", null, "ENCRYPTION_KEY"],
    ["unavailable", null, "cannot be reached"],
  ] as const)("offers what fits the state %s", (status, button, text) => {
    const html = renderToStaticMarkup(<TwoFactorSettings status={status} />);
    expect(html).toContain(text);
    if (button) expect(html).toContain(button);
    else expect(html).not.toContain("<button");
  });

  it("says that signing in does not ask for codes yet", () => {
    for (const status of ["off", "connected"] as const) {
      const html = renderToStaticMarkup(<TwoFactorSettings status={status} />);
      expect(html).toContain("Signing in does not ask for its codes yet.");
    }
  });
});
