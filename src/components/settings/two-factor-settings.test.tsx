import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TwoFactorSettings, type TwoFactorSettingsProps } from "./two-factor-settings";

vi.mock("@/actions/two-factor", () => ({
  connectTwoFactorAction: vi.fn(),
  removeTwoFactorAction: vi.fn(),
  renewRecoveryCodesAction: vi.fn(),
  startTwoFactorAction: vi.fn(),
  turnOnTwoFactorAction: vi.fn(),
}));

const render = (props: TwoFactorSettingsProps) => {
  const html = renderToStaticMarkup(<TwoFactorSettings {...props} />);
  const buttons = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, label]) => label);
  return { html, buttons };
};

describe("<TwoFactorSettings />", () => {
  it.each([
    ["off", ["Set up"], "signing in then needs a code"],
    ["connected", ["Turn on", "Remove app"], "does not ask for its codes yet"],
    ["on", ["New recovery codes", "Turn off"], "after the password"],
    ["unreadable", ["Remove app"], "Recovery codes still work"],
    ["no-key", [], "add ENCRYPTION_KEY"],
    ["unavailable", [], "cannot be reached"],
  ] as const)("offers what fits the state %s", (status, buttons, text) => {
    const shown = render({ status, recoveryCodesLeft: 10 });
    expect(shown.buttons).toEqual(buttons);
    expect(shown.html).toContain(text);
  });

  it("says how many recovery codes are left, and warns before they run out", () => {
    expect(render({ status: "on", recoveryCodesLeft: 4 }).html).not.toContain("before you run out");
    const { html } = render({ status: "on", recoveryCodesLeft: 1 });
    expect(html).toContain("1 recovery code is left.");
    expect(html).toContain("before you run out");
  });
});
