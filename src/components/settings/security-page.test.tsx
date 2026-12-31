import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ActivityLog } from "./activity-log";
import { DeviceList, type DeviceListProps } from "./device-list";
import type { LogEntry } from "@/lib/auth/security-log";

vi.mock("@/actions/devices", () => ({
  signOutDeviceAction: vi.fn(),
  signOutOtherDevicesAction: vi.fn(),
}));

const device = (changes: Partial<DeviceListProps["devices"][number]>) => ({
  id: "a",
  name: "Firefox on Windows",
  signedInAt: "2027-01-09T12:00:00.000Z",
  lastUsed: "2 hours ago",
  isCurrent: false,
  ...changes,
});

describe("<DeviceList />", () => {
  it("offers to sign out every device but this one", () => {
    const html = renderToStaticMarkup(
      <DeviceList
        devices={[
          device({ isCurrent: true, lastUsed: "just now" }),
          device({ id: "b", name: "Safari on iPhone" }),
        ]}
      />,
    );
    expect(html).toContain("This device");
    expect(html).toContain("In use now");
    expect(html).toContain("Last used 2 hours ago");
    expect(html).toContain('aria-label="Sign out Safari on iPhone, last used 2 hours ago"');
    expect(html).not.toContain('aria-label="Sign out Firefox');
    expect(html).toContain("Sign out all others");
  });

  it("has nothing to sign out when this is the only device", () => {
    const html = renderToStaticMarkup(<DeviceList devices={[device({ isCurrent: true })]} />);
    expect(html).not.toContain("<button");
    expect(html).toContain("No other device is signed in.");
  });
});

describe("<ActivityLog />", () => {
  const entry = (changes: Partial<LogEntry>): LogEntry => ({
    id: "a",
    type: "signed_in",
    device: "Firefox on Windows",
    occurredAt: new Date("2027-01-09T12:00:00Z"),
    count: 1,
    isFromHere: false,
    ...changes,
  });

  it("says what happened, how often, when and from where", () => {
    const html = renderToStaticMarkup(
      <ActivityLog
        entries={[
          entry({ type: "wrong_password", count: 5, device: null }),
          entry({ id: "b", isFromHere: true }),
        ]}
        moreHref="/settings/security?entries=100"
      />,
    );
    expect(html).toContain("5 times");
    expect(html).toContain("Unknown device");
    // The time zone of the visitor is not known on the server.
    expect(html).toMatch(/dateTime="2027-01-09T12:00:00.000Z">Jan 9, 2027, 12:00\sPM UTC</);
    expect(html.match(/from the network you use now/g)).toHaveLength(1);
    expect(html).toContain('href="/settings/security?entries=100"');
  });

  it("still shows an entry that a newer version wrote", () => {
    const html = renderToStaticMarkup(<ActivityLog entries={[entry({ type: "passkey_added" })]} />);
    expect(html).toContain("Other change");
    expect(html).not.toContain("Show older");
  });

  it("explains an empty log", () => {
    expect(renderToStaticMarkup(<ActivityLog entries={[]} />)).toContain("Nothing yet");
  });
});
